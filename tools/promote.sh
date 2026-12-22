#!/usr/bin/env bash
# Promote `unstable` to `main` with signed commits.
#
#   tools/promote.sh            promote, asking for confirmation
#   tools/promote.sh -y         promote without asking
#   tools/promote.sh -n         dry run: sign and verify locally, push nothing
#   tools/promote.sh --squash   squash everything into one signed commit
#
# What it does:
#   1. fetches the remote and checks that the working tree is clean
#   2. replays the commits of origin/unstable on top of origin/main and re-signs each one
#   3. verifies that every promoted commit carries a signature
#   4. fast-forwards origin/main to the result
#   5. resets unstable to the new main (so the next work starts from a clean base)

set -euo pipefail

# ============================== CONFIG ==============================
# Signing key:
#   ssh format: path to your PUBLIC key file, e.g. "$HOME/.ssh/id_ed25519.pub"
#               (git finds the private key through ssh-agent or next to it)
#   gpg format: key id or fingerprint, e.g. "3AA5C34371567BD2"
SIGNING_KEY="${SIGNING_KEY:-}"
SIGNING_FORMAT="${SIGNING_FORMAT:-ssh}"       # ssh | gpg
# Optional (ssh only): allowed_signers file; enables full local verification
ALLOWED_SIGNERS="${ALLOWED_SIGNERS:-}"

REMOTE="${REMOTE:-origin}"
SOURCE="${SOURCE:-unstable}"
TARGET="${TARGET:-main}"
# Commit message used with --squash (default: subject of the newest commit)
SQUASH_MESSAGE="${SQUASH_MESSAGE:-}"
# ====================================================================

YES=0; DRY=0; SQUASH=0
for a in "$@"; do
  case "$a" in
    -y|--yes) YES=1 ;;
    -n|--dry-run) DRY=1 ;;
    --squash) SQUASH=1 ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "Unknown option: $a" >&2; exit 2 ;;
  esac
done

die() { echo "error: $*" >&2; exit 1; }
[ -n "$SIGNING_KEY" ] || die "set SIGNING_KEY at the top of $(basename "$0") (or export SIGNING_KEY=...)"
case "$SIGNING_FORMAT" in ssh|gpg) ;; *) die "SIGNING_FORMAT must be ssh or gpg" ;; esac
git rev-parse --git-dir >/dev/null 2>&1 || die "run this inside the repository"
cd "$(git rev-parse --show-toplevel)"
[ -z "$(git status --porcelain)" ] || die "working tree is not clean; commit or stash first"

GITFMT="$SIGNING_FORMAT"; [ "$GITFMT" = gpg ] && GITFMT=openpgp
SIGN=(-c "user.signingkey=$SIGNING_KEY" -c "gpg.format=$GITFMT" -c commit.gpgsign=true)
[ -n "$ALLOWED_SIGNERS" ] && SIGN+=(-c "gpg.ssh.allowedSignersFile=$ALLOWED_SIGNERS")

echo "Fetching $REMOTE..."
git fetch "$REMOTE" --prune
SRC="$REMOTE/$SOURCE"; DST="$REMOTE/$TARGET"
git rev-parse --verify -q "$SRC" >/dev/null || die "$SRC does not exist"
git rev-parse --verify -q "$DST" >/dev/null || die "$DST does not exist"

COUNT=$(git rev-list --count "$DST..$SRC")
[ "$COUNT" -gt 0 ] || { echo "Nothing to promote: $SRC has no commits that $DST lacks."; exit 0; }
OLD_SRC=$(git rev-parse "$SRC")

echo; echo "Commits to promote ($COUNT):"
git log --reverse --format='  %h %s' "$DST..$SRC"
echo

START_BRANCH=$(git rev-parse --abbrev-ref HEAD)
TMP="promote/$(date +%Y%m%d-%H%M%S)"
cleanup() { git checkout -q "$START_BRANCH" 2>/dev/null || true; git branch -q -D "$TMP" 2>/dev/null || true; }
trap cleanup EXIT

git checkout -q -b "$TMP" "$SRC"
if ! git "${SIGN[@]}" rebase --force-rebase "$DST" --exec 'git commit --amend --no-edit -S' >/dev/null; then
  git rebase --abort 2>/dev/null || true
  die "rebase onto $DST failed (conflicts?). Fix on $SOURCE, push, and run again"
fi

if [ "$SQUASH" -eq 1 ]; then
  MSG="${SQUASH_MESSAGE:-$(git log -1 --format=%s "$SRC")}"
  git reset -q --soft "$DST"
  git "${SIGN[@]}" commit -q -S -m "$MSG"
fi

echo "Verifying signatures..."
BAD=0
for c in $(git rev-list "$DST..HEAD"); do
  if git cat-file commit "$c" | grep -q '^gpgsig'; then
    if [ -n "$ALLOWED_SIGNERS" ] && [ "$SIGNING_FORMAT" = ssh ]; then
      git "${SIGN[@]}" verify-commit "$c" >/dev/null 2>&1 || { echo "  BAD signature: $c"; BAD=1; }
    fi
  else
    echo "  NOT signed: $c"; BAD=1
  fi
done
[ "$BAD" -eq 0 ] || die "some commits are not (validly) signed; nothing was pushed"
echo "All $(git rev-list --count "$DST..HEAD") commit(s) signed."

if [ "$DRY" -eq 1 ]; then
  echo; echo "Dry run: stopping before the push. Result:"; git log --format='  %h %G? %s' "$DST..HEAD"
  exit 0
fi
if [ "$YES" -ne 1 ]; then
  read -r -p "Push to $REMOTE/$TARGET and reset $SOURCE? [y/N] " ans
  [[ "$ans" =~ ^[Yy]$ ]] || { echo "Aborted."; exit 1; }
fi

NEW=$(git rev-parse HEAD)
git push "$REMOTE" "$NEW:refs/heads/$TARGET" || die "push to $TARGET was rejected (protected branch or $TARGET moved). Re-run, or merge through a pull request"

echo "Resetting $SOURCE to $TARGET..."
git push --force-with-lease="refs/heads/$SOURCE:$OLD_SRC" "$REMOTE" "$NEW:refs/heads/$SOURCE" \
  || echo "warning: $SOURCE changed on the remote while promoting; it was left untouched"
git fetch -q "$REMOTE"
if git rev-parse --verify -q "$SOURCE" >/dev/null; then
  git checkout -q "$SOURCE" && git reset -q --hard "$REMOTE/$SOURCE"
fi
START_BRANCH="$SOURCE"
echo "Done: $TARGET is at $(git rev-parse --short "$NEW")."

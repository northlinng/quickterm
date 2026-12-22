<#
  QuickTerm: sign commits from `unstable` and move them to `main`.

  Usage: right-click -> Run with PowerShell, or from the repo folder:  .\tools\promote.ps1

  First run: asks for the path to your PRIVATE signing key (the public one is already on GitHub)
  and remembers it in %USERPROFILE%\.quickterm-signing-key. Delete that file to change the key.
  Then it shows the commits waiting in unstable and asks for a commit hash:
  that commit and everything before it get signed and pushed to main.
  Press Enter without a hash to take everything.
  If the key has a passphrase, load it into ssh-agent first (ssh-add) or git will ask for it.
#>
# Windows PowerShell 5.1 turns any git stderr output into a terminating error under "Stop",
# so errors are handled through exit codes instead
$ErrorActionPreference = "Continue"
$Remote = "origin"; $Source = "unstable"; $Target = "main"
$ConfigFile = Join-Path $env:USERPROFILE ".quickterm-signing-key"

function Die($m) { Write-Host "error: $m" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }
function Run { & git @args; if ($LASTEXITCODE -ne 0) { Die "git $($args -join ' ') failed" } }
function Out { $o = & git @args 2>$null; if ($LASTEXITCODE -ne 0) { return $null }; return ($o | Out-String).Trim() }

trap { Write-Host "error: $_" -ForegroundColor Red; Read-Host "Press Enter to close"; exit 1 }

# --- signing key (asked once) ---
if (-not (Test-Path $ConfigFile)) {
  $k = (Read-Host "Path to your PRIVATE signing key (e.g. C:\Users\you\.ssh\id_ed25519)").Trim('" ')
  if (-not (Test-Path $k)) { Die "file not found: $k" }
  Set-Content -Path $ConfigFile -Value $k -Encoding ascii
}
$Key = (Get-Content $ConfigFile -Raw).Trim()
if (-not (Test-Path $Key)) { Remove-Item $ConfigFile; Die "key file $Key is gone; run again to enter a new path" }

# --- repository ---
if (-not (Out rev-parse --git-dir)) { Die "run this inside the quickterm repository folder" }
Set-Location (Out rev-parse --show-toplevel)
if (Out status --porcelain) { Die "working tree is not clean; commit or stash first" }
Run fetch $Remote --prune
$src = "$Remote/$Source"; $dst = "$Remote/$Target"

$pending = Out log --reverse --format="%h  %s" "$dst..$src"
if (-not $pending) { Write-Host "Nothing to promote: $Source has nothing new."; Read-Host "Press Enter to close"; exit 0 }
Write-Host "`nCommits waiting in ${Source} (oldest first):`n"
Write-Host $pending
$hash = (Read-Host "`nCommit hash to sign up to (Enter = all)").Trim()
if (-not $hash) { $hash = Out rev-parse $src }
$full = Out rev-parse --verify "$hash^{commit}"
if (-not $full) { Die "no such commit: $hash" }
& git merge-base --is-ancestor $full $src
if ($LASTEXITCODE -ne 0) { Die "$hash is not in $Source" }
& git merge-base --is-ancestor $full $dst
if ($LASTEXITCODE -eq 0) { Die "$hash is already in $Target" }

$start = Out rev-parse --abbrev-ref HEAD
$tmp = "sign/" + (Get-Date -Format "yyyyMMdd-HHmmss")
$sign = @("-c", "user.signingkey=$Key", "-c", "gpg.format=ssh", "-c", "commit.gpgsign=true")
try {
  Run checkout -q -b $tmp $full
  & git @sign rebase --force-rebase $dst --exec "git commit --amend --no-edit -S" *> $null
  if ($LASTEXITCODE -ne 0) { & git rebase --abort 2>$null; Die "could not replay commits on top of $Target (conflict?)" }

  foreach ($c in ((Out rev-list "$dst..HEAD") -split "\r?\n" | Where-Object { $_ })) {
    if (-not ((& git cat-file commit $c) -match "^gpgsig")) { Die "commit $c is not signed; nothing was pushed" }
  }
  $new = Out rev-parse HEAD
  Write-Host "`nSigned. Pushing to $Target..."
  Run push $Remote "${new}:refs/heads/$Target"

  # put unstable back on top of the new main, keeping commits that were not promoted
  $oldSrc = Out rev-parse $src
  Run checkout -q -B $Source $src
  Run rebase -q --onto $new $full
  & git push "--force-with-lease=refs/heads/${Source}:$oldSrc" $Remote "${Source}:refs/heads/$Source"
  if ($LASTEXITCODE -ne 0) { Write-Host "warning: $Source changed on GitHub meanwhile; left untouched" -ForegroundColor Yellow }
  $start = $Source
  Write-Host "`nDone: $Target is now at $(Out rev-parse --short $new)." -ForegroundColor Green
}
finally {
  & git checkout -q $start 2>$null
  & git branch -q -D $tmp 2>$null
}
Read-Host "Press Enter to close"

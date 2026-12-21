# Release process

QuickTerm releases are built on GitHub Actions from a versioned Git tag. Official release assets must come from the automated Windows build; do not upload locally rebuilt binaries as release assets.

## Before tagging

1. Update the version in `package.json` and the matching root package entry in `package-lock.json`.
2. Add the user-facing changes to `CHANGELOG.md`.
3. Run `npm ci` and `npm test`.
4. On Windows, run `npm run dist` and smoke-test both the installer and portable package.
5. Commit the version and changelog changes, then push them to `main`.

## Create a release

Create and push an annotated tag that exactly matches the package version:

```bash
git tag -a vX.Y.Z -m "Release vX.Y.Z"
git push origin vX.Y.Z
```

The release workflow verifies the tag against `package.json`, installs the locked dependencies with `npm ci`, runs the test suite, builds both Windows packages, checks the expected files, and generates SHA-256 checksums.

The publish job runs only after the build job succeeds. It uploads the Setup installer, Portable executable, updater metadata, blockmaps, and `SHA256SUMS.txt` to the GitHub Release.

## After publication

- Verify that all expected assets are attached to the release.
- Verify the SHA-256 values against the downloaded executables.
- Test installation, launch, SSH connection, SFTP, local terminal, and the update flow on a clean Windows profile.
- Confirm that the release notes and changelog describe the actual shipped version.

## Signing

When code signing is enabled, store the signing certificate and password as repository Actions secrets. Never commit certificates, private keys, or passwords. Keep [CODE_SIGNING_POLICY.md](CODE_SIGNING_POLICY.md) up to date with the actual signing status.

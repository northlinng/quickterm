# Code signing policy

QuickTerm's Windows builds are produced by GitHub Actions from the source in this repository when a new version reaches `main` (see [release.yml](.github/workflows/release.yml)). Releases are never built by hand on anyone's computer.

**Status:** releases are not signed with a certificate yet, so SmartScreen shows a warning. Signing is planned through the SignPath Foundation program for open-source projects, or with a regular certificate. Once it is working, the exact wording will appear here.

Commits are signed by the maintainer when they are promoted to `main` (see `tools/promote.ps1`).

## Roles
| Role | Who |
| --- | --- |
| Author, reviewer, approver | [northling](https://github.com/northlinng) |

Two-factor authentication is required for the GitHub account.

## What the app sends over the network
- The update check contacts GitHub (`api.github.com`) and downloads releases from GitHub. It can be turned off in Settings → Behavior.
- Phrase sync works only if the user starts it. Data is encrypted on the device (AES-256-GCM); only ciphertext goes through ntfy.sh.
- QuickTerm sends no other data, telemetry or analytics.

Project license: [MIT](LICENSE).

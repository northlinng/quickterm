# Security

## How QuickTerm stores secrets
- Passwords and key passphrases are encrypted with Windows (DPAPI via Electron `safeStorage`) and stored in the user profile.
- Secrets are never handed to the UI window: decryption and connecting happen in the main process.
- Sync: data is encrypted with AES-256-GCM on the device, and the key is derived from the 8-word phrase. The server (ntfy.sh or your own) only sees ciphertext. Details in [docs/SYNC.md](docs/SYNC.md).
- The app sends no telemetry. The only network requests besides SSH are a GitHub request when you press "Check for updates" and ntfy during sync.

## Reporting a vulnerability
Please do not open a public issue. Use a [private vulnerability report](https://github.com/northlinng/quickterm/security/advisories/new) in this repository.

## Supported versions
Fixes ship in the latest release.

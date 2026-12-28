<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/logo-dark.png">
  <img src="src/logo-light.png" alt="quickterm" width="420">
</picture>

**A free, open-source SSH and SFTP client for Windows, Linux and macOS.**
No subscriptions, no accounts, no paid tiers.

[![Release](https://img.shields.io/github/v/release/northlinng/quickterm?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/northlinng/quickterm/total?style=flat-square&color=9ebefc&labelColor=141a28)](https://github.com/northlinng/quickterm/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/northlinng/quickterm/ci.yml?branch=main&style=flat-square&label=tests&labelColor=141a28)](https://github.com/northlinng/quickterm/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/northlinng/quickterm?style=flat-square&color=9ebefc&labelColor=141a28)](LICENSE)
![Platforms](https://img.shields.io/badge/Windows%20%C2%B7%20Linux%20%C2%B7%20macOS-9ebefc?style=flat-square&labelColor=141a28)

**English** · [Русский](README.ru.md)

[**Download**](https://github.com/northlinng/quickterm/releases/latest) · [Features](#features) · [AutoQT](#autoqt) · [Sync](#sync-without-accounts) · [Security](#security) · [Build from source](#build-from-source)

<br>

<img src="docs/img/hosts.png" alt="QuickTerm host list" width="880">

</div>

## Why
Termius-level comfort without a subscription or a cloud. QuickTerm keeps everything on your machine, encrypts secrets with Windows, and moves data between devices with a short phrase, with no servers or accounts of its own.

<table>
<tr>
<td width="50%"><img src="docs/img/terminal.png" alt="Terminal with zsh and powerline"><br><sub><b>Built for zsh.</b> Powerline, Nerd Font, seamless box drawing, Unicode 11.</sub></td>
<td width="50%"><img src="docs/img/connect.png" alt="Connection screen"><br><sub><b>Connection screen</b> with a readable error and a retry button.</sub></td>
</tr>
</table>

## Features

**Connections**
- Hosts, groups, tags, custom card color, startup snippet after login
- The server OS is detected automatically: its logo and color appear on the card
- Click a card to connect; SFTP and Edit appear on hover
- Host key verification with a warning when it changes

**Terminal**
- Tabs, split panes, broadcast input, local shell
- Proper zsh rendering: powerline and Nerd Font icons, gap-free box drawing, emoji and CJK
- 7 color schemes, 6 fonts, adjustable rounding and opacity

**Files and network**
- Two-pane SFTP with file and folder copy, drag and drop to and from Explorer, built-in editor for configs and text files
- Local and remote port forwarding (bound to 127.0.0.1 only)
- Snippets, command palette (`Ctrl+K`), context menus

**Server**
- Optional metrics bar under the terminal: CPU, memory, disk, network, uptime
- Error hints: a red mark next to a recognised error, click it for an explanation and a one-click fix (offline)
- Import from OpenSSH, PuTTY, WinSCP, FileZilla, MobaXterm, Termius (CSV, keys by drag and drop); encrypted export

**Keys**
- Key store: generate ed25519 or import your own

**Interface**
- English and Russian, selectable in Settings (Auto follows your system language)
- Updates install in place, no installer window (Windows)
- Skins: eight built in (North, Sunset, Mint, Neon, Lavender, Sakura, plus seasonal New Year and Halloween), dark, light and system themes for North, custom window title, collapsible sidebar (`Ctrl+B`)
- Auto-update like Discord or Steam: new versions download in the background and install when you close the app, or right away with one click on the "Restart" notification
- Smooth animations, which can be turned off in settings

## AutoQT
Describe a task in plain words ("what is eating the CPU", "kill all nginx processes", "open port 80") and the command appears in the terminal. Nothing runs until you press Enter.

- Rule-based engine: no neural network, no internet, nothing leaves your machine. Understands English and Russian, typos and word forms, and chains such as "restart nginx and check its status"
- About 220 recipes for sysadmins: processes, services, packages, files, disks and mounts, memory, network and ports, users and groups, SSH and fail2ban, firewall, Docker, Git, nginx and certificates, cron, tmux, backups, rsync
- Picks the package manager from the server OS (apt, dnf, pacman, apk, zypper) and drops `sudo` for root
- Every command comes with a short explanation and a part-by-part breakdown
- Dangerous commands show a warning and are not inserted until you confirm; destructive ones such as deleting `/` or `/etc` are never produced. "I know what I'm doing" turns the warnings off (Settings → Behavior)
- Open it with the terminal toolbar button or `Ctrl+Shift+A`; type "help" to see categories and examples

## Sync without accounts
Press "Send" on one device, get a phrase of 8 words, type it on another, and your hosts, keys, snippets and tunnels appear there.

- Data is encrypted on the device (AES-256-GCM) with a key derived from the phrase
- Transport: free [ntfy.sh](https://ntfy.sh), or point it at your own server
- You confirm before sending and before applying; nothing gets deleted
- The protocol is documented in [docs/SYNC.md](docs/SYNC.md) and covered by tests

## Security
- Passwords and key passphrases are encrypted with Windows DPAPI (`safeStorage`) and are not passed to the UI process
- No telemetry. Network requests besides SSH: a GitHub request when you press "Check for updates", and ntfy during sync
- Details and how to report a vulnerability: [SECURITY.md](SECURITY.md)

## Install
Download from [Releases](https://github.com/northlinng/quickterm/releases/latest):

| System | File | Notes |
| --- | --- | --- |
| Windows 10+ (x64) | `QuickTerm-Setup-<version>.exe` or `QuickTerm-Portable-<version>.exe` | Also available through winget: `winget install northling.QuickTerm` once the package is accepted |
| Linux (x64, arm64) | `QuickTerm-<version>-linux-<arch>.AppImage` or `.deb` | The AppImage updates itself; the deb does not. Saving passwords needs a keyring (gnome-keyring or KWallet) |
| macOS (Apple Silicon, Intel) | `QuickTerm-<version>-mac-<arch>.dmg` | Not notarized yet: on first launch open System Settings → Privacy & Security and choose Open Anyway. Shortcuts use Cmd instead of Ctrl |

Builds are not code-signed yet, so Windows SmartScreen may warn you: click "More info", then "Run anyway". The source is open, so you can build it yourself. Every release ships `SHA256SUMS.txt` if you want to verify the download.

## Build from source
Requires Node.js LTS.

    npm install
    npm start

Tests: `npm test`. Packages: `npm run dist` (Windows), `npm run dist:linux`, `npm run dist:mac` (each on its own OS, output in `dist/`). Releases are built and published automatically when a new version reaches `main`.
If the local terminal fails to start: `npm run rebuild-pty`.

## Keyboard shortcuts
| Keys | Action |
| --- | --- |
| `Ctrl+K` (or `Ctrl+P`) | command palette (`Cmd` instead of `Ctrl` on macOS) |
| `Ctrl+B` | collapse or expand the sidebar |
| `Ctrl+Alt+B` | broadcast input to all terminals |
| `Ctrl+Shift+C` / `V` | copy and paste |
| `Ctrl+Shift+A` | AutoQT: ask below the terminal |

## Roadmap
Next: AI agents for AutoQT and error hints (0.4.4), SOCKS proxy, code signing. Not planned yet: serial, terminal ligatures. Ideas and bugs: [Issues](https://github.com/northlinng/quickterm/issues). Contributing: [CONTRIBUTING.md](CONTRIBUTING.md). History: [CHANGELOG.md](CHANGELOG.md).

<div align="center">
<br>
<sub>MIT · made with love for terminals · <code>&gt;_&lt;</code></sub>
</div>

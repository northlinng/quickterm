# Changelog

**English** · [Русский](CHANGELOG.ru.md)

## 0.4.4a — macOS fix
- **macOS no longer says the app is damaged**: builds are now ad-hoc signed. The app is still not notarized, so on first launch open System Settings → Privacy & Security and choose Open Anyway.
- Letter versions: small fixes are now released as 0.4.4a, 0.4.4b and so on. On 0.4.4 this one is not offered automatically, and it changes nothing on Windows or Linux.

## 0.4.4 — AI agent in the terminal
- **AI agent**: the new **AI** button on a terminal opens a chat. Describe the task, and the agent runs commands right in your terminal, reads the output and continues. It works over SSH and in local shells (bash, zsh, PowerShell), not in cmd.exe.
- **Your own API key**: Google Gemini (has a free tier), Groq, OpenRouter, Claude, OpenAI, a local Ollama, or any OpenAI-compatible server. Keys are encrypted on your computer.
- **You stay in control**: by default the agent asks before anything that is not plain reading. You can make it ask for everything, or nothing. **Stop** interrupts it at any moment.
- Command output is sent to the provider you chose. Common passwords, tokens and private keys are hidden first, but not every secret can be recognised.
- **AutoQT in local terminals**: it now also works offline in local PowerShell (a first set of everyday tasks) and in local Linux and macOS shells.

## 0.4.3 — Updates without installers, drag and drop, editor
- **In-place updates**: on Windows the app now updates itself without launching the installer. A release ships a small patch of the app code (`QuickTerm-app-<version>.asar.gz` plus a manifest); QuickTerm downloads it in the background, checks the SHA-512, and swaps the files while it restarts, with automatic rollback if anything goes wrong. If a release changes Electron itself, the app falls back to a silent full update, still without the installer wizard. Linux AppImage and macOS keep their own updaters.
- **Import and export** (Settings → Import and export): export hosts, keys, snippets and tunnels into one file, optionally encrypted with a password (scrypt + AES-256-GCM). Import from OpenSSH config, PuTTY, WinSCP, FileZilla (SFTP only), MobaXterm, CSV (including the Termius template), or a QuickTerm file, with a preview where duplicates are marked and unchecked. Passwords from other apps are not imported. Termius has no export of its own, so move hosts through its CSV template or `~/.ssh/config`, and save keys from its Keychain as files.
- **Keys by drag and drop**: drop private keys (or host lists) anywhere on the window and they land in the keychain; keys with a passphrase ask for it.
- **Drag and drop in SFTP**: drag files from Explorer or Finder onto the server pane (or straight onto a folder), and drag files from the server out to Explorer. A file bigger than 32 MB needs a second drag while it is being prepared.
- **Editor in SFTP**: double-click a config or text file, or press `F4`, to edit it right on the server. Line numbers, find (`Ctrl+F`), `Ctrl+S` to save, line endings and BOM preserved, and a warning if the file changed on the server in the meantime.
- **Server metrics** (opt-in): one thin line under the terminal with CPU, memory, disk, load, network and uptime, colored when a value gets high. Toggle it with the graph button on the terminal toolbar or in Settings → Behavior. It uses its own SSH channel and never touches your terminal.
- **Error hints**: when the terminal prints an error QuickTerm recognises (port in use, permission denied, missing package, full disk, SSH and Docker errors and about 40 more), a red mark appears to the left of the line, outside the terminal. Click it, or select the line and press **Fix**, and a small window explains what happened and offers a one-click fix. Commands that change the system are labelled. Works offline on the AutoQT engine; an AI version arrives in 0.4.4.
- **What's new** window with the changelog, shown once after an update and available in Settings → About.
- Smoother interface: spring animations on dialogs, tabs and cards, clearer focus rings, softer transitions. All of it respects the Animations setting and reduced motion.

## 0.4.2 — Linux, macOS and background updates
- **Linux and macOS** builds, identical to Windows: AppImage and deb (x64, arm64) for Linux, dmg and zip (Intel and Apple Silicon) for macOS. Every release now ships all of them, and the app updates itself everywhere it can: Windows installer, Linux AppImage, macOS app. Portable and deb update manually.
- **Background updates, like Discord or Steam**: the app checks a few seconds after launch and every few hours, downloads the new version quietly and installs it when you close QuickTerm. A "Restart" notification appears once per version if you want it right away. The setting is now "Download updates in the background".
- macOS: Cmd replaces Ctrl in shortcuts, the system menu is kept so Cmd+C/V/Q work. macOS builds are ad-hoc signed only, so the first launch needs right-click, Open.
- Linux: if no keyring (gnome-keyring or KWallet) is running, saving a password now says so.
- The release workflow builds all three systems, adds `SHA256SUMS.txt`, and opens a winget update PR when the `WINGET_TOKEN` secret is set. CI tests run on Ubuntu and Windows.

## 0.4.1 — Documentation Rework
- All GitHub-facing documentation is now English by default: README, CHANGELOG, SECURITY, CONTRIBUTING, code signing policy, sync protocol, issue and PR templates. Russian copies live next to them as `README.ru.md`, `CHANGELOG.ru.md`, `docs/SYNC.ru.md`.
- README rewritten: AutoQT section, language switch, up-to-date roadmap.
- New branch flow: work lands on `unstable`, `main` receives signed commits. `tools/promote.sh` and `tools/promote.ps1` re-sign and promote `unstable` to `main`.
- Fixed: the sync word list broke when the repository was checked out with Windows line endings (CRLF), which failed the Windows release build.
- CI also runs on `unstable`.
- Releases are automatic: when a new `version` in `package.json` reaches `main`, GitHub Actions builds the Windows packages, tags `vX.Y.Z` and publishes the release with notes taken from this changelog. No manual tags.

## 0.4.0 — AutoQT
- **AutoQT**: describe a task in your own words ("kill all nginx processes", "how much disk space is left", "open port 80") and get a ready command typed into the terminal. Enter runs it; nothing executes by itself.
- It is not a neural network but a rule-based engine of our own: words are parsed into concepts and a command is assembled from them. About 222 recipes: processes, services, packages, files and folders, disks and mounts, memory, network and ports, users and groups, SSH and fail2ban, firewall, Docker and compose, Git, nginx and certificates, cron, tmux, backups, rsync. It copes with word forms, typos, profanity intensifiers and chains ("and then"); it picks the package manager (apt, dnf, pacman, apk, zypper) from the server OS and drops `sudo` for root.
- When it does not understand: "Did you mean…" with clickable examples, or "Didn't get that. Try again.". When data is missing it asks for exactly what it needs.
- Each command comes with a short explanation, a part-by-part breakdown ("What this means") and alternatives.
- Dangerous commands (deleting folders, reboot, firewall, resetting commits…) show a warning and are not inserted until you confirm. "I know what I'm doing" turns the warnings off (restore: Settings → Behavior). Commands such as deleting `/` or `/etc` are never produced.
- Type "help" in the AutoQT bar for categories and examples; click one to run it.
- AutoQT icon in the terminal toolbar, shortcut `Ctrl+Shift+A`. Input is shell-injection safe: values are escaped.
- **English**: the interface is fully translated; pick the language in Settings (Auto / Русский / English). AutoQT understands Russian and English.

## 0.3.5
- Auto-update: a banner at the top during the check ("Check for updates" and a silent check at startup). No new version and the banner disappears; a new one and it offers to update, with a download progress bar and a restart. Installed builds only; Portable opens the release page
- Skins: North, Sunset, Mint, Neon, Lavender, Sakura, plus seasonal New Year (garland, snow, a hat on the logo) and Halloween. Each has its own terminal color scheme
- SFTP reworked: pane headers, clickable path segments (double-click to type by hand), icons and colors by file type, size and modified date, sorting, keyboard (arrows, Enter, Backspace, F2, Delete), drag-and-drop highlight, copy notifications
- Terminal: the last line is no longer cut off, including in full screen. The size is recalculated on any window change and the bottom padding is correct
- The New Year hat now sits on the left part of the logo and is larger
- The build supports code signing (once a certificate exists); a [signing policy](CODE_SIGNING_POLICY.md) was added
- Tabs: no system scrollbar, scroll with the mouse wheel
- The terminal pane title is bold Nunito instead of monospace

## 0.3.4
- The terminal draws box characters and powerline symbols as solid lines, Nerd Font is bundled, emoji width follows Unicode 11: zsh with powerlevel10k looks like in Termius
- The server OS is detected automatically; the host card shows its logo and color (you can set your own color)
- Host card: click to connect, hover for "SFTP" and "Edit"
- Custom window title bar with its own minimize / maximize / close buttons, collapsible sidebar (Ctrl+B)
- All questions (sync, server fingerprint, file replacement) appear in app dialogs instead of system Windows dialogs
- Host card: on hover the labels slide up and the buttons slide in
- Animations, a connection screen with a readable error and a "Retry" button (can be turned off in settings)
- Host menu: reworked buttons, a red "Delete"
- New icon, a living mark in About (try clicking it)
- Sync of hosts, keys, snippets and tunnels with an 8-word phrase, [protocol](docs/SYNC.md)

## 0.3.3
- Public project page, automatic release descriptions

## 0.3.2
- Icons in the interface

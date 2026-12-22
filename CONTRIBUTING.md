# Contributing

Bugs and ideas: [Issues](https://github.com/northlinng/quickterm/issues). For bugs, the "Copy bug report info" button in About is handy.

## Development setup
Requires Node.js LTS.

    npm install
    npm start
    npm test

Layout: `src/main.js` (Electron process, SSH, storage), `src/preload.js` (bridge), the other files in `src/` are the UI. The sync protocol is described in `docs/SYNC.md` and covered by tests in `test/`.

## Branches
Day-to-day work lands on `unstable`. `main` only receives signed, reviewed changes (see `tools/promote.ps1` on Windows, `tools/promote.sh` elsewhere). Open pull requests against `unstable` unless a maintainer says otherwise.

## Releases
Bump `version` in `package.json` (and `package-lock.json`), add a section for it to `CHANGELOG.md`, promote to `main`. The release workflow does the rest: build, tag `vX.Y.Z`, publish. A push to `main` without a new version releases nothing.

## Pull requests
- Prefer small, focused PRs with a clear description.
- Run `npm test` before submitting.
- Never commit secrets or private keys.
- Commit messages are short and in English, in the form `[0.4.0+N] Short Title`.
- GitHub-facing documentation (README, templates, workflows, docs) is written in English; Russian copies live next to them as `*.ru.md`.

## Screenshots and icons
`python3 tools/make-screenshots.py` rebuilds the README images, `python3 tools/make-icons.py` rebuilds the icons from `build/icon-source.png`.

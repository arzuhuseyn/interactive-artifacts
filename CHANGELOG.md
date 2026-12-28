# IA Player changelog

Every Player release, including a beta, has a dated entry here. Player releases and the IA file format have separate version histories. See the [format specification](spec/format.md) for compatibility.

**Unreleased · Authoring**

- The homepage now requests updated styles and scripts when they change, so returning visitors see the latest creator layout.

- Generate a self-contained prompt for an AI agent or package a single HTML page as a verified .ia file in the browser. Choose an example prompt or write your own, and restore your draft after trying an example. The standalone IA Creator also works offline.

## 0.4.0-beta.2 — 2026-12-28

[Download Beta 2 and checksums](https://github.com/arzuhuseyn/interactive-artifacts/releases/tag/v0.4.0-beta.2)

### Windows

- First public x64 installer. Install for the current Windows user, launch from Start and select IA Player under **Open with** for an .ia file.
- Review the file, choose private or remembered playback, and approve individual sites for the session. Windows has no Mac permission bridge, Finder gallery or backup sheet.

### Mac

- **Access → Backup and recovery** keeps local recovery points, exports password-protected backup files and lets you undo a restore. This covers the artifact’s localStorage. IndexedDB, native notes and unsaved edits are excluded. [Learn how to back up](docs/state.md).
- **Choose all** selects the listed permissions and leaves prompts for other sites off. Remember choices for the exact file and optionally start automatically on a later open. Device actions still need confirmation.
- Improved clicks and timeline dragging in embedded frames on Retina displays. Connected playback has a larger memory allowance. Reload can reuse the active file’s reviewed choices after an interruption.
- Added optional YouTube streaming and playback verification permissions, plus a reader for public channel feeds. If longer jumps stall after upgrading, review the [YouTube options](docs/web.md). Older approvals stay unchanged.

### Development

- Mac rebuilds retire replaced helper bundles so repeated builds do not accumulate full copies of Chromium.
- The site publishes this changelog, and CI checks release versions and installer links.

### Upgrade notes

Quit IA Player before updating. Keep the same Mac playback mode to see existing data. The Mac build is ad hoc signed and unnotarized. Windows Setup is unsigned. Operating systems may warn or block installation. Updates are manual. The file format remains IA 0.4.

## 0.4.0-beta.1 — 2026-12-28

[Download Beta 1 for Mac](https://github.com/arzuhuseyn/interactive-artifacts/releases/tag/v0.4.0-beta.1)

- First public Apple Silicon DMG for macOS 15 and later. This ad hoc signed beta was distributed without Apple notarization.
- Open packaged HTML, CSS, JavaScript and media, browse folders and preview artifacts in Finder.
- Review optional website and native access before playing IA 0.4 web projects. Use remembered or private browser storage.

# IA visual language

<img src="../site/mark.png" width="96" height="96" alt="IA logo with a coral dot, violet stem and mint play button">

The lowercase ia mark pairs a coral dot and violet stem with a mint play button. The welcome screen and icon generator share the vector drawing in `macos/Brand.swift`. Run `make icon` to refresh `site/mark.png` and generate the icon sets. After review, copy `.build/Player.icns` to `macos/Player.icns` before rebuilding the app.

| Role | Value | Use |
| --- | --- | --- |
| Paper | #fafaf8 | Documentation background |
| Charcoal | #191919 | Site text, demo and code surfaces |
| Graphite | #161616 | Welcome screen with a subtle dot grid |
| Mint | #78f8d4 | Primary Player action, results and active states |
| Violet | #b49aff | Illustration and brand accent |
| Coral | #ff7359 | Title punctuation and brand accent |
| Lavender | #e6dfff | Interactive example background |

Use the system sans for titles and controls. Use monospace for filenames, identifiers and short section labels. Keep native controls keyboard accessible and give each result a label and a value. Include text for unavailable files and permission states. Avoid conveying trust through color.

Use 8-point spacing increments, rounded panels and generous margins. Gallery thumbnails preview initial values without executing code. Web content defines its layout and theme. Host-owned review, permission and stop controls remain outside artifact content. Use the site calculator as a reference for translating changing values into geometric illustrations.

## Player navigation

The home screen opens a file or folder. The installed app keeps examples and developer tools separate from the playback window.

<img src="images/player-home.png" width="540" alt="IA Player welcomes a dropped file or folder and offers Open File and Open Folder">

The folder grid shows up to twelve previews per page. Player and Finder can display a verified embedded PNG without running the artifact. Files without a preview get fallback artwork. See [custom covers and automatic capture](publishing.md#previews).

![A page of the macOS gallery with illustrated and screenshot covers](images/player-folder.png)

Finder may cache a cover until the file changes. Run `make test-thumbnails` after installation to check fresh 1× and 2× previews.

The Player keeps trusted controls above the artifact in the same window. Use a single mint primary action, translucent surfaces and compact buttons with tooltips and accessibility labels. The review shows author and script warnings up front. File Details and File Info expose the profile and package hash.

# Chromium playback

## IA Player

Use **Open Folder** to browse local artifacts. Select a thumbnail to review the file.

![IA Player showing twelve previews in the examples folder](images/player-folder.png)

Choose **Play** after reviewing a file. The artifact fills the playback window. Controls overlay the top edge briefly and reappear when the pointer reaches that edge. Pinning the controls reserves the height of the title bar above the artifact. Opening IA Player starts one sandboxed Chromium helper. It waits on a private connection without loading any artifact. Only after approval does the Player send a bounded snapshot over that connection. The helper validates the snapshot and package digest with the bundled reader. Valid offline-web projects can run without digest registration. The lab pins known test inputs in [reviewed.json](../chromium/reviewed.json). The same file provides custom preview labels.

Remembered sessions use a [stable origin and dedicated profile](state.md). Private playback and automatic previews use fresh in-memory partitions. The Player opens a connection to a private XPC launcher. It checks the calling app’s bundle path and spawns Chromium in a separate sandbox. The launcher passes one end of an anonymous Unix socket pair to the Player and the other to Chromium. Its application group entitlement supports Chromium’s Mach service namespace. No shared directory is needed for playback. The main Player and offline engine have no network entitlement. [Connected playback](web.md) uses a separate sandboxed launcher with network client and server entitlements. Only the authenticated local proxy listens on loopback. A separate network-only sandboxed IA Video helper displays an approved YouTube or Vimeo player using a nonpersistent WebKit view without an artifact bridge. The local ad hoc Electron build lacks Hardened Runtime. The native Player has a separate signature.

Chromium renders offscreen. The engine signals readiness on the inherited socket. The launcher returns its process ID with the private connection. A session number prevents late input or frames reaching a different artifact. It forwards mouse, scroll and keyboard events from the artifact area and receives bounded BGRA frames. A native Node-API module copies visible BGRA rows from each local IOSurface into a reusable buffer. Chromium releases the texture immediately. Only one frame per session can be outstanding. The Player follows the window’s backing scale. On Retina displays Chromium draws twice as many pixels per axis while CSS layout and input stay in points. The Player applies page zoom in Chromium independently of the Retina scale and reapplies it when navigation commits. Pointer coordinates follow only the backing scale. The longest side of the logical viewport is capped at 2048 points. Large windows scale the result. The surface currently provides no browser accessibility tree, native text composition or standard clipboard shortcuts. See [one-time access requests](permissions.md) for plain-text exchange and other native operations.

**Stop**, returning to the folder and closing the window destroy the artifact window. Chromium flushes remembered data and discards private storage. The helper stays available without an active page. Quit closes the connection and exits the helper. To quit on window close, turn off **IA Player → Keep IA Player in Menu Bar**. No login item is installed.

During playback the helper samples the combined working sets of Chromium processes every 100 ms and exits above 768 MiB. It also ends playback after 300 renderer CPU seconds, 30 minutes elapsed, or four seconds without a responsive renderer. Reload can start a fresh session after a limit or crash. These checks depend on the Electron main process remaining responsive and can miss brief spikes. See [security boundaries](../SECURITY.md).

## Development checks

Use Node 22.12 or later with its development headers, npm and Xcode. Run `make chromium-setup` to install locked dependencies and cache the checksum-verified Mac App Store build of Electron for the current architecture. Run `make test-import` on a logged-in Mac to test in-window rendering, keyboard and pointer input, resizing, sustained large Retina animation, reuse across multiple files, Stop and Quit.

The standalone lab has no user-selected file entitlement. Run `make chromium-lab` to launch Wave Studio. Use Artifacts → Shore Studies to test local images, JSON and a font. Launch through Make to start the external process supervisor. Use ⌘. to stop.

Run `make test-chromium` for two normal sessions, a busy renderer and a memory-pressure case. The lab supervisor samples process-group RSS every 75 ms and shuts down the group on failure. Inspect `.build/chromium-report.json`.

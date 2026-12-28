# IA Player for Windows x64

Extract the entire ZIP into a new local directory. Run **IA Player.exe** and select a local web artifact. The native review shows its file hash, optional cover and publisher fingerprint. Cancel is the default. Choose Play only after reviewing the source. Play remembers browser data. Play privately uses memory only. Clear data asks for confirmation before replacing saved state. Ctrl+O opens a new file, Ctrl+R reloads and Ctrl+W stops playback. Ctrl+=, Ctrl+minus and Ctrl+0 control zoom.

IA 0.4 files offer a choice among offline playback, prompts during playback and selecting individual websites before starting. Website approval lasts for this session. Close the window to end connections. Allowing a website can disclose saved data. Mac capture, file and remembered permission controls are unavailable here.

For optional per-user Open With registration, run `./register.ps1` from PowerShell in the extracted folder. Choose IA Player for .ia in Windows Default apps if desired. Registration points to this folder. The CLI and reader are in `resources/helpers`.

This developer build uses Electron’s sandbox, an isolated browser profile per storage identity and the shared allowlist of verified package assets. It has no native permission bridge, QuickJS, gallery or Explorer thumbnail extension. It does not have the additional macOS App Sandbox. Use only reviewed projects. The build is unsigned.

From a Windows checkout with Rust, Node 22.12+ and npm, run the commands in the Windows job in `.github/workflows/checks.yml`. Set IA_BIN to target/release. Check launching the extracted app, the review and cancel buttons, navigation in Shore, an invalid file, zoom, Stop, Open With and blocked remote resources on a Windows desktop before distribution.

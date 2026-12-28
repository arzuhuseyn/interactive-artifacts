# IA Player for Windows x64

[Download IA Player 0.4.0 Beta 2 for Windows](https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v0.4.0-beta.2/IA-Player-0.4.0-beta.2-Windows-x64-Setup.exe) · [SHA-256](https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v0.4.0-beta.2/IA-Player-0.4.0-beta.2-Windows-x64-Setup.exe.sha256)

This beta is unsigned. Windows may show an unknown publisher warning or block installation. Only install software you trust. To check the download, compare the result below with the published SHA-256 file in the same release.

```powershell
Get-FileHash .\IA-Player-0.4.0-beta.2-Windows-x64-Setup.exe -Algorithm SHA256
```

1. Quit IA Player and run Setup. The default installation is under your user account in LocalAppData, Programs, IA Player.
2. Launch **IA Player** from Start and select a local .ia file. You can also right-click an artifact and use **Open with**. The installer preserves your default app choice.
3. Review the title, file hash, optional cover and publisher fingerprint. Cancel is the default. Choose **Play** to remember browser data or **Play privately** for a temporary profile. **Clear data** asks for confirmation before replacing saved state.
4. For IA 0.4 web projects, stay offline, ask during playback or select individual sites before starting. Closing playback ends the website grants. A site you approve can receive saved data.

Use Ctrl+O to open a file, Ctrl+R to reload, Ctrl+W to stop and Ctrl+=, Ctrl+minus or Ctrl+0 to adjust zoom. Install updates manually. To remove the app, use Windows Settings → Apps → Installed apps. Uninstalling leaves the saved browser profiles in place. Use Clear data before uninstalling to reset an artifact.

## Platform differences

Windows uses the Electron sandbox and the shared verified asset reader. It has no additional macOS App Sandbox, native permission bridge, persistent website grants, backup and recovery controls, folder gallery or Explorer thumbnail extension. Review projects before opening. See the [Mac guide](../docs/chromium.md) and [storage details](../docs/state.md).

## Building the installer

Use a Windows x64 checkout with Rust, Node 22.12+, npm, Python and Inno Setup 6. Follow the [Windows CI job](https://github.com/arzuhuseyn/interactive-artifacts/blob/main/.github/workflows/checks.yml). It stages the locked runtime and native helpers, exercises playback, compiles windows/installer.iss, then checks installation, Open With, the installed payload and removal on a disposable runner. For a portable developer build, keep the entire staging folder together. The EXE inside the staging folder requires its adjacent runtime files.

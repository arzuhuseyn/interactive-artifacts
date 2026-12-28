<p align="center"><img src="../site/mark.png" width="80" height="80" alt="IA logo"></p>

# Interactive Artifacts documentation

[Build your first artifact](getting-started.md) · [Browse the examples](../examples/README.md) · [Read the format specification](../spec/format.md)

## Play a file

[Download Mac or Windows installers](../README.md#start-here) · [Windows setup](../windows/README.md) · [Changelog](../CHANGELOG.md) · [Mac backup and recovery](state.md#backup-and-recovery-on-mac)

| [macOS Player](chromium.md) | [Web Player](browser.md) |
| --- | --- |
| ![Open File and Open Folder on the IA Player home screen](images/player-home.png) | ![Drop a file or choose an example in Web Player](images/web-player.png) |
| [Install from source](../README.md#start-here) and open a file or folder. | [Run the local site](../site/README.md) to review a file in your browser. |

Only run code you trust. See [security boundaries](../SECURITY.md), [permissions](permissions.md) and [privacy](privacy.md) before sharing data with an artifact.

## Create and share

- [Ask an AI agent](agents.md) to create a file without installing development tools.

- [Quickstart](getting-started.md) walks through a complete counter project.
- [Saving progress](state.md) explains private playback and storage across signed updates.
- [SDK reference](sdk.md) covers the Node authoring library and optional browser bridge.
- [MCP tools](../mcp-server/README.md) validate and package projects from an agent.
- [Publishing](publishing.md) covers previews, signing and publisher verification.

## Work on IA

- [Visual language](design.md) shows the logo, palette and desktop navigation.
- [Runtime details](chromium.md) and [Web Player compatibility](browser.md) explain the two playback environments.
- [Format 0.4](../spec/format.md) and the [manifest schema](../spec/manifest.schema.json) define the archive contract.
- [Contributing](../CONTRIBUTING.md) and [release checks](../release/README.md) cover development and distribution.

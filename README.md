<p align="center">
  <img src="site/mark.png" width="100" height="100" alt="IA logo">
</p>

<h1 align="center">Interactive Artifacts</h1>

<p align="center"><strong>One file. Fully interactive.</strong></p>

<p align="center">
  <a href="https://iafiles.com/">Website</a> ·
  <a href="https://iafiles.com/player.html">Web Player</a> ·
  <a href="#start-here">Get started</a> ·
  <a href="examples/README.md">Examples</a> ·
  <a href="docs/README.md">Documentation</a> ·
  <a href="spec/format.md">Format</a> ·
  <a href="CONTRIBUTING.md">Contribute</a>
</p>

Package HTML, CSS, JavaScript and media into a single portable <code>.ia</code> file. Build a game, simulation, presentation or tool with <code>iactl</code> and share it with someone who can play it offline.

<p align="center">
  <a href="examples/night-shift/"><img src="examples/night-shift/ia-preview.png" width="32%" alt="Night Shift, an isometric city builder"></a>
  <a href="examples/koi/"><img src="examples/koi/ia-preview.png" width="32%" alt="Koi swimming among lily pads"></a>
  <a href="examples/slipstream/"><img src="examples/slipstream/ia-preview.png" width="32%" alt="Slipstream, an arcade race at sunset"></a>
</p>

**Developer preview · [MIT](LICENSE)**. Only play files you trust. Read the [security boundaries](SECURITY.md) before opening packages.

| [IA Player for macOS](docs/chromium.md) | [IA Web Player](https://iafiles.com/player.html) |
| --- | --- |
| [![Desktop folder view with artifact previews](docs/images/player-folder.png)](docs/images/player-folder.png) | [![Browser file picker and example gallery](docs/images/web-player.png)](docs/images/web-player.png) |
| Browse local files, play in sandboxed Chromium and optionally remember progress. | Review a file in your browser and try it with [temporary storage and limited compatibility](docs/browser.md). |

[Author with MCP](mcp-server/README.md) · [Permissions](docs/permissions.md) · [Previews, signatures and SDK](docs/publishing.md) · [Windows preview](windows/README.md) · [Local release rehearsal](release/README.md)

## Start here

### Ask an agent to build a file

[Copy a prompt](https://iafiles.com/#agents) or use the [standalone recipe](docs/agents.md). No local setup is required. An agent with file tools can return a downloadable .ia file. For a text-only chat, paste the complete HTML into the [browser packager](https://iafiles.com/#package-html).

> Build an interactive weekly meal planner with an editable grocery list. Follow https://iafiles.com/llms.txt and return a downloadable .ia file. If you cannot attach files, return one complete HTML page.

### IA Player 0.4.0 Beta 2

| Download | Requirements | Signing |
| --- | --- | --- |
| [Mac DMG](https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v0.4.0-beta.2/IA-Player-0.4.0-beta.2-macOS-arm64.dmg) · [SHA-256](https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v0.4.0-beta.2/IA-Player-0.4.0-beta.2-macOS-arm64.dmg.sha256) | Apple Silicon, macOS 15+ | Ad hoc signed, unnotarized |
| [Windows Setup EXE](https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v0.4.0-beta.2/IA-Player-0.4.0-beta.2-Windows-x64-Setup.exe) · [SHA-256](https://github.com/arzuhuseyn/interactive-artifacts/releases/download/v0.4.0-beta.2/IA-Player-0.4.0-beta.2-Windows-x64-Setup.exe.sha256) | Windows x64 | Unsigned |

Your OS may warn or block these builds. Only install downloads you trust. Quit the old version, then drag the Mac app to Applications or run Windows Setup. Updates are manual.

[Changelog](CHANGELOG.md) · [Windows installation](windows/README.md) · [Mac backup and recovery](docs/state.md#backup-and-recovery-on-mac) · [Permissions](docs/permissions.md)

On Mac, choose **Access → Backup and recovery** for password-protected localStorage exports. Windows supports remembered and private playback with session-only website grants.

### Build from source on Mac

Use a Mac with Xcode selected, Rust and Cargo, Make, Python 3, Node 22.12+ and npm. Quit any previous copy before installing. The first build downloads the locked dependencies and Electron runtime. The installer backs up the previous local build under .build.

```sh
make install
open examples/waves.ia
```

Check the title and file ID under **File Details**. Choose **Play**. Try **Cancel out** and **Reinforce** in Wave Studio. IA Player keeps the original file and controls the session. Use **Stop** to end playback. In [Solar System](examples/solar-system.ia), use **Back** and **Forward** for page history, **Reload** to reload the current page and **Close Artifact** to return to the folder.

Web artifacts use the entire window. Move the pointer to the top edge to reveal controls. Drag the title to move the window, use the pin to keep controls visible, or choose **Toggle Full Screen** in the **…** menu. Pinned controls reserve a strip matching the native title bar above the content.

Start at 100% to use the authored CSS layout. Use **⌘=** or **⌘−** to adjust the page from 50% to 300%. Click the percentage or press **⌘0** to reset it. IA Player remembers your zoom for the exact file version. Pages with fixed widths can leave space around their content.

Closing the window ends the artifact and keeps IA Player ready in the menu bar. Click the play icon and choose **Show IA Player**, or double-click another file. **Quit IA Player** (⌘Q) closes the background helper too. Turn off **IA Player → Keep IA Player in Menu Bar** to quit on window close. No login item is installed.

Use **Open File** (⌘O), **Open Folder** (⇧⌘O) or drop a local file or folder on the [home screen](docs/images/player-home.png). A folder shows twelve static previews per page. **Export Original** (⇧⌘S) saves the exact original bytes to a new file. Changes stay outside the archive. Artifacts can [save progress](docs/state.md) with localStorage and IndexedDB. Turn off **Remember data on this Mac** during review for private playback. Try [Patchwork](examples/patchwork.ia).

- [Examples](examples/README.md) include [Shore Studies](examples/shore.ia), [Gust](examples/gust.ia) and [Print run](examples/print-run.ia).
- [Build the site and Web Player](site/README.md) with the Rust WebAssembly target, then run `make docs` for the [local website](http://127.0.0.1:8080/). Only preview files you trust. Browser playback has [compatibility limits](docs/browser.md).
- [Developer quickstart](docs/getting-started.md) · [SDK reference](docs/sdk.md) · [Permissions API](docs/permissions.md) · [State](docs/state.md) · [Privacy](docs/privacy.md)
- Run `make mcp-setup test-mcp` and `node mcp-server/config.js` to connect an agent.
- See [contributing](CONTRIBUTING.md), [design](docs/design.md), [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).

## Local audio and video

Open [Tide](examples/tide.ia), choose **Play** in the Player, then **Play film**. Scrub the loop, change speed or mix in surf. The animation and filtered noise are generated locally with [FFmpeg](tools/tide.py).

List the media files in `.ia.json` alongside your HTML. Use relative URLs such as `<video controls src="media/light.webm"></video>`. The CLI chooses IA 0.2 for packages containing media. Existing projects continue to produce IA 0.1. Use WebM VP9 video and PCM WAV audio for the tested combination. Other codecs depend on the player. See the [media contract](spec/format.md#local-media).

## Playback policy

After validation and your approval, IA Player runs web and offline-web projects up to 16 MiB archived and 32 MiB expanded, with an 8 MiB limit per file. You can edit and repack code without updating the Player. The example digest list selects custom covers and protects lab fixtures. Passing validation does not establish safety. See [Chromium playback and testing](docs/chromium.md).

Older JSON-only calculators are unsupported. Use the updated examples or recreate a calculator through MCP. The independent [isolated HTML subset](spec/isolated-html-v1.md) remains available for the [Score keeper](fixtures/score.ia) QuickJS experiment.

## Make a playable file

```sh
make cli
target/debug/iactl unpack examples/print-run.ia edition
# Edit the initial quantities in edition/values.json.
target/debug/iactl pack edition
target/debug/iactl validate edition.ia
open edition.ia
```

Keep the title and description identical in `.ia.json` and `values.json`. Use a new directory and output name for each build. [Calculator fields](mcp-server/README.md) describe the sample's inputs. Other web packages can use their own data formats.

## Finder thumbnails

Run `make install` and use Finder icon view (⌘1). Under View → Show View Options (⌘J), enable **Show icon preview**. Choose a size of 128 points or larger for readable labels. If previews are disabled, check System Settings → General → Login Items & Extensions → Quick Look for IA Thumbnails.

The sandboxed extension validates the local file using the same Rust package reader as IA Player. It draws initial values without executing code, opening the app or granting capabilities. Unsupported files and small icons use the .ia document icon. Run `make test-thumbnails` after installing to request distinct previews from macOS.

## Package an existing website

Use a public deployment folder with a root index.html. Review the inventory for sensitive files before sharing.

```sh
iactl pack dist
iactl inspect dist.ia
iactl import https://iafiles.com/ home.ia
```

[IA 0.4 web projects](docs/web.md) can use ordinary HTML, inline CSS and JS, compiled frontend bundles, WebAssembly and optional site access. Network access starts off. The Mac Player can ask per destination for data, code and inline frames. Import needs Python 3 and permission to copy the site. Server code and authenticated sessions stay on the server.

## Create an offline-web project

Use Rust and Cargo (tested with 1.95). From this directory run

```sh
make cli
./target/debug/iactl init hello
./target/debug/iactl pack hello
./target/debug/iactl validate hello.ia
./target/debug/iactl inspect hello.ia
```

Open [the counter source](fixtures/counter/index.html) in a browser to try the interaction. The corresponding [counter.ia](fixtures/counter.ia) is a test vector for this writer. Open hello.ia in IA Player to test it.

## Edit and repack

`iactl init` creates a hidden [project file](fixtures/counter/.ia.json). Edit it to set the metadata and list every file to include. For example, a project with a nested entry point and local image can use

```json
{
  "title": "Field notes",
  "description": "Explore the night sky.",
  "version": "1.2.0",
  "entry": "pages/start.html",
  "files": ["pages/start.html", "scripts/main.js", "assets/sky.png"]
}
```

All paths are relative to the project root. The entry must be listed. Use lowercase names and the [path and extension rules](spec/format.md). A file cannot also be a directory. Only listed files enter the archive. The writer excludes `.ia.json` and generates the manifest, hashes and offline permissions. Without a project file, the packer discovers supported public assets and writes IA 0.4.

To make an editable copy of Gravity, run these commands from this directory on macOS or Linux.

```sh
./target/debug/iactl unpack fixtures/gravity.ia my-gravity
# Edit my-gravity/.ia.json and the source files here.
./target/debug/iactl pack my-gravity
./target/debug/iactl validate my-gravity.ia
```

Omit the destination to unpack beside the archive with its final extension removed. Choose an explicit new name if the source folder already exists or you plan to repack beside the original. The parent directory must exist. Unpack verifies the complete package, writes a private staging directory and publishes it only if the destination is absent. Packing also refuses to overwrite an existing archive.

Keep the original for byte-exact sharing. Projects with at least 256 KiB of payloads automatically try Deflate. For a smaller project use `iactl pack --compress DIRECTORY`. The writer uses Store for members under 128 bytes, incompressible data and members that would exceed the 100:1 expansion limit. Repacking can change the package ID.

## Read an archive

`validate` checks the ZIP records, path and expansion budgets, strict JSON manifest, permissions, inventory, CRC and SHA-256. `inspect` runs the same checks before printing metadata, the whole-file ID and each payload hash. Both accept Store and Deflate and leave the directory untouched.

Success returns 0. Failure returns 1 with a [diagnostic code](spec/format.md#failure-behavior) on stderr. A rejected archive produces no metadata. A separate process receives the input handle and has 10 seconds to finish. It runs with the current user's OS permissions. The child process provides a deadline and crash containment only.

A valid result establishes structural consistency. It cannot authenticate the creator, qualify image decoders or establish that a script is safe to run. Only `unpack` extracts files. No command executes archive code.

## Run locally

Use Rust, Cargo, Make, uv, Python 3.12 and Node.js. The Mac Player needs macOS with Xcode selected and a desktop login. From this directory run

```sh
make test
make test-chromium
make test-worker
make test-import
make preview
```

The first run uses uv to create .venv and install dependencies from uv.lock. Once populated, use `CARGO_NET_OFFLINE=true UV_OFFLINE=1 make test` to check offline. Run `make doctor` to report the local Mac toolchain.

| Command | What it checks |
| --- | --- |
| `make check` | Two reference archives and seven expected rejections, without running JavaScript |
| `make build` | Generate and check .build/gravity.ia and .build/capacity.ia |
| `make verify` | Build twice from source, compare both runs and the supplied archives byte for byte |
| `make smoke` | Execute the two reviewed scripts against a mock DOM in Node |
| `make test-cli` | Check the writer, both reader commands and editable project round trips |
| `make test` | Run check, verify, smoke and test-cli |
| `make player` | Build and locally sign IA Player with its reader and isolated runtime |
| `make test-worker` | Check the signed native worker, denial controls, Stop, timeouts and 60 calculations |
| `make test-import` | Run the signed document controller and packaged reader tests |
| `make preview` | Launch IA Player at the file and folder chooser |

## Format review

ZIP plus a strict manifest is a practical starting point for offline exchange. The inventory and hashes make accidental changes detectable. Keeping private state outside the archive also lets a reader forward the original unchanged.

If independent writers should produce the same archive ID, publish exact JSON whitespace, escaping and ZIP metadata conventions. For now the byte comparisons pin only this writer.

The binary is `./target/debug/iactl`. To use the short command in the current shell, run `export PATH="$PWD/target/debug:$PATH"` from this directory. The macOS application is `.build/IA Player.app`.

## Trust boundary

Use reviewed examples only. Node runs the fixture tests with your account's permissions. The Python checker is a development tool. Use the Rust reader to validate archives and read the [security boundaries](SECURITY.md) before opening files.

### Build a web app

Run these commands after `make cli`. Choose `vanilla`, `react` or `vue`.

```sh
target/debug/iactl init --template react studio
target/debug/iactl build studio
target/debug/iactl dev studio
```

Edit the files listed in `studio/.ia.json`. Build prints JSON paths to a versioned archive and a PNG preview or static SVG summary in `.ia-build/`. Dev watches changes and opens each new build on macOS. Use `--no-open` before the directory for build-only watching. Stop with Ctrl-C. Each distinct build keeps its own files. Run `target/debug/iactl pack studio` to export a named copy alongside the project. Existing exports are preserved.

Framework starters include a local production runtime with a small set of exports. Use render functions with the bundled module. The 16 MiB archive budget includes this runtime. Build and dev can run project code in the offline Chromium lab. Use `build --static` for untrusted sources and reproducible packaging.

The MCP tool `create_web_artifact` takes a name, title, description, optional entry and template, and a files array. Each file supplies a relative path, content and optional encoding (`utf8` or `base64`). With no template supply the complete project including index.html. With a starter, supplied paths replace or extend its files. The tool writes a validated archive and static preview in IA_WORKSPACE.

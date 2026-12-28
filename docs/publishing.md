# Building and sharing an Interactive Artifact

## Previews

Use `make chromium-setup chromium-app` once on a Mac with the development dependencies, or unpack the local Author ZIP and run its bundled iactl. Use `iactl build studio` on your own reviewed source. The build returns JSON containing an archive path, preview path and package ID. On macOS, the signed Chromium lab captures a muted frame at 1024 × 640 after page load and a 350 ms settling period. Capture can vary with animation, time and fonts. The preview is visible to anyone with the file. Check for private information before sharing.

For a reproducible custom cover, include a static 640 × 400 RGB or RGBA 8-bit PNG named `ia-preview.png` in the project root and list it in the files array of `.ia.json`. This takes priority over capture. The limit is 1 MiB. If capture is unavailable, times out or would exceed archive limits, the CLI warns and uses a static fallback. Windows authoring currently supports custom and fallback covers. Older packages still open.

Use `iactl build --static studio` for untrusted source. This never launches Chromium. The CLI writes a separate SVG summary when there is no embedded preview. The Player and Finder generate fallback artwork from verified metadata. The preview is illustrative and cannot establish what an artifact will do. The `pack` command uses only listed files. To share the automatic screenshot, send the archive returned by build.

## Publisher keys

Use a private directory outside the project. Anyone with the raw seed can publish under that key. On Windows choose an owner-only directory. Back up the key securely. Never put it in the files list or provide it to an agent.

```sh
iactl keygen "$HOME/publisher.ia-key"
iactl sign input.ia "$HOME/publisher.ia-key" signed.ia
iactl inspect signed.ia
iactl verify signed.ia EXPECTED_FINGERPRINT
```

Keygen prints the SHA-256 fingerprint of the public Ed25519 key. Share this fingerprint through an independent trusted channel. Compare the entire fingerprint in File Details or use verify with the known value. A signature identifies a key. The Player does not certify a legal name, automatically grant permissions or skip review. Ordinary validation accepts unsigned packages. Require an expected key to prevent unsigned substitutions. Editing and repacking an unpacked project produces an unsigned archive. Sign it again after review.

## SDK and agents

The Node 22.12+ author SDK accepts the same projects as the web MCP tools. Set IACTL to an absolute path to the command when using a separate distribution. Run this example from the SDK parent directory in a Node ES module.

```js
import {author, verify} from './sdk/index.js'
const project = {
  name:'studio', title:'Studio', description:'Local counter',
  template:'vanilla', files:[]
}
const draft = author(project)
const saved = author(project, './')
if (saved.packageID !== draft.packageID) throw Error('Changed build')
console.log(verify(saved.path))
```

Call `build(directory)` to build existing source without execution. Set `{capture:true}` explicitly for trusted sources. To use the browser SDK, copy sdk/player.js into the artifact and list it in the inventory. Call `request('storage.read')` directly from a click handler. Check `available()` and handle denial. Native access is optional and available in macOS Player only.

For agents, call `validate_web_artifact` first. Correct diagnostics and confirm the page list, then send the same request to `create_web_artifact` and compare package IDs. The server never executes supplied HTML or scripts, signs artifacts or overwrites an existing output.

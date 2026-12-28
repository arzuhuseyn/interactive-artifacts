# SDK reference

Use the local SDK directly from a Node 22.12+ ES module. Start with `make cli`. The library resolves a bundled iactl or the checkout’s debug build. Set `IACTL` to an absolute executable path to override it. Calls are synchronous. Catch exceptions and show diagnostics without exposing local filesystem paths to other users.

| Call | Result |
|---|---|
| `author(project)` | Validates in a temporary directory. Returns packageID, validated, pages, files and cover. |
| `author(project, output)` | Adds path and preview. Writes under an existing output directory and refuses to replace an archive. |
| `build(directory, {capture:false})` | Returns path, preview and packageID after validating the result. Enable capture only for trusted projects. |
| `verify(path, fingerprint?)` | Returns validation text or throws. Supply a trusted 64-character lowercase hex fingerprint to require that publisher. |

The project contains name, title, description, optional entry and template, and an array of files. Each file has path and content. Use encoding utf8 for source or base64 for binary data. Names start with a lowercase ASCII letter followed by up to 47 lowercase letters, digits or hyphens. The SDK accepts up to 64 supplied files. Read the [Node types](../sdk/index.d.ts) and [browser types](../sdk/player.d.ts).

```js
import {author} from './sdk/index.js'
const project = {
  name: 'hello-reader', title: 'Hello', description: 'One offline page.',
  files: [{path:'index.html', content:'<!doctype html><title>Hello</title><h1>Hello!</h1>'}]
}
const report = author(project)
console.log(report.pages, report.packageID)
```

For optional native actions, copy [player.js](../sdk/player.js) to the project, list it in .ia.json and use an external module script. Include a button with id copy and an output element in your HTML.

```js
import {available, request} from './player.js'
const button = document.querySelector('#copy')
button.disabled = !available()
button.onclick = async () => {
  const status = document.querySelector('output')
  try {
    await request('clipboard.write', 'One selected memo')
    status.value = 'Copied'
  } catch {
    status.value = 'Not copied'
  }
}
```

The host may decline any call. Request only the exact data needed for this action. The permissions reference lists accepted operations, limits and result types. Save ordinary progress with localStorage or IndexedDB in the desktop Player.

## Existing frontend builds

Set `profile` to `web` for IA 0.4 in a web authoring request. Provide the public HTML, CSS, JS and assets. The optional `origins` array lists canonical HTTPS or WSS origins for review. The tools do not grant access or contact those sites. Omit the profile for the legacy offline-web defaults.

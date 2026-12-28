# Build your first artifact

An Interactive Artifact packages a frontend in one file. Already have a website? [Package its public build or import a URL](web.md). Author ordinary HTML, CSS and JavaScript. Keep the editable folder. Give readers the resulting `.ia` file. No IA library is needed for rendering or local progress.

## Open a file

[Get the Mac or Windows beta](https://iafiles.com/#install). On Mac, drag the app to Applications. On Windows, run [Setup](../windows/README.md). Open an .ia file, review the requested websites and choose remembered or private playback. Try the [Web Player](../site/player.html) without installing. See [recent changes](../CHANGELOG.md).

## A counter in five minutes

Get the [source repository](https://github.com/arzuhuseyn/interactive-artifacts) and run the commands below from its root. Install Rust with Cargo, Node 22.12 or newer, Make and Python 3.12. On macOS select the Xcode developer tools. To build the CLI alone, use the following commands.

```sh
make cli
export PATH="$PWD/target/debug:$PATH"
iactl init --template vanilla clicks
```

Replace the contents of the following files in `clicks/`. Keep the generated project file named `.ia.json`. Its complete contents for this example are shown first.

```json
{
  "profile": "offline-web",
  "title": "Clicks",
  "description": "Count presses on this device.",
  "version": "1.0.0",
  "entry": "index.html",
  "files": ["index.html", "main.js", "style.css"]
}
```

**index.html**

```html
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Clicks</title>
<link rel="stylesheet" href="style.css">
<script defer src="main.js"></script>
<main><button>Count</button> <output>0</output></main>
</html>
```

**style.css**

```css
body { margin: 0; min-height: 100dvh; display: grid; place-items: center;
       background: #e6dfff; font: 2rem system-ui; }
button { font: inherit; border: 0; border-radius: 2em; padding: .3em 1em;
         color: white; background: #202024; cursor: pointer; }
```

**main.js**

```js
const display = document.querySelector('output')
let count = 0
try {
  const saved = Number(localStorage.getItem('count'))
  if (Number.isSafeInteger(saved) && saved > 0) count = saved
} catch {}
display.value = count
document.querySelector('button').onclick = () => {
  display.value = ++count
  try { localStorage.setItem('count', String(count)) } catch {}
}
```

Build without executing the source. The build returns versioned paths in JSON. Pack writes a named copy alongside the folder. Use a fresh name for each exported copy.

```sh
iactl build --static clicks
iactl pack clicks
iactl validate clicks.ia
iactl inspect clicks.ia
iactl unpack clicks.ia clicks-source
```

Open [Web Player](../site/player.html), choose clicks.ia and check its title and file list. Select Play with these choices for this code you just wrote. Press the button twice and expect 2. On macOS, use `make install` from the checkout, then `open clicks.ia`. With remembering enabled, close and reopen the same file to confirm the counter still reads 2.

## Develop a larger project

- Start with `iactl init --template react studio` or `iactl init --template vue studio`. These templates carry their runtime locally. Bundle your own dependencies before packaging and include applicable licenses.
- List every asset in the files array, including nested pages, data, fonts, media and imported modules. Use lowercase portable paths. For example, link from index.html to `pages/about.html`, then use `../style.css` on that page.
- Keep secrets out of the archive. Every included file is readable. Render user content with textContent, validate restored data and handle storage failures. Treat previews as public.
- Design for a resizable canvas. Prefer relative sizes, allow keyboard navigation, label controls, support reduced motion and test small layouts. Resize canvas backing buffers for devicePixelRatio. Pause expensive work on pagehide.
- On macOS, run `make chromium-setup chromium-app` for preview capture. Use `iactl dev studio` for watched builds or `iactl dev --no-open studio` to avoid opening the Player. Capture runs the project, so use static builds for unfamiliar code.

## Troubleshooting

| Symptom | First check |
|---|---|
| A local image or script is missing | Check case, relative path and the files inventory. Network URLs are outside the format. |
| A build produced a separate SVG | Use a custom PNG cover or check the Chromium capture setup. |
| A memo disappeared | Check the package ID, private playback and whether the artifact saved it. Browser preview data ends with playback. |
| A request is denied | Call the macOS bridge directly inside a user click. Offer a fallback if the user declines. |
| A signed update has a fresh store | Check the publisher fingerprint and the explicit project ID in both archives. |
| Validation rejects the archive | Check the reader diagnostics below. Repack from source with iactl instead of editing ZIP members by hand. |

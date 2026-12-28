# Turn a website into an artifact

Use IA 0.4 for an existing website or a compiled frontend. Start with the directory you would upload to a static host. It needs an index.html or index.htm at the root. No IA JavaScript library is required.

```sh
iactl pack dist
iactl validate dist.ia
iactl inspect dist.ia
iactl unpack dist.ia editable
```

Open dist.ia in IA Player. Try it offline first. For a framework app, run your usual production build and package its output. The compatibility tests exercise bundled React, Vue and Svelte counters. Use real HTML paths or hash routing. A server-side router cannot handle missing paths inside the archive.

**Check the inventory before sharing.** The packer includes supported files even if no page links to them. Never pack your repository root or a folder with credentials. Hidden entries, common dependency directories and some configuration files are skipped, but discovery cannot identify every secret. Symlinks are rejected. Use a project file to control exactly what goes in.

## From a URL

```sh
iactl import https://iafiles.com/ home.ia
iactl inspect home.ia
```

Only import public pages you have permission to copy. Import needs Python 3.10 or later and contacts the selected HTTPS site, including linked resources. The CLI uses port 443, checks public addresses, pins each connection and rejects redirects to other origins. It does not use a browser session, send browser cookies or execute scripts. The default output is website.ia. Existing output files are preserved.

Import follows a bounded set of same-site static references in HTML, stylesheets and JavaScript modules. It rewrites paths, reports the captured file count and lists external dependencies it recognized. It can miss runtime-generated links, extensionless routes and computed imports. Prefer a public build folder when you have one. Review scripts and test the result before distributing it.

## Explicit projects

Save a file named .ia.json at the project root. For example, a small dashboard could use this inventory.

```json
{
  "profile": "web",
  "title": "Field notes",
  "description": "A local notebook with optional weather updates",
  "version": "1.0.0",
  "entry": "index.html",
  "files": ["index.html", "assets/App.js", "notes/index.html"],
  "origins": ["https://weather.example.org"]
}
```

The optional origins list supplements addresses found in source text. It can include unused strings such as documentation URLs. Code can also compute a new URL at runtime. Neither a declaration nor a publisher signature grants network access.

IA 0.4 accepts up to 127 payload files, 8 MiB each, 16 MiB archived and 32 MiB expanded including the manifest. The packer stores a site's root manifest.json as ia-root.webmanifest. That name is reserved. The Player serves the original URL and unpack restores the original filename. See the [format](../spec/format.md) for all path rules.

## Playback and consent

On Mac, **Review permissions** appears before the page runs. Select the sites this session can contact. **Data and media** covers requests such as images and API calls. **Scripts, styles and frames** allows external resources that can change the page. A WebSocket has its own switch. Unselected access stays blocked unless you choose **Ask during playback for other website access** or enable saved approvals. Choose **Play with these choices** to start.

The reader checks source text for file, camera, microphone, clipboard, video and other native requests. Select the prompts you want to receive. A selected request still needs confirmation when used. This check can find unused strings and miss dynamically generated requests. Additional device and file actions still require approval. Use **Access** to change blocks or review website access.

**Deny** blocks that type of access for the rest of playback. **Allow this session** permits further requests of that type to the same scheme, host and port. Code, styles and frames request a separate approval from ordinary data. A page can still interpret data as code, so review both carefully.

On Mac, **Choose all** at the top selects listed website permissions, saved approvals and native request prompts. It leaves **Ask during playback for other website access** off. Unlisted sites without a saved approval are silently blocked unless you specifically enable that option. **Clear all** deselects them. Both leave automatic playback and data retention unchanged. **Remember these choices for this exact file** is on by default. Clicking Play saves checked and unchecked fields for the next review. Cancel leaves previous choices untouched. Select **Play automatically next time** to skip review for identical copies. Hold Shift while opening to review again, or use **Access** during playback. Turn this option off and click Play to forget the selections. Private sessions ignore them. An edited file needs a new review. This preference saves which native requests can prompt you, without approving those actions.

You may remember a decision for an exact file when saving data. Choose **Use saved approvals for this file** during review to reuse them. Private sessions ignore remembered decisions. Use **Access** to forget website permissions and restart offline. Restarting discards unsaved work. Closing playback ends the connected helper. The Mac uses different sandbox containers for offline and connected playback. Clear saved data in each mode you used.

| Feature | Desktop web profile |
|---|---|
| Local pages | Relative and root paths, query strings, directory indexes, inline scripts and styles, modules, SVG, WebAssembly, canvas and WebGL where available |
| Progress | Standard localStorage and IndexedDB with optional persistence |
| Data | HTTPS fetch and XHR, images, fonts, media and WSS after permission. Normal TLS and CORS checks apply |
| Embeds | In connected mode use an ordinary HTTPS iframe. Providers can request additional domains. Their embedding, codec and sign-in restrictions still apply |
| Files on Mac | A file input can read one user-selected local file up to 1 MiB. A download link can save a generated Blob or data URL as a new TXT, CSV, JSON, PNG, JPG, WebP or PDF up to 1 MiB |
| Devices on Mac | A file input with capture and accept="image/*" or accept="audio/*" asks for one photo or a two-second clip. Continuous camera and microphone streams are unavailable |

Try the [connection check](../fixtures/connected.ia) and [file inputs](../fixtures/forms.ia). For inline video, put the provider's allowed embed URL in your page.

```html
<iframe title="Talk" src="https://player.vimeo.com/video/123456789" width="640" height="360"></iframe>
```

Replace the example ID with a video you can embed. Include a transcript or local alternative. In offline mode, recognized provider URLs use the existing [video permission flow](permissions.md).

## What stays on the server

IA packages the frontend. A login system, database, private API key, server rendering, service worker backend or custom response headers need their own infrastructure. Relative API calls resolve inside the package. Configure public HTTPS endpoints explicitly and support the browser's real cross-origin rules. Never bundle server secrets. Remote responses can change after a file is signed. Keep essential scripts and styles local where possible.

Older IA files keep their original runtime policy. Older Players cannot open 0.4. Keep an existing offline-web project when targeting those readers. The [browser preview](browser.md) supports a smaller subset, and the Windows preview offers session-only website approval.


### YouTube channel feeds on Mac

Connected Mac playback exposes `await window.ia.youtubeFeed(channelID)`. Check for the function first. It returns public Atom XML or null on denial or failure. Declare `https://www.youtube.com` and request **Data and media**. The reader accepts only a YouTube channel ID (UC and 22 ID characters), uses a fixed public feed URL, rejects redirects and limits each response to 256 KiB. Up to four reads can run at once with a limit of 48 per minute per playback. Treat all feed text as untrusted. Keep a cached list for offline use.

For embedded YouTube videos, opt into streaming data from rotating Google Video hosts in the review. This grants data exchange with single-level HTTPS subdomains of googlevideo.com on the default port. Other sites and executable resources still need their own permissions.

**Allow YouTube playback verification** lets an embedded YouTube player load scripts with GET from `https://www.google.com/js/th/` and send XHR requests (OPTIONS and POST) to `https://jnn-pa.googleapis.com`. This can prevent stalls after seeking. Only frames on `www.youtube.com` or `www.youtube-nocookie.com` with an HTTPS `/embed/<video ID>` URL qualify. The artifact itself receives no access to those endpoints through this option. **Choose all** includes it for artifacts that declare either YouTube origin. Earlier saved selections leave it off until you opt in.

# Web Player compatibility

[Open Web Player](../site/player.html) in a recent browser with WebAssembly, workers, Blob URLs and sandboxed frames enabled. Choose or drop a local file, review metadata, inspect its inventory and compare any publisher fingerprint through an independent channel. The file selection step runs the shared Rust reader inside a disposable worker. It does not run artifact code. Only select Trust and play for code you already trust.

![Web Player with a drop area and Night Shift, Koi and Slipstream examples](images/web-player.png)

| Feature | Browser preview | macOS Player |
|---|---|---|
| Offline-web IA 0.1–0.3 validation | Shared verifier | Shared verifier |
| Local scripts and styles | External project files, after parsing | Chromium loading order |
| Local assets | Common images, fonts, CSS URLs, media and local GET | Verified local resource routes |
| Modules | Simple literal relative imports without cycles | Native ES module loading |
| Pages | Relative links between listed HTML pages | Navigation and history |
| Storage | Temporary in-memory localStorage and sessionStorage methods | Optional remembered browser profile and IndexedDB |
| [YouTube and Vimeo](permissions.md) | Consent dialog, separate provider frame | Consent sheet, separate video panel |
| Native requests and isolated HTML | Unavailable | Supported |

This is a compatibility preview. A browser frame uses a different URL from the archive path. Code relying on location.pathname, import.meta.url, module resolution in complex bundles, dynamic resource loaders, CSS imports, workers, inline scripts, history or browser streaming can behave differently. Use desktop playback for these cases. Solar System uses page paths to identify planets and should be opened on desktop. Stop clears session state. The browser does not rewrite or export the original archive.

The scripts-only iframe runs with an opaque origin. The player supplies local resources as blobs, uses a restrictive content policy, blocks forms and omits the native bridge. This is not a network or CPU isolation guarantee. A script may attempt navigation or network activity, consume resources, imitate UI or display misleading content. Never type secrets into artifacts. Close the tab if playback hangs. Use only reviewed projects, especially when they contain personal information.

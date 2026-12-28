# Building the public site

The website is static. Serve the assembled directory, because the source templates alone omit the shared WebAssembly verifier, generated documentation, runner, licenses and playable example archives.

Both gallery pages use the screenshots in `site/gallery/` so they can be previewed directly from the checkout. When a featured example changes, copy its `examples/<name>/ia-preview.png` to `site/gallery/<name>.png`. The build checks that the two files match.

From the repository root with rustup, Cargo, uv, Node 22.12+ and Python 3.12+ available, run

```sh
rustup toolchain install 1.95.0 --profile minimal --target wasm32-unknown-unknown
make test-site
make docs
```

Open [the site](http://127.0.0.1:8080/), [the web player](http://127.0.0.1:8080/player.html) or [the developer guide](http://127.0.0.1:8080/developers.html). The deployable files are in .build/site and .build/ia-site.zip. Keep the directory structure intact. Use HTTPS on a dedicated origin with no accounts, cookies or privileged same-origin endpoints. Serve .wasm as application/wasm, .js as JavaScript and .ia as application/octet-stream. Disable HTML injection, edge script rewriting and analytics. Changing the bootstrap bytes invalidates its CSP hash. Do not expose the repository root, author keys, build logs or local candidate downloads.

The reader runs in a short-lived worker. Selection and verification stay local. The host checks a complete snapshot before offering playback. Only the scripts-only sandbox frame receives the verified payload after a user click. The preview adapter resolves a subset of offline web features. Keep the [compatibility guide](../docs/browser.md) accurate. The native runtime is separate. This website is for reviewed projects and must not be presented as a secure way to execute hostile content.

For the optional browser smoke test, install Chrome and run the following from the repository root after make test-site. The disposable server listens on loopback. The test checks three viewport widths, unsigned and signed file review, a nested module, temporary storage, malformed input, a gallery launch and local playback.

```sh
npm install --prefix .build/web-test --ignore-scripts --no-save playwright-core@1.53.0
NODE_PATH="$PWD/.build/web-test/node_modules" node tools/test_browser.cjs
```

Edit docs, spec and MCP reference Markdown in the repository. The chapter list and public file allowlist live in tools/site.py. Use make test-site before shipping. Keep the Mac download link disabled until the final notarized artifact and its checksum have been tested.

## Search and link previews

The build generates canonical URLs, Open Graph and X cards, JSON-LD, a browser manifest, robots.txt and sitemap.xml for https://iafiles.com. Each public example has its own HTML review page. The internal frame documents and external video wrapper are marked noindex. The build uses the public example manifests and never reads visitor files.

The 1200 × 630 PNG cards in `site/social` are checked in. To refresh them after changing a gallery cover, run `node tools/social-cards.cjs` with playwright-core and Chrome available, then run `make test-site`. When adding an example, update the gallery lists in the site builder, player, homepage and card renderer. Redirect the corresponding legacy `/player.html?example=<name>` URL to `/<name>.html` on the host. Serve `site.webmanifest` as `application/manifest+json`.

## Release documentation

The [changelog](../CHANGELOG.md) renders at [Developer guide → Changelog](https://iafiles.com/developers.html#changelog). Every release requires a dated entry, updated installer and checksum links, and a passing `python3 tools/check_changelog.py`. The site build and both CI platforms enforce the version check.

The site build also writes `.build/IA-Creator.html` outside the public directory. Open it directly to generate prompts or verify and package one self-contained HTML page offline.

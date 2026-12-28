# Local release rehearsal

These are development builds. No service is installed, no public feed is configured, and no credentials are included. Run commands from the repository root. Packaging uses Python 3.12+ on macOS, with Node 22.12+ for the test updater.

1. Build with `make chromium-setup chromium-app finder-app`. Run `make test test-access test-import test-mcp`. Build the [Windows staging folder](../windows/README.md) separately.
2. Run `python3 release/package.py macos`, `python3 release/package.py author` or `python3 release/package.py windows`. Outputs are in .build/releases. Verify each checksum from that directory with `shasum -a 256 -c FILE.zip.sha256`. The app and lab are ad hoc signed locally. The Windows ZIP is unsigned.
3. Run `python3 release/notary.py ".build/finder/IA Player.app"` for local preflight. It verifies the bundle and reports missing Developer ID signing. It performs no submission by default.
4. Run `node release/test.mjs .build/releases/IA-Player-macOS-*-local.zip` for the end-to-end update rehearsal. It creates a temporary Ed25519 key, signs local release metadata and tests corrupt files, installation, failed extraction, rollback and replay rejection.

## Local signed updates

Use a new private directory for keys. Pin the public key separately from the feed. A trusted release key authorizes executable code. Use only archives built from reviewed sources. Test keys must never be reused for a public release.

```sh
node release/feed.mjs keygen .build/test-keys
node release/feed.mjs feed .build/local-feed .build/releases/IA-Player-macOS-*-local.zip 1 .build/test-keys/test.ia-key
node release/feed.mjs check .build/local-feed .build/test-install .build/test-keys/public.pem
node release/feed.mjs watch .build/local-feed .build/test-install .build/test-keys/public.pem
```

The foreground watcher checks once per minute until Ctrl-C. It accepts a signed product, OS, CPU architecture, increasing build number, exact archive size and SHA-256 digest. It extracts into a private version directory and verifies the macOS bundle before atomically updating active.json. It leaves the running app and the normal Applications installation alone. Use `node release/feed.mjs current .build/test-install` to locate the active build. To rehearse an upgrade, create a second feed entry with a higher sequence. Stop the watcher before running `node release/feed.mjs rollback .build/test-install`. The highest accepted sequence is retained. The watcher requires a fresh sequence after rollback.

## Deferred production steps

Review third-party notices, application identifiers, entitlements, hardened runtime and provisioning for the outer app, XPC services, Chromium helpers and Finder extension. Sign nested code inside out using a valid Developer ID Application identity and trusted timestamps. Test the final entitlements on a clean Mac. With separate submission authorization, the explicit `--submit --profile KEYCHAIN_PROFILE` options on release/notary.py submit a signed build, wait, staple, validate and run Gatekeeper assessment. Repackage the stapled bundle. Review [Apple’s notarization guide](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution). An Authenticode identity, Windows desktop tests, a trusted update channel and production key management remain release requirements. No production service or remote update endpoint ships in this rehearsal.

## Milestone 18 · beta qualification

IA 0.3 is frozen for this beta. Compatibility fixes must preserve the existing 0.1 and 0.2 contracts. New required fields or changed container limits require another specification version. IA 0.4 introduces the web profile. Player 0.4.0 build 9 and the Finder extension use matching versions. The initial local target is Apple Silicon. Windows x64 is an unsigned per-user beta. See [Windows installation](../windows/README.md).

Run on the intended Mac from the project root. Use the site toolchain in [the website build guide](../site/README.md).

```sh
cargo fmt --check
cargo clippy --locked --all-targets --all-features -- -D warnings
cargo test --locked
make test test-access test-mcp test-site
make test-chromium test-import
IA_SOAK_SECONDS=120 make test-storage
make test-thumbnails
```

Use make mcp-setup and make chromium-setup first on a new checkout. The importer produces .build/pilot-report.json. Its thresholds cover import latency and the test controller’s memory, not total playback memory. The optional soak checks animation progress and samples the renderer working set every ten seconds while changing window sizes. It extends only the test watchdog. The application’s session budget stays unchanged.

## Milestone 19 · local macOS candidate

```sh
make candidate
IA_TEST_APP=".build/finder/IA Player.app" python3 tools/test_launch.py
python3 release/notary.py ".build/finder/IA Player.app"
python3 release/package.py macos
node release/test.mjs .build/releases/IA-Player-macOS-*-local.zip
(cd .build/releases && shasum -a 256 -c *.sha256)
```

The candidate target builds optimized Rust helpers and a Finder app. It checks matching versions, signatures, expected local sandbox entitlements and notices. It creates a read-only compressed DMG, verifies the image, mounts it privately and verifies two copies in a temporary directory. The Applications link is for drag installation. The script never writes to Applications. Metadata explicitly marks the result as local and ineligible for publication. The staged launch test creates fresh foreground instances and closes only its own instances.

### Mandatory version checks

Every release and prerelease requires a dated [changelog entry](../CHANGELOG.md) with concrete changes, in descending date order. Set [VERSION](VERSION) before building. Run `python3 tools/check_changelog.py` from the repository root with all tags fetched. CI runs this check on both platforms and rejects a version tag that differs from VERSION. Update installer metadata, the README, the Windows guide and website links in the same commit.

### Windows beta

Use the Windows workflow artifact from a passing job on the release commit. It contains the per-user Setup EXE. The job checks startup and sandboxed playback, installation, Open With, Start menu registration and removal. Publish the EXE with a SHA-256 sidecar and disclose that the binary is unsigned. Preserve the earlier release and check both downloads after publishing.

### Manual Mac beta

Run `make beta-dmg` on Apple Silicon with the build prerequisites above. This targets macOS 15+, packages the ad hoc signed Finder build with [installation instructions](mac-beta.txt), and repeats the mount and copy checks. The DMG and its SHA-256 file in `.build/releases` are for a manually reviewed GitHub prerelease only. Keep automatic publication and updates disabled. Disclose the missing Developer ID signature and notarization beside the download. Verify the public download against the local digest. Never publish the local rehearsal image.

### Production distribution gates

- Confirm ownership of the chosen domain, publisher account and release identifiers. Coordinate changes to the Player, XPC service names, app groups, UTType, extension, install checks, updater, tests and signing checks. Plan migration of saved state before changing the app identity.
- Obtain the Developer ID Application certificate and correct profiles. Review entitlements and third-party notices, sign nested executables and bundles inside out, verify hardened runtime and trusted timestamps, then request approval for notarization. Never distribute the local image or reuse the test feed keys.
- After approval, follow the Apple submission and stapling procedure above. Produce a separately signed distribution image from the stapled app. Assess the exact downloaded, quarantined build with Gatekeeper. Preserve final checksums and verify them from an independent download.
- On a separate clean Mac, test first run without developer tools, Finder association, Quick Look, drag and drop, keyboard-only review and cancellation, VoiceOver, reduced motion, permission denial, private playback, update with saved data, rollback and removal. Check all supported OS versions and both standard and Retina displays. Record limitations of the embedded accessibility surface.
- Before a public beta, arrange an independent security review, private reporting route, support owner and browser engine patch policy. Publish a verified download and release notes only after these checks. Keep remote updates disabled until a separately reviewed channel exists.

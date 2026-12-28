# Interactive Artifact format 0.4

This public specification defines the IA 0.4 web profile alongside the existing 0.1, 0.2 and 0.3 contracts. A conforming reader verifies archives without executing content. A player also enforces runtime and policy requirements. A writer must emit a package that passes the same checks.

The version in `format` selects the file contract. The artifact’s own `version` is independent. Readers must reject unsupported formats. New required features, changes to accepted paths and changes to the limits below require a new format version. Editorial clarifications and additional test vectors may be published under the existing version.

## Container

An .ia file is a single-disk ZIP with exactly one root manifest.json. No leading wrapper, appended archive, encryption, ZIP64, archive comment, symlink, special file, directory record or nested archive is supported. Store or Deflate regular files only. Authors use explicit local sizes and CRC values, no data descriptors or extra fields. Readers must reconcile local headers with the central directory, reject overlapping records and out-of-bounds offsets, and verify CRC, expanded counts and payload hashes while streaming. Never expand a package straight into a shared directory.

| Limit | Maximum |
|---|---:|
| Complete archive | 16 MiB |
| Entries including manifest | 128 |
| Raw manifest | 64 KiB |
| Uncompressed payload per entry | 8 MiB |
| Total expanded including manifest | 32 MiB |
| Expanded bytes per compressed byte per member | 100, denominator at least 1 |
| Path | 160 ASCII bytes and 8 components |

Reject an unsafe name before normalization. No file path may be a directory prefix of another path, including manifest.json. Through 0.3, each slash-separated segment begins with lowercase ASCII a–z or 0–9 and continues with those characters, dot, underscore or hyphen. No trailing dot, Windows device basename, duplicate name, empty segment, backslash, percent encoding, query or fragment. Never use a package name as a native path. Readers should address verified resources in a virtual map. Reject ambiguous paths rather than rewriting them.

## Manifest

See [manifest.schema.json](manifest.schema.json). Decode strict UTF-8 JSON with no BOM, no duplicate keys at any depth, no nonfinite literals and a bounded parser depth of 16. Unknown fields, profiles and permission requests fail closed. Use schema validation plus the following semantic rules.

| Field | Meaning |
|---|---|
| format, profile | Format `0.4` with `web`. Formats `0.2` and `0.3` with `offline-web`. Format `0.1` with `offline-web` or [`isolated-html-v1`](isolated-html-v1.md) |
| title, description | Plain text. Use safe native display, strip control and direction overrides in UI |
| version | Three decimal components without leading zeroes, no suffixes. Informational, does not authorize an update |
| entry | Listed HTML path for web or offline-web or index.html for isolated-html-v1 |
| permissions | Storage is false. Network is false through 0.3 or an origin declaration object in 0.4. No additional keys. |
| files | Map from each payload path to lowercase SHA-256 hex of its raw expanded bytes |

Declarations express potential requests. The user can authorize host-managed browser storage separately at review. A host may offer [user-mediated one-time operations](../docs/permissions.md) without granting the document direct network or persistent browser storage access. No manifest field can preapprove a request.

The manifest never lists itself. The set of other ZIP entries must equal the keys of files. For isolated-html-v1 require exactly index.html and main.js under the [isolated runtime contract](isolated-html-v1.md). For offline-web all versions admit .html, .css, .js, .json, .png, .jpg, .webp and .woff2. Versions 0.2 and 0.3 also admit the media extensions below. Serve fixed MIME types with sniffing disabled. Check image headers, sizes and decode budgets before display. Only listed HTML files may serve as top-level navigation destinations. Links resolve relative to the current document. Local classic scripts, ES modules, dynamic imports, fonts and other resources resolve inside the same verified origin. Page history and session storage survive internal navigation. Private playback gets a fresh origin. Remembered playback uses the isolated storage identity below. Conformance relies on runtime enforcement, not a string search of source.

## Web profile in IA 0.4

The entry is a listed .html or .htm page. Segments begin with an ASCII letter, digit, hyphen, underscore or @. Subsequent characters may also be dots, spaces or plus signs. No trailing space or dot is permitted. Preserve case and reject case-insensitive collisions. The container limits above still apply.

The web profile adds htm, mjs, webmanifest, jpeg, gif, avif, ico, svg, woff, ttf, otf, wasm, txt, csv, vtt, xml, glb, gltf and bin to the 0.3 payload extensions, compared without ASCII case. A viewer maps the public URL /manifest.json to the optional payload ia-root.webmanifest. Never expose the archive manifest as the site's own manifest. A query or fragment does not change the local resource identity. An index.html or index.htm file may supply a directory index.

The permissions object has this shape.

```json
{"storage":false,"network":{"origins":["https://api.example.org","wss://updates.example.org:8443"]}}
```

The web profile requires nonblank plain text titles and descriptions without control characters, angle brackets or direction overrides. The ordered list holds zero to 64 distinct canonical origins. Use https or wss, lowercase ASCII DNS labels, at least two labels, and an optional port from 1 to 65535. Omit the default port 443 and leading zeroes. The host is at most 253 bytes. Each label contains 1 to 63 letters, digits or hyphens and cannot begin or end with a hyphen. The final label begins with a letter. Local, localhost, internal, lan, home and arpa suffixes are excluded. Credentials, literal IP addresses, paths, queries, fragments and wildcards are excluded.

The list is advisory. Readers never infer approval from a file, even when signed. Players can decline network support entirely. Connected playback needs user approval before sending a request to a new origin, including redirect targets and destinations missing from the list. An approved site may receive artifact data. See [website compatibility](../docs/web.md).

## Local media

| Extension | Response Content-Type |
|---|---|
| .wav | audio/wav |
| .mp3 | audio/mpeg |
| .ogg | audio/ogg |
| .m4a | audio/mp4 |
| .webm | video/webm |
| .mp4 | video/mp4 |

Media bytes are verified before use. A player resolves media from the same package as the page. These paths cannot serve as documents or scripts. Missing local media cannot fall back to the network or filesystem. A player should support PCM WAV and VP9 WebM. Container acceptance does not guarantee codec support. Unsupported or corrupt streams must fail locally.

A full media GET returns status 200. Players must support single byte ranges over the expanded resource, including open-ended ranges and suffixes. A valid range returns 206 and Content-Range with inclusive offsets. Clip the last offset to the member length minus one. Unsatisfiable, malformed and multipart ranges return 416 with `Content-Range: bytes */N`, where N is the member length. Include Accept-Ranges set to bytes and the response body's Content-Length.

## Compatibility fixtures

| Package | Expected result |
|---|---|
| [Counter](../fixtures/counter.ia) | IA 0.1, Store, three payloads |
| [Tide](../examples/tide.ia) | IA 0.2, Deflate, five payloads, local audio and video |
| Tide relabeled 0.1 | Reject unsupported media |
| Any member expanding beyond 100 times its compressed length | Reject with LIMIT |

Run `make test` for the verifier corpus, writer round trips, schema checks and transport boundaries. Run `make test-chromium` on macOS to verify playback and seeking.

## Identity and change

A package ID is SHA-256 over the entire final archive, including the manifest. Hashes detect inconsistency against a known value. A malicious packager can recompute them. No author authentication is implied. Repacking identical files can change the ID. Retain the original bytes for exact sharing. The suggested deterministic writer sorts paths, fixes ZIP timestamps to 1980-01-01, uses regular 0644 file metadata and either Store or Deflate encoding, and writes sorted UTF-8 JSON. This is a writer convention, not a signature format.

Never identify an installation by title or version. Unsigned files are distinct by default. A future provenance envelope can sign a package ID externally without circular hashing. No public MIME registration or ownership of the extension is asserted.

## Failure behavior

Check outer bounds, ZIP structure, paths, expansion limits, manifest, inventory, integrity and profile support in that order. Return the first safe error with a bounded path label. Never echo executable markup. Discard partial state. Suggested stable codes include BAD_CONTAINER, LIMIT, BAD_PATH, BAD_MANIFEST, UNSUPPORTED_PROFILE, INVENTORY, DIGEST and POLICY_DENIED.

An unknown newer profile may be inspected as inert metadata only after structural checks. Never silently rerun it under weaker policy. Keep compatibility fixtures for every released profile. A future feature requiring new privileges must get a separate reviewed profile.

### Reader diagnostics

| Code | Meaning |
| --- | --- |
| BAD_CONTAINER | Invalid ZIP layout, inconsistent records, unsupported feature or malformed compressed stream |
| BAD_PATH | Unsafe or duplicate archive name |
| LIMIT | Archive, count, expansion, declared output or ratio budget exceeded |
| BAD_SCENE | Invalid isolated HTML markup or script envelope |
| BAD_MANIFEST | Malformed JSON, duplicate keys, invalid field, permission or value |
| INVENTORY | Missing root manifest, mismatched members or missing entry |
| DIGEST | CRC or payload SHA-256 mismatch |
| UNSUPPORTED_PROFILE | Unsupported format, profile or feature combination |

The CLI checks profile support after integrity and rejects unknown profiles for both commands. The closed manifest types admit only the root object and nested permissions and files objects. Extra nesting fails at the first unexpected type. The implementation rejects ZIP member comments, extraction versions above 2.0 and payloads beginning with a ZIP local header, end record or split marker. These signature checks do not classify arbitrary embedded content.

File I/O errors use IO. The parent reports READER_TIMEOUT for a helper that exceeds 10 seconds or READER_FAILED for abnormal termination.

## Static preview convention

A listed root payload named `ia-preview.png` may provide a static 640 × 400 8-bit RGB or RGBA PNG of at most 1 MiB. It participates in inventory validation like any image. Ignore unsupported, animated or undecodable covers and use metadata. Never run package code during review or thumbnail generation.

## Signed offline web documents

Format 0.4 permits an optional publisher string with the encoding below. Format 0.3 requires the offline-web profile and a publisher string consisting of a lowercase hex Ed25519 public key (64 characters), a period and a lowercase hex signature (128 characters). Formats 0.1 and 0.2 forbid this field. Publisher identity is SHA-256 of the raw 32-byte public key. Readers must verify strictly before exposing a signed document. Both permission fields remain required and false through 0.3.

Sign the ASCII bytes of `IA publisher v1` followed by a single zero byte. Append format, profile, title, description, version and entry in that order. For 0.4 only, append the number of declared origins as a decimal string without leading zeroes, then each origin in manifest order. Then append each path and its lowercase hexadecimal SHA-256 value in ascending ASCII path order. Encode every appended field as its unsigned 32-bit big-endian byte length followed by the UTF-8 bytes of the decoded JSON string without Unicode normalization. Apply Ed25519 to this full message. Recompression and JSON whitespace can change the archive ID while preserving the signature. Verify a known publisher pin separately when identity matters.

## Optional host-managed persistence

A host offering remembered browser storage must isolate it from other artifacts. The default identity is the archive SHA-256. For signed formats 0.3 and 0.4, after signature verification, a listed `ia-project.json` of at most 1024 bytes can opt into storage continuity. Its UTF-8 JSON object has exactly one field, `id`, a string matching `^[a-z0-9._-]{1,64}$`. Ignore malformed identity data and fall back to the archive identity.

For a valid signed project the storage identity is the lowercase hexadecimal SHA-256 of the UTF-8 string `IA storage v1`, one zero byte, the 64 lowercase ASCII hexadecimal characters of the publisher key fingerprint, one zero byte and the project ID. For 0.4 replace `IA storage v1` with `IA storage web v1` to separate the two profiles. The identity scopes local storage only. It confers no native permissions. See [Player controls](../docs/state.md).

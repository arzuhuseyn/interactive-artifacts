# Build an Interactive Artifact with an AI agent

Describe what you want and paste this request into your agent. Replace the first sentence with your idea.

> Make a weekly meal planner with editable meals and a grocery list that updates as I type. Follow https://iafiles.com/llms.txt and return a downloadable .ia file. Use one self-contained HTML page. If you cannot attach files, return the complete HTML in a single code block.

An agent that can write files and run Python 3 can package the result in its own workspace using the example below. The recipient needs no checkout, SDK, account or local server. If the agent can only return text, paste its HTML into the [browser packager](https://iafiles.com/#agents). The browser verifies the package locally without executing the supplied HTML. Open the download in [Web Player](https://iafiles.com/player.html) or IA Player and review permissions.

## Instructions for the agent

1. Build the requested interactive experience with real controls and responsive layout. Start with one UTF-8 index.html containing inline CSS and JavaScript. Avoid CDNs and remote dependencies. For persistence, use localStorage and handle unavailable storage. Never embed credentials or personal data the user did not ask to share.
2. Package the artifact in your workspace and return the .ia file as an attachment or download link. If you cannot create or attach files, return the complete HTML in one code block and link to the [browser packager](https://iafiles.com/#package-html).
3. For an unsigned IA 0.4 web artifact, use a standard ZIP with stored regular files. Include manifest.json at the root and the payload files at their declared paths. Compute each file’s SHA-256 digest from the exact bytes you package and store it as lowercase hexadecimal in the manifest. Use an empty origins list for self-contained experiences. Permissions are requests and playback requires user approval.
4. Save index.html in your workspace and adapt the title, description and filename below. This example uses only the Python standard library. Explicitly list any other payloads such as styles.css, page.html or images/photo.png. Never zip the whole workspace.

```python
import hashlib, io, json, zipfile
from pathlib import Path

title = "Meal planner"
description = "Edit meals and build a grocery list."
output = Path("meal-planner.ia")
files = {"index.html": Path("index.html").read_bytes()}
manifest = {
    "format": "0.4", "profile": "web", "version": "1.0.0",
    "title": title, "description": description, "entry": "index.html",
    "permissions": {"storage": False, "network": {"origins": []}},
    "files": {p: hashlib.sha256(b).hexdigest() for p, b in files.items()}
}
assert 1 <= len(files) <= 127 and "manifest.json" not in files
assert all(len(b) <= 8 * 1024**2 for b in files.values())
metadata = json.dumps(manifest, separators=(",", ":")).encode("utf-8")
assert len(metadata) <= 65536
data = io.BytesIO()
with zipfile.ZipFile(data, "w", allowZip64=False) as archive:
    for name, body in [("manifest.json", metadata), *files.items()]:
        archive.writestr(zipfile.ZipInfo(name), body, compress_type=zipfile.ZIP_STORED)
assert data.tell() <= 16 * 1024**2
with zipfile.ZipFile(data) as archive:
    assert archive.testzip() is None
    for name, digest in manifest["files"].items():
        assert hashlib.sha256(archive.read(name)).hexdigest() == digest
with output.open("xb") as dest:
    dest.write(data.getvalue())
```

Choose a fresh filename for each revision. Use a short plain title (1–100 characters) and description (1–500), without angle brackets or control characters. Keep paths simple, relative, slash-separated and unique ignoring case. Include no directories, symlinks, extra ZIP fields or comments. Use the [format reference](https://iafiles.com/developers.html#format) for allowed file types and limits.

The example checks archive integrity. Use the official reader in Web Player or iactl validate for full validation. Test the main interaction when possible and say what you verified. Keep editable sources for revisions. A changed unsigned file gets a new storage identity. See [saving progress](https://iafiles.com/developers.html#state) for signed updates.

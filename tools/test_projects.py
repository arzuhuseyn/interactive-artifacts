"""Round trips, allowlists and exclusive output for editable projects."""
import base64
import json
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import zipfile

from check import R, check

IACTL = R / "target/debug/iactl"


def cli(*args, fail=False):
    result = run([IACTL, *args], cwd=root, capture_output=True, text=True, timeout=15)
    assert result.returncode == int(fail), result
    assert not list(root.glob(".ia-unpack-*"))
    return result.stderr


def contents(path):
    with zipfile.ZipFile(path) as z:
        manifest = json.loads(z.read("manifest.json"))
        return manifest, {n: z.read(n) for n in manifest["files"]}


with TemporaryDirectory() as tmp:
    root = Path(tmp)
    for name in ("fixtures/gravity.ia", "fixtures/capacity.ia", "fixtures/counter.ia"):
        source = R / name
        dest = root / source.stem
        cli("unpack", source, dest)
        cli("pack", dest)
        rebuilt = dest.with_suffix(".ia")
        check(rebuilt)
        assert contents(source) == contents(rebuilt)
        if source.stem == "counter":
            assert source.read_bytes() == rebuilt.read_bytes()
    # Existing unconfigured projects keep their old three-file behavior.
    legacy = root / "legacy"
    legacy.mkdir()
    for name in ("index.html", "main.js", "style.css"):
        (legacy/name).write_bytes((R/"fixtures/counter"/name).read_bytes())
    cli("pack", legacy)
    cli("validate", "legacy.ia")

    cli("init", "lesson")
    project = root / "lesson"
    config = project / ".ia.json"
    assert json.loads(config.read_text())["title"] == "lesson"
    payload = {"pages/start.html": b'<script src="../scripts/app.js"></script>',
               "scripts/app.js": b"throw Error()", "data/units.json": b'{"unit":"m"}',
               "assets/theme/base.css": b"body {margin:0}", "assets/images/dot.png":
               base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")}
    for name, data in payload.items():
        path = project / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
    settings = dict(title="Gravity × 2", description="A nested lesson", version="2.3.4",
                    entry="pages/start.html", files=list(payload))
    config.write_text(json.dumps(settings))
    cli("pack", "lesson")
    archive = root / "lesson.ia"
    check(archive)
    m, data = contents(archive)
    assert data == payload
    assert all(m[key] == value for key, value in settings.items() if key != "files")
    cli("unpack", "lesson.ia", "copy")
    assert (root/"copy").stat().st_mode & 0o077 == 0
    cli("pack", "copy")
    assert archive.read_bytes() == (root/"copy.ia").read_bytes()
    cli("unpack", "lesson.ia", "copy", fail=True)
    (root/"empty").mkdir()
    cli("unpack", "lesson.ia", "empty", fail=True)
    assert not any((root/"empty").iterdir())
    (root/"link").symlink_to(root/"empty")
    cli("unpack", "lesson.ia", "link", fail=True)
    assert (root/"link").is_symlink() and not any((root/"empty").iterdir())
    with zipfile.ZipFile(root/"compressed.ia", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("manifest.json", json.dumps(m))
        for name, data in payload.items():
            z.writestr(name, data)
    cli("unpack", "compressed.ia")
    assert (root/"compressed/.ia.json").is_file()
    cli("unpack", "compressed.ia", "from-deflate")
    cli("pack", "from-deflate")
    assert contents(root/"from-deflate.ia") == contents(archive)
    # Editing one restored file changes its hash without changing the others.
    (root/"copy/scripts/app.js").write_text("// updated")
    (root/"copy.ia").unlink()
    cli("pack", "copy")
    updated, _ = contents(root/"copy.ia")
    assert [n for n in m["files"] if updated["files"][n] != m["files"][n]] == ["scripts/app.js"]
    bad = root / "bad.ia"
    bad.write_bytes(archive.read_bytes().replace(b"throw Error()", b"throw error()"))
    assert "DIGEST" in cli("unpack", bad, fail=True)
    assert not (root/"bad").exists()
    with zipfile.ZipFile(bad, "w") as z:
        z.writestr("../escaped.js", b"x")
    assert "BAD_PATH" in cli("unpack", bad, fail=True)
    assert not (root/"escaped.js").exists() and not (root/"bad").exists()
    with zipfile.ZipFile(bad, "w") as z:
        z.writestr("manifest.json", json.dumps(m | {"files": m["files"] | {"scripts/app.js/a.js": "0"*64}}))
    assert "BAD_MANIFEST" in cli("unpack", bad, fail=True)
    assert not (root/"bad").exists()
    archive.unlink()
    for patch in (dict(version="01.0.0"), dict(title=""), dict(entry="other.html"),
                  dict(network=True), dict(files=list(payload)*2),
                  *(dict(files=[*payload, p]) for p in ("../x.js", "assets/images/dot.png/x.js",
                    "assets/raw.bin", "manifest.json", ".ia.json", "missing.js"))):
        config.write_text(json.dumps(settings | patch))
        cli("pack", project, fail=True)
        assert not archive.exists()
    (project/"alias").symlink_to(project/"scripts")
    config.write_text(json.dumps(settings | dict(files=[*payload, "alias/app.js"])))
    cli("pack", project, fail=True)
    config.unlink()
    config.symlink_to(root/"copy/.ia.json")
    cli("pack", project, fail=True)
    assert not archive.exists()
    print("Editable projects passed Store and Deflate round trips, allowlist and extraction checks")

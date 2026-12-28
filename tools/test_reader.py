"""Independent ZIP corpus for the two read-only CLI commands."""
import hashlib
import io
import json
from pathlib import Path
import random
import struct
import subprocess
import tempfile
import warnings
import zipfile

ROOT = Path(__file__).resolve().parents[1]
IACTL = ROOT / "target/debug/iactl"
PAYLOAD = {"index.html": b"<h1>Test</h1>", "assets/app.js": b"throw Error()"}
count = 0


def digest(data):
    return hashlib.sha256(data).hexdigest()


def package(payload=PAYLOAD, *, fields=None, raw=None, compression=0, extras=()):
    manifest = dict(format="0.1", profile="offline-web", title="Example",
                    description="Test", version="1.0.0", entry="index.html",
                    permissions=dict(network=False, storage=False),
                    files={name: digest(data) for name, data in payload.items()})
    manifest.update(fields or {})
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression) as z, warnings.catch_warnings():
        warnings.filterwarnings("ignore", message="Duplicate name")
        z.writestr("manifest.json", json.dumps(manifest) if raw is None else raw)
        for name, data in [*payload.items(), *extras]:
            z.writestr(name, data)
    return buf.getvalue()


def exercise(data, code=None):
    global count
    path.write_bytes(data)
    for cmd in ("validate", "inspect"):
        p = subprocess.run([IACTL, cmd, path], cwd=path.parent, timeout=15,
                           capture_output=True, text=True)
        if code:
            assert (p.returncode, p.stdout, p.stderr) == (1, "", f"iactl: {code}\n"), (count, code, p)
        else:
            assert p.returncode == 0 and not p.stderr, p
            if cmd == "inspect":
                assert digest(data) in p.stdout
                with zipfile.ZipFile(path) as z:
                    manifest = json.loads(z.read("manifest.json"))
                    for name, value in manifest["files"].items():
                        assert f"{value}  {name}" in p.stdout
            else:
                assert p.stdout.startswith("Valid IA 0.1")
        assert list(path.parent.iterdir()) == [path]
    count += 1
    return p.stdout


def patch(data, offset, fmt, value):
    out = bytearray(data)
    struct.pack_into("<" + fmt, out, offset, value)
    return bytes(out)


with tempfile.TemporaryDirectory() as temp:
    path = Path(temp) / "sample.ia"
    for name in ("fixtures/gravity.ia", "fixtures/capacity.ia", "fixtures/counter.ia"):
        exercise((ROOT / name).read_bytes())
    base = package()
    exercise(base)
    exercise(package({**PAYLOAD, "empty.css": b"", "a.js": random.Random(7).randbytes(70000)}, compression=8))
    shown = exercise(package(fields={"title": "<tag>\n\x1b[31m\u202e"}))
    assert all(c not in shown for c in ("<", ">", "\x1b", "\u202e"))
    central = base.index(b"PK\x01\x02")
    for bad in (b"", base[:21], base[:-1], base + b"x", b"x" + base, base + base,
                patch(base, 6, "H", 8), patch(base, 30, "B", 88),
                patch(base, 14, "I", 0), patch(base, central + 42, "I", 1),
                patch(base, central + 38, "I", 0o120777 << 16),
                patch(base, central + 46 + len("manifest.json") + 42, "I", 0),
                patch(base, -6, "I", 0xffffffff), package({"index.html": base})):
        exercise(bad, "BAD_CONTAINER")
    for flags in (1, 8, 64):
        exercise(patch(patch(base, 6, "H", flags), central+8, "H", flags), "BAD_CONTAINER")
    for bad in ("../a.js", "/a.js", "N.js", "con.txt.js", "a//b.js", "a./b.js",
                "a%20.js", "x\\a.js", "a/"*8+"x.js", "x"*158+".js", "index.html", "manifest.json"):
        exercise(package(extras=[(bad, b"")]), "BAD_PATH")
    with zipfile.ZipFile(io.BytesIO(base)) as z:
        raw = z.read("manifest.json")
    for bad in (raw.replace(b'{', b'{"title":"duplicate",', 1),
                raw.replace(b'"network":', b'"network":false,"network":'),
                raw.replace(b'"files": {', b'"files": {"index.html":"x",'),
                b'['*2000+b']'*2000, b'\xef\xbb\xbf'+raw, b'\xff', raw+b"junk",
                raw.replace(b'"Example"', b'NaN')):
        exercise(package(raw=bad), "BAD_MANIFEST")
    for change in (dict(version="01.0.0"), dict(title=""), dict(extra=1),
                   dict(permissions=[False, False]), dict(permissions=dict(network=True, storage=False)),
                   dict(files={"index.html": "A"*64})):
        exercise(package(fields=change), "BAD_MANIFEST")
    for key in ("profile", "format"):
        exercise(package(fields={key: "future"}), "UNSUPPORTED_PROFILE")
    exercise(package(extras=[("extra.js", b"")]), "INVENTORY")
    exercise(package(fields={"entry": "other.html"}), "INVENTORY")
    exercise(package(fields={"files": {name: "0"*64 for name in PAYLOAD}}), "DIGEST")
    exercise(base.replace(b"Test</", b"test</"), "DIGEST")
    exercise(b"x" * (16*1024**2+1), "LIMIT")
    exercise(package(raw=b" " * 65537), "LIMIT")
    exercise(package({"index.html": b"a"*(8*1024**2+1)}), "LIMIT")
    exercise(package({"index.html": b"0"*100000}, compression=8), "LIMIT")
    exercise(package({f"a{i}.js": b"" for i in range(128)}), "LIMIT")
    # Each member stays under the ratio cap, only the aggregate exceeds 32 MiB.
    block = random.Random(42).randbytes(256*1024) + bytes(8*1024**2 - 256*1024)
    aggregate = package({f"a{i}.js": block for i in range(4)}, compression=8)
    with zipfile.ZipFile(io.BytesIO(aggregate)) as z:
        assert all(m.file_size <= 100*m.compress_size for m in z.infolist())
    exercise(aggregate, "LIMIT")
    exercise(package({"index.html": block}, compression=8))
    exercise(package(raw=raw.ljust(65536)))
    exercise(package({**PAYLOAD, **{f"a{i}.js": b"" for i in range(125)}}))
    exercise(package(raw=raw.replace(b'"Example"', b'['*17 + b'0' + b']'*17)), "BAD_MANIFEST")
    exercise(package(fields={"profile": "later", "files": {n: "0"*64 for n in PAYLOAD}}), "DIGEST")
    compressed = package(compression=8)
    cd = compressed.index(b"PK\x01\x02")
    for delta, code in ((-1, "LIMIT"), (1, "BAD_CONTAINER")):
        bad = patch(patch(compressed, 22, "I", len(raw)+delta), cd+24, "I", len(raw)+delta)
        exercise(bad, code)
    print(f"Reader passed {count} cases through both validate and inspect")

"""Profile acceptance through both validators and the stdin helper. No script execution."""
import hashlib
import json
from pathlib import Path
import subprocess as sp
from tempfile import TemporaryDirectory
import zipfile
from check import check, R

cli = R / "target/debug/iactl"
reader = R / "target/debug/ia-reader"
sample = R / "fixtures/score.ia"
check(sample)
with zipfile.ZipFile(sample) as archive:
    manifest = json.loads(archive.read("manifest.json"))
    html = archive.read("index.html")
    script = archive.read("main.js")

with TemporaryDirectory() as tmp:
    root = Path(tmp)
    for args in [("init", "--interactive", "new"), ("unpack", sample, "copy"), ("pack", "new"), ("pack", "copy")]:
        sp.run([cli,*args], cwd=root, check=True, capture_output=True)
    for name in ("new", "copy"):
        assert (root / f"{name}.ia").read_bytes() == sample.read_bytes()

    def exercise(markup=html, source=script, extra=None, permissions=None, valid=False):
        path = root / "case.ia"
        files = {"index.html":markup, "main.js":source, **(extra or {})}
        m = dict(manifest, files={n:hashlib.sha256(v).hexdigest() for n,v in files.items()})
        if permissions:
            m["permissions"] = dict(m["permissions"], **permissions)
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("manifest.json", json.dumps(m))
            for name,data in files.items():
                archive.writestr(name,data)
        try:
            check(path)
        except ValueError:
            assert not valid
        else:
            assert valid
        result = sp.run([reader], input=path.read_bytes(), capture_output=True, timeout=5)
        assert (result.returncode == 0) == valid and bool(result.stdout) == valid
        for cmd in ("inspect","validate","scene"):
            result = sp.run([cli,cmd,path], capture_output=True, timeout=5)
            assert (result.returncode == 0) == valid and bool(result.stdout) == valid

    exercise(valid=True)
    exercise(source=b"throw Error('must not run');",valid=True)
    exercise(source=b"x"*2049)
    exercise(source=b"\xff")
    exercise(source=b"text\0")
    exercise(extra={"style.css":b"body{}"})
    exercise(permissions={"network":True})
    exercise(permissions={"capabilities":["clock.localDate"]})
    for before,after in [(b"main.js", b"https://example.invalid/x"),(b"<main>",b"<main onload='x'>"),
                         (b"Race",b"<img>"),(b'"reset"',b'"one"'),
                         (b"<output>0",b"<output><iframe>"),(b"Reset",b"X"*33),
                         (b'"one"',b'"ONE"'),(b"Reset",b"+1 point")]:
        assert before in html
        exercise(html.replace(before,after))
    exercise(html+b"<script></script>\n")
    print("Isolated HTML profile passed starter, round trip, inventory, permission and markup checks")

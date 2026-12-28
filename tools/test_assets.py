"""Check the lab's framed binary transfer independently of Electron."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess

def read(data):
    return subprocess.run(["target/debug/iactl", "--lab-assets"], input=data, capture_output=True)

for name, meta in json.loads(Path("chromium/reviewed.json").read_text()).items():
    archive = Path(f"examples/{name}.ia").read_bytes()
    result = read(archive)
    assert result.returncode == 0
    data = result.stdout
    end = int.from_bytes(data[:4], "big") + 4
    header = json.loads(data[4:end])
    assert header["packageID"] == meta["digest"] == sha256(archive).hexdigest()
    data = data[end:]
    for path, length, digest in header["files"]:
        assert data[:length] == (Path("examples") / name / path).read_bytes()
        assert sha256(data[:length]).hexdigest() == digest
        data = data[length:]
    assert not data
    bad = bytearray(archive)
    bad[len(bad)//2] ^= 1
    rejected = read(bad)
    assert rejected.returncode and not rejected.stdout
for name in ("score",):
    rejected = read(Path(f"fixtures/{name}.ia").read_bytes())
    assert rejected.returncode and not rejected.stdout
for name in ("counter", "gravity", "capacity"):
    assert read(Path(f"fixtures/{name}.ia").read_bytes()).returncode == 0
print("PASS verified asset transfer, corruption and profile checks")

assert Path("site/print-run.ia").read_bytes() == Path("examples/print-run.ia").read_bytes()
# Valid script edits work but must not inherit the original calculator cover.
from tempfile import TemporaryDirectory
with TemporaryDirectory() as tmp:
    folder = Path(tmp) / "changed"
    subprocess.run(["target/debug/iactl","unpack","site/print-run.ia",folder],check=True)
    with (folder/"main.js").open("a") as out:
        out.write("\n// changed\n")
    subprocess.run(["target/debug/iactl","pack",folder],check=True)
    changed = folder.with_suffix(".ia")
    subprocess.run(["target/debug/iactl","validate",changed],check=True)
    assert read(changed.read_bytes()).returncode == 0
    model=json.loads(subprocess.check_output(["target/debug/ia-reader"],input=changed.read_bytes()))
    assert model["scene"]["display"]=="web"
    assert read(Path("site/print-run.ia").read_bytes()).returncode == 0
print("PASS custom scripts get generic previews")

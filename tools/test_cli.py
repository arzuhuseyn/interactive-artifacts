"""Check Rust output independently with Python's ZIP reader and the draft schema."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import zipfile

from check import R, check


def cli(*args, success=True, cwd=R):
    result = run([R / "target/debug/iactl", *args], cwd=cwd, capture_output=True, text=True)
    if (result.returncode == 0) != success:
        raise AssertionError((args, result.stdout, result.stderr))
    return result.stderr


with TemporaryDirectory() as temp:
    root = Path(temp)
    project = root / "counter"
    archive = root / "counter.ia"
    cli("init", project)
    cli("pack", ".", cwd=project)
    check(archive)
    original = archive.read_bytes()
    assert original == (R / "fixtures/counter.ia").read_bytes()
    with zipfile.ZipFile(archive) as package:
        assert package.namelist() == ["index.html", "main.js", "manifest.json", "style.css"]
        for item in package.infolist():
            assert item.date_time == (1980, 1, 1, 0, 0, 0)
            assert item.compress_type == zipfile.ZIP_STORED
            assert item.external_attr >> 16 == 0o100644
            if item.filename != "manifest.json":
                assert package.read(item) == (R / "fixtures/counter" / item.filename).read_bytes()
    archive.unlink()
    cli("pack", project)
    assert archive.read_bytes() == original
    script = project / "main.js"
    script.write_text("// edited")
    cli("init", project, success=False)
    assert script.read_text() == "// edited"
    cli("pack", project, success=False)
    assert archive.read_bytes() == original
    archive.unlink()
    cli("pack", project)
    check(archive)
    assert archive.read_bytes() != original
    archive.unlink()
    script.unlink()
    assert "main.js" in cli("pack", project, success=False)
    script.symlink_to(project / "index.html")
    assert "regular file" in cli("pack", project, success=False)
    script.unlink()
    with script.open("wb") as file:
        file.truncate(8 * 1024**2 + 1)
    assert "LIMIT" in cli("pack", project, success=False)
    for name in ("main.js", "style.css"):
        with (project / name).open("wb") as file:
            file.truncate(8 * 1024**2)
    (project / "index.html").write_bytes(b"")
    assert "LIMIT" in cli("pack", project, success=False)
    assert not archive.exists()
    print("Rust CLI passed independent package, reproducibility, overwrite and limit checks")

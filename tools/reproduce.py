"""Compare independent builds from source with the original reference bytes."""
from pathlib import Path
from tempfile import TemporaryDirectory

from build import build, R

with TemporaryDirectory() as directory:
    build(Path(directory))
    for name in ("gravity.ia", "capacity.ia"):
        first = (R / ".build" / name).read_bytes()
        if first != (Path(directory) / name).read_bytes():
            raise SystemExit(f"{name} rebuild differs")
        if first != (R / "fixtures" / name).read_bytes():
            raise SystemExit(f"{name} differs from the reference. Review source and writer changes.")
        print(f"{name} reproduced byte for byte")

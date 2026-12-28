"""Measure fresh Launch Services opens of the installed IA Player on macOS."""
import os
from pathlib import Path
import signal
from statistics import median
import subprocess as sp
from tempfile import NamedTemporaryFile
from time import monotonic, sleep

app = Path(os.environ.get("IA_TEST_APP", Path.home() / "Applications/IA Player.app")).resolve()
binary = app / "Contents/MacOS/IA Player"
review = "verified document review presented"
home = "home ready"


def measure(*paths):
    # A unique stderr file identifies this test's new instance even when the
    # user has another copy of the exact same executable open.
    with NamedTemporaryFile(dir=".build") as log:
        marks = {}
        start = monotonic()
        target = ["-a", app, *paths] if paths else [app]
        launch = sp.Popen(["open", "-n", "--stderr", log.name, *target])
        try:
            while monotonic() - start < 10:
                for line in log.readlines():
                    if line.startswith(b"IA Player: "):
                        key = line.decode().strip().removeprefix("IA Player: ")
                        marks.setdefault(key, round((monotonic() - start) * 1000))
                if (review if paths else home) in marks and monotonic() - start > 1.3:
                    break
                sleep(.002)
            print(paths or "Home", marks, flush=True)
            if launch.wait(timeout=3) or (review if paths else home) not in marks:
                raise RuntimeError("Missing launch marker")
            if paths and any(k.startswith("gallery ready") for k in marks):
                raise RuntimeError("Gallery loaded during direct file open")
            return marks
        finally:
            holders = sp.run(["lsof", "-t", "-a", "-d", "2", log.name], capture_output=True, text=True)
            for pid in holders.stdout.split():
                owner = sp.run(["ps", "-p", pid, "-o", "comm="], capture_output=True, text=True)
                if owner.stdout.strip() == str(binary):
                    try:
                        os.kill(int(pid), signal.SIGTERM)
                    except ProcessLookupError:
                        pass


if __name__ == "__main__":
    if not binary.is_file():
        raise SystemExit("Install the Finder build with make install first.")
    samples = [measure(f"examples/{name}.ia") for name in ("gust", "bloom", "orbit", "waves", "shore")]
    print("Median launch to review (ms)", median(row[review] for row in samples))
    print("Median document receipt to review (ms)", median(row[review] - row["document received"] for row in samples))
    measure()

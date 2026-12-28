import os
"""Measure the signed document controller. No live panel selections."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import platform
from statistics import median
import subprocess as sp
from tempfile import TemporaryDirectory

from signatures import verify

build = Path(".build").resolve()
app = build / "IAImportTest.app"
player = build / "IA Player.app"
reader = Path("Contents/Helpers/IAReader")
verify(app)
verify(player)
register = "/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister"
sp.run([register, "-f", app / "Contents/Helpers/IA Video.app"], check=True)
if (app / reader).read_bytes() != (player / reader).read_bytes():
    raise SystemExit("Reader binaries differ")
runtime = Path("Contents/Helpers/IARuntime")
if (app / runtime).read_bytes() != (player / runtime).read_bytes():
    raise SystemExit("Runtime binaries differ")
with TemporaryDirectory() as tmp:
    out, err = Path(tmp)/"out", Path(tmp)/"err"
    out.touch()
    err.touch()
    sp.run(["open", "-n", "-g", "-W", "--stdout", out, "--stderr", err, app, *(["--args","--test-public-image"] if os.getenv("IA_TEST_PUBLIC_IMAGE")=="1" else [])],
           timeout=125, check=True)
    lines = out.read_text().splitlines()
    for line in lines:
        if not line.startswith("METRICS "):
            print(line)
    if not lines or lines[-1] != "DONE":
        raise SystemExit("Import tests failed: "+err.read_text()[-800:])
    metrics, = [json.loads(line[8:]) for line in lines if line.startswith("METRICS ")]

samples = metrics["samples"]
warm = samples[1:]
if len(warm) != 60:
    raise SystemExit("Expected one cold and sixty warm imports")
p95 = {}
digests = {}
for name in ("bloom", "gust"):
    data = (app / "Contents/Resources" / (name + ".ia")).read_bytes()
    if data != Path(f"examples/{name}.ia").read_bytes():
        raise SystemExit("Fixture mismatch")
    digests[name] = sha256(data).hexdigest()
    times = sorted(s["ms"] for s in warm if s["fixture"] == name)
    if len(times) != 30:
        raise SystemExit("Expected thirty samples per fixture")
    p95[name] = times[28]
rss = [s["rss"] for s in warm]
growth = median(rss[-10:]) - median(rss[:10])
metrics.update(utc=datetime.now(timezone.utc).isoformat(), macos=platform.mac_ver()[0],
               arch=platform.machine(), fixture_sha256=digests, p95_ms=p95,
               rss_growth_bytes=growth, reader_sha256=sha256((app / reader).read_bytes()).hexdigest())
report = build / "pilot-report.json"
report.write_text(json.dumps(metrics, indent=2, sort_keys=True)+"\n")
print(f"Warm p95 (ms) {p95}, peak sampled RSS {max(rss)/2**20:.2f} MiB, "
      f"growth {growth/2**20:.2f} MiB, child maxrss {metrics['children_maxrss']} bytes")
if max(p95.values()) >= 1000 or max(max(rss), metrics["children_maxrss"]) > 256*2**20 or growth > 8*2**20:
    raise SystemExit("Inspect timing or memory regression in " + str(report))

"""Signed sandbox test. No external servers, user documents or archive input."""
from pathlib import Path
from signatures import verify
import socket
import subprocess as sp
import tempfile

build = Path(".build").resolve()
probe = build / "IAWorkerTest.app"


verify(probe)
player = build / "IA Player.app"
verify(player)
for obsolete in ("Helpers/IAWorker", "Resources/Examples", "Resources/Mosaic.json"):
    if (player / "Contents" / obsolete).exists():
        raise SystemExit("Demo content in player")
for component in ("MacOS/IA Player", "Helpers/IAReader", "Helpers/IARuntime"):
    binary = player / "Contents" / component
    if "WebKit.framework" in sp.check_output(["otool", "-L", binary], text=True):
        raise SystemExit("Unexpected WebKit link")
    if b"audit:busy" in binary.read_bytes() or b"ia-worker-canary.txt" in binary.read_bytes():
        raise SystemExit("Audit entry point in player")
with socket.socket() as tcp, socket.socket(type=socket.SOCK_DGRAM) as udp:
    tcp.bind(("127.0.0.1", 0))
    endpoint = tcp.getsockname()
    tcp.listen()
    udp.bind(endpoint)
    tcp.settimeout(.3)
    udp.settimeout(.3)
    with socket.create_connection(endpoint, timeout=1), tcp.accept()[0]:
        pass
    with socket.socket(type=socket.SOCK_DGRAM) as sender:
        sender.sendto(b"control", endpoint)
        if udp.recv(16) != b"control":
            raise SystemExit("UDP control missing")
    canary = build / "ia-worker-canary.txt"
    with canary.open("x") as f:
        f.write("private test data")
    try:
        with tempfile.TemporaryDirectory() as folder:
            out, err = Path(folder)/"out", Path(folder)/"err"
            out.touch()
            err.touch()
            sp.run(["open", "-n", "-g", "-W", "--stdout", out, "--stderr", err,
                    "--env", f"IA_TEST_PORT={endpoint[1]}", probe], timeout=40, check=True)
            print(out.read_text())
            if not out.read_text().endswith("DONE\n"):
                raise SystemExit("Worker suite failed. " + err.read_text()[-500:])
        if canary.read_text() != "private test data":
            raise SystemExit("File changed")
    finally:
        canary.unlink()
    for attempt in (tcp.accept, lambda: udp.recv(16)):
        try:
            attempt()
        except TimeoutError:
            continue
        raise SystemExit("Unexpected loopback activity")
print("Signed worker tests passed with positive TCP, UDP and file controls")

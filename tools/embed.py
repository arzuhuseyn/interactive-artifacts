"""Compile example sources. The disposable worker accepts only reviewed script bytes."""
import hashlib
from base64 import b64encode
from pathlib import Path

reviewed = {
    "gravity": "62e4b5baa0460699aa5056f8537cae50e26e013377f01cadbb32f225836a9def",
    "capacity": "6dea252f68a59f1b2d0d31779000793e68166351320b5668713dee1597d22796",
}
examples = Path(__file__).resolve().parents[1] / "fixtures"
print("import Foundation\nlet samples: [String: [String: Data]] = [")
for name in ("gravity", "capacity"):
    print(f'"{name}": [')
    for file in ("main.js",):
        data = (examples / name / file).read_bytes()
        if hashlib.sha256(data).hexdigest() != reviewed[name]:
            raise SystemExit(f"{name} changed. Review the script before updating the worker allowlist.")
        encoded = b64encode(data).decode("ascii")
        print(f'"{file}": Data(base64Encoded: "{encoded}")!,')
    print("],")
print("]")

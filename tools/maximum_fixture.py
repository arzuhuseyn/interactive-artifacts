"""Generate an exact-limit stored archive for the signed Player test only."""
import hashlib
import json
from pathlib import Path
import sys
import zipfile

limit = 16 * 1024**2
destination = Path(sys.argv[1])
files = {'index.html': b'<!doctype html><body>Maximum-size transfer</body>',
         'a.css': bytes(8 * 1024**2), 'b.css': b''}

def write():
    manifest = dict(format='0.1', profile='offline-web', title='Transfer limit',
                    description='Transport test', version='1.0.0', entry='index.html',
                    permissions=dict(network=False, storage=False),
                    files={name: hashlib.sha256(data).hexdigest() for name, data in files.items()})
    with zipfile.ZipFile(destination, 'w') as archive:
        for name, data in sorted(files.items()):
            archive.writestr(zipfile.ZipInfo(name), data)
        archive.writestr(zipfile.ZipInfo('manifest.json'), json.dumps(manifest))

write()
files['b.css'] = bytes(limit - destination.stat().st_size)
write()
assert destination.stat().st_size == limit

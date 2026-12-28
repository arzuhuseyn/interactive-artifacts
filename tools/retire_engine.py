"""Retire generated embedded helpers without accumulating full copies per build."""
import plistlib
from pathlib import Path
import sys
import tempfile

build = Path(__file__).resolve().parents[1] / '.build'
names = {
    'IA Playback.app': 'local.ia.player.engine',
    'local.ia.player.connected.xpc': 'local.ia.player.connected',
    'local.ia.player.launcher.xpc': 'local.ia.player.launcher',
}

def retire(path):
    if not path.exists():
        return
    if build.is_symlink() or path.is_symlink() or not path.resolve().is_relative_to(build.resolve()):
        raise SystemExit('Expected a generated helper under .build')
    index = path / 'Contents/Info.plist'
    if path.name not in names or plistlib.loads(index.read_bytes()).get('CFBundleIdentifier') != names[path.name]:
        raise SystemExit('Unexpected helper identity')
    with tempfile.TemporaryDirectory(dir=build, prefix='retired-') as stage:
        path.rename(Path(stage) / 'helper.bundle')

if __name__ == '__main__':
    retire(Path(sys.argv[1]))

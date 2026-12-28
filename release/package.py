"""Generate local, unpublished developer packages. Never submit to Apple."""
import argparse
import hashlib
from pathlib import Path
import platform
import shutil
import subprocess as sp
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
build = root / '.build'
out = build / 'releases'
out.mkdir(exist_ok=True)

def distribute(target, optimized=False):
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        stage = Path(tmp)
        if target == 'macos':
            name = 'IA-Player-macOS-' + platform.machine()
            source = build/'finder/IA Player.app'
            sp.run(['codesign','--verify','--deep','--strict',source],check=True)
            sp.run(['ditto',source,stage/source.name],check=True)
        elif target == 'windows':
            name = 'IA-Player-Windows-x64'
            source = build/'windows/IA Player'
            for exe in ['IA Player.exe','resources/helpers/iactl.exe','resources/helpers/ia-reader.exe']:
                with (source/exe).open('rb') as binary:
                    if binary.read(2)!=b'MZ':
                        raise ValueError(exe)
            shutil.copytree(source,stage/source.name)
            shutil.copyfile(root/'windows/README.md',stage/'WINDOWS.md')
        else:
            name = 'IA-Author-macOS-' + platform.machine()
            lab = build/'IA Chromium Lab.app'
            sp.run(['codesign','--verify','--deep','--strict',lab],check=True)
            sp.run(['ditto',lab,stage/lab.name],check=True)
            for binary in ['iactl','ia-reader']:
                shutil.copy2(root/'target'/('release' if optimized else 'debug')/binary,stage/binary)
            shutil.copytree(root/'sdk',stage/'sdk')
            sp.run(['python3','-B','tools/notices.py',stage/'RUST-NOTICES.txt'],cwd=root,check=True)
        for file in ['LICENSE','THIRD_PARTY_NOTICES.md']:
            shutil.copyfile(root/file,stage/file)
        shutil.copyfile(root/'docs/publishing.md',stage/'PUBLISHING.md')
        dest = out/(name+'-0.3-local.zip')
        temp = out/(name+'.tmp.zip')
        if target=='windows':
            with zipfile.ZipFile(temp,'w',zipfile.ZIP_DEFLATED) as archive:
                for path in sorted(stage.rglob('*')):
                    if path.is_file():
                        archive.write(path,path.relative_to(stage))
        else:
            sp.run(['ditto','-c','-k','--sequesterRsrc',stage,temp],check=True)
        temp.replace(dest)
        with dest.open('rb') as f:
            digest = hashlib.file_digest(f,'sha256').hexdigest()
        dest.with_suffix('.zip.sha256').write_text(f'{digest}  {dest.name}\n')
        print(dest)

if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('target',choices=['macos','windows','author'])
    parser.add_argument('--optimized',action='store_true',help='Use release CLI binaries for the Author kit')
    args=parser.parse_args()
    distribute(args.target,args.optimized)

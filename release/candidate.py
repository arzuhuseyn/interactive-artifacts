"""Create and mount-test a local Mac image. Never signs for distribution or publishes."""
import argparse
import hashlib
import json
from pathlib import Path
import platform
import plistlib
import subprocess as sp
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root/'tools'))
from signatures import verify

out = root/'.build/releases'
source = root/'.build/finder/IA Player.app'
def require(ok, message):
    if not ok:
        raise SystemExit(message)

def check(app):
    verify(app)
    info = plistlib.loads((app/'Contents/Info.plist').read_bytes())
    thumb = app/'Contents/PlugIns/IAThumbnail.appex'
    extension = plistlib.loads((thumb/'Contents/Info.plist').read_bytes())
    require(info['CFBundleIdentifier']=='local.ia.player.finder', 'Unexpected app ID')
    require(extension['CFBundleIdentifier']==info['CFBundleIdentifier']+'.thumbnail','Unexpected Quick Look ID')
    keys = ('CFBundleShortVersionString','CFBundleVersion')
    require(all(info[k]==extension[k] for k in keys),'Extension version mismatch')
    entitlements = sp.check_output(['codesign','-d','--entitlements',':-',thumb],stderr=sp.PIPE)
    require(plistlib.loads(entitlements)=={'com.apple.security.app-sandbox': True}, 'Quick Look entitlements')
    for service in ('launcher','connected'):
        engine = app/f'Contents/XPCServices/local.ia.player.{service}.xpc/Contents/Helpers/IA Playback.app/Contents/Resources'
        for filename in ['Electron-LICENSE','Electron-LICENSES.chromium.html']:
            require((engine/filename).stat().st_size>100, 'Missing runtime notice')
    for filename in ['LICENSE','THIRD_PARTY_NOTICES.md','RUST-NOTICES.txt','QuickJS-LICENSE','rquickjs-LICENSE']:
        require((app/'Contents/Resources'/filename).is_file(),'Missing notice')
    require(not list(app.rglob('*.ia-key')) and not list(app.rglob('*.ia')), 'Unexpected key or example')
    return dict(version=info[keys[0]],build=info[keys[1]],arch=platform.machine())

def digest(path):
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def check_beta_binaries(app):
    # Swift may ignore the environment target. Check the linked binaries too.
    for path in app.rglob('*'):
        if path.is_symlink() or not path.is_file():
            continue
        with path.open('rb') as f:
            if f.read(4) not in (bytes.fromhex('cffaedfe'), bytes.fromhex('cafebabe'), bytes.fromhex('cafebabf')):
                continue
        sp.run(['lipo',path,'-verify_arch','arm64'],check=True)
        output=sp.check_output(['xcrun','vtool','-arch','arm64','-show-build',path],text=True)
        versions=[tuple(map(int,line.split()[-1].split('.'))) for line in output.splitlines()
                  if line.strip().startswith('minos ')]
        require(versions and max(versions)<=(15,0,0),'Check deployment target for '+str(path))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--beta', action='store_true', help='Prepare the manual, unnotarized Mac beta')
    beta = parser.parse_args().beta
    out.mkdir(parents=True,exist_ok=True)
    metadata=check(source)
    for binary in [source/'Contents/Helpers/IAReader',source/'Contents/Helpers/IARuntime',
                   source/'Contents/PlugIns/IAThumbnail.appex/Contents/MacOS/IAThumbnail',
                   source/'Contents/XPCServices/local.ia.player.connected.xpc/Contents/Helpers/IA Playback.app/Contents/Helpers/iactl',
                   source/'Contents/XPCServices/local.ia.player.launcher.xpc/Contents/Helpers/IA Playback.app/Contents/Helpers/iactl']:
        require((str(Path.home())+'/').encode() not in binary.read_bytes(), 'Local user path in '+binary.name)
    name='IA-Player-{version}-{build}-macOS-{arch}-local'.format(**metadata)
    volume='IA Player Preview'
    if beta:
        sp.run([sys.executable,root/'tools/check_changelog.py'],check=True)
        version=(root/'release/VERSION').read_text().strip()
        require(version.startswith(metadata['version']+'-beta.'),'Expected matching Mac beta version')
        info=plistlib.loads((source/'Contents/Info.plist').read_bytes())
        require(info.get('LSMinimumSystemVersion')=='15.0' and metadata['arch']=='arm64','Run make beta-dmg on Apple Silicon')
        check_beta_binaries(source)
        name=f"IA-Player-{version}-macOS-{metadata['arch']}"
        volume='IA Player Beta'
    with tempfile.TemporaryDirectory(dir=out) as tmp:
        work=Path(tmp)
        stage=work/'stage'
        stage.mkdir()
        sp.run(['ditto',source,stage/source.name],check=True)
        (stage/'Applications').symlink_to('/Applications')
        readme = (
            'IA Player · Local developer preview\n\nThis build is locally signed and has not been notarized.\n'
            'For internal testing only. Do not redistribute.\n\n'
            'To install, drag IA Player to Applications. Eject this disk before opening the app.\n'
            'If macOS blocks launch, use the development build instructions. Keep Gatekeeper enabled.\n'
            'Quit the app before replacing it. To remove it, move the installed copy to Trash.\n'
            'Saved artifact data is separate. Use Access > Clear saved data before removal if needed.\n')
        if beta:
            readme = (root/'release/mac-beta.txt').read_text()
        (stage/'Read Me.txt').write_text(readme)
        image=work/(name+'.dmg')
        sp.run(['hdiutil','create','-srcfolder',stage,'-volname',volume,'-fs','HFS+','-format','UDZO',image],check=True)
        sp.run(['hdiutil','verify',image],check=True)
        mount=work/'mounted'
        mount.mkdir()
        sp.run(['hdiutil','attach','-readonly','-nobrowse','-noautoopen','-mountpoint',mount,image],check=True)
        try:
            require((mount/'Applications').readlink()==Path('/Applications'),'Unexpected install link')
            require(check(mount/source.name)==metadata,'Wrong app version')
            # Rehearse a copy and replacement in a disposable Applications folder.
            dest=work/'Applications'/source.name
            for _ in range(2):
                sp.run(['ditto',mount/source.name,dest],check=True)
                require(check(dest)==metadata,'Failed copy check')
                dest.rename(work/('backup' if _==0 else 'removed'))
            require(not dest.exists(),'Test removal failed')
        finally:
            sp.run(['hdiutil','detach',mount],check=True)
        target=out/image.name
        metadata.update(sha256=digest(image),file=image.name,channel='local',publishable=False)
        if beta:
            metadata.update(channel=version.split('-',1)[1],signing='ad-hoc',notarized=False,minimumMacOS='15.0')
        image.replace(target)
        target.with_suffix('.dmg.sha256').write_text(metadata['sha256']+'  '+target.name+'\n')
        target.with_suffix('.json').write_text(json.dumps(metadata,indent=2)+'\n')
        print('PASS local DMG, mount, app copy, replacement and removal',target)

if __name__=='__main__':
    main()

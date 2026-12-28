"""Build the separate, locally signed App Sandbox lab on macOS."""
import sys
import hashlib
import json
from pathlib import Path
import plistlib
import shutil
import subprocess as sp
import tempfile

LAB = Path(__file__).resolve().parent
ROOT = LAB.parent
BUILD = ROOT/'.build'
APP = BUILD/'IA Chromium Lab.app'
EMBEDDED = '--player' in sys.argv
ID = 'local.ia.player.engine' if EMBEDDED else 'local.ia.chromiumlab'
if EMBEDDED:
    APP = BUILD/'IA Playback.app'

def enforce(bundle):
    sp.run(['codesign','--verify','--deep','--strict',bundle],check=True)
    contents = bundle/'Contents'
    targets = [bundle, contents/'Helpers/iactl', *sorted((contents/'Frameworks').glob('*.app'))]
    if len(targets)<5:
        raise RuntimeError('Missing Electron helpers')
    for target in targets:
        actual = plistlib.loads(sp.check_output(['codesign','-d','--entitlements',':-',target],stderr=sp.PIPE))
        if actual != entitlements(target != bundle):
            raise RuntimeError(f'Unexpected entitlements on {target}')

def entitlements(child):
    value={'com.apple.security.app-sandbox': True}
    if EMBEDDED:
        child = True
    if not child:
        value["com.apple.security.application-groups"] = [ID]
    if child:
        value['com.apple.security.inherit']=True
    return value

def build():
    BUILD.mkdir(exist_ok=True)
    archive=Path(sp.check_output(['node',LAB/'fetch-mas.cjs'],text=True).strip().splitlines()[-1])
    with tempfile.TemporaryDirectory(dir=BUILD) as tmp:
        staging=Path(tmp)
        sp.run(['ditto','-x','-k',archive,staging],check=True)
        bundle=staging/'Electron.app'
        contents=bundle/'Contents'
        shutil.rmtree(contents/'Library/LoginItems',ignore_errors=True)
        info=contents/'Info.plist'
        meta=plistlib.loads(info.read_bytes())
        meta.update(CFBundleIdentifier=ID,CFBundleName='IA Chromium Lab',CFBundleDisplayName='IA Chromium Lab')
        for key in ['CFBundleDocumentTypes','CFBundleURLTypes']:
            meta.pop(key,None)
        if EMBEDDED:
            meta.update(LSUIElement=True, CFBundleName='IA Playback', CFBundleDisplayName='IA Playback',
                CFBundleIconFile='Player.icns')
            shutil.copyfile(ROOT/'macos/Player.icns',contents/'Resources/Player.icns')
        info.write_bytes(plistlib.dumps(meta))
        resources=contents/'Resources'
        for notice in ('LICENSE','LICENSES.chromium.html'):
            shutil.copyfile(staging/notice,resources/('Electron-'+notice))
        (resources/'default_app.asar').unlink(missing_ok=True)
        source=resources/'app'
        source.mkdir()
        modules = ['recovery.cjs','session.cjs','surface.cjs','frame-input.cjs','wire.cjs'] if EMBEDDED else ['test.cjs','checks.cjs','storage-test.cjs']
        for name in ['main.cjs','network.cjs','storage.cjs','range.cjs','preload.cjs','permissions.cjs','package.cjs','limits.cjs','reviewed.json',*modules]:
            shutil.copyfile(LAB/name,source/name)
        (source/'preload.cjs').write_text((ROOT/'site/video.js').read_text()+'\n'+(LAB/'preload.cjs').read_text())
        (source/'package.json').write_text(json.dumps({'name':'ia-playback' if EMBEDDED else 'ia-chromium-lab','version':'0.4.0','main':'main.cjs'}))
        if not EMBEDDED:
            for kind in ('react','vue'):
                with tempfile.TemporaryDirectory() as work:
                    project = Path(work)/kind
                    command = ROOT/'target/debug/iactl'
                    sp.run([command,'init','--template',kind,project],check=True)
                    sp.run([command,'pack',project],check=True)
                    shutil.copyfile(project.with_suffix('.ia'),resources/(kind+'.ia'))
            shutil.copyfile(ROOT/'fixtures/public-site.ia',resources/'public-site.ia')
            shutil.copyfile(ROOT/'fixtures/videos.ia',resources/'videos.ia')
            shutil.copyfile(ROOT/'fixtures/counter.ia' ,resources/'counter.ia')
            shutil.copyfile(ROOT/'examples/print-run.ia',resources/'print-run.ia')
            for name in ('patchwork.ia', 'daybook.ia', 'unfinished.ia', 'night-shift.ia', 'slipstream.ia', 'koi.ia'):
                shutil.copyfile(ROOT/'examples'/name,resources/name)
        for key, info in json.loads((LAB/'reviewed.json').read_text()).items():
            if not key.isascii() or not key.replace("-","").isalnum():
                raise RuntimeError('Invalid package name')
            data = (ROOT/'examples'/(key+'.ia')).read_bytes()
            if hashlib.sha256(data).hexdigest() != info['digest']:
                raise RuntimeError(f'Review required for {key}')
            if not EMBEDDED:
                (resources/(key+'.ia')).write_bytes(data)
        (contents/'Helpers').mkdir(exist_ok=True)
        cli=contents/'Helpers/iactl'
        shutil.copy2(ROOT/'target'/('release' if '--release' in sys.argv else 'debug')/'iactl',cli)
        def sign(path, child=None):
            cmd=['codesign','--force','--sign','-']
            if child is not None:
                ent=staging/'lab.entitlements'
                ent.write_bytes(plistlib.dumps(entitlements(child)))
                cmd.extend(['--entitlements',ent])
            sp.run([*cmd,path],check=True)
        if EMBEDDED:
            headers = Path(sp.check_output(['node','-p','process.execPath'],text=True).strip()).parent.parent/'include/node'
            if not (headers/'node_api.h').is_file():
                raise RuntimeError('Install Node with its Node-API development headers.')
            addon=source/'texture.node'
            sp.run(['xcrun','clang','-O3','-bundle','-undefined','dynamic_lookup','-I',headers,
                    LAB/'texture.c','-framework','IOSurface','-o',addon],check=True)
            sign(addon)
        sign(cli,True)
        frameworks=contents/'Frameworks'
        for file in frameworks.rglob('*'):
            if not file.is_symlink() and file.is_file() and (file.suffix=='.dylib' or file.name=='chrome_crashpad_handler'):
                sign(file)
        for framework in frameworks.glob('*.framework'):
            sign(framework)
        for helper in frameworks.glob('*.app'):
            sign(helper,True)
        sign(bundle,False)
        enforce(bundle)
        if APP.exists():
            if APP.is_symlink() or plistlib.loads((APP/'Contents/Info.plist').read_bytes())['CFBundleIdentifier'] != ID:
                raise RuntimeError('Unexpected build destination')
            APP.rename(staging/'previous.app')
        bundle.rename(APP)
        print(APP)

if __name__=='__main__':
    build()

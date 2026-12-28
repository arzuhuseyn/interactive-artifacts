"""Public build folder discovery, editable copies and signed network declarations."""
from pathlib import Path
import json
import shutil
import subprocess as sp
from tempfile import TemporaryDirectory
from zipfile import ZipFile
from check import check, R

with TemporaryDirectory() as work:
    root = Path(work)
    def cli(*args, fail=False):
        result = sp.run([R/'target/debug/iactl',*args],cwd=root,capture_output=True,timeout=12)
        assert result.returncode == int(fail), result
        return result.stdout.decode()
    folder=shutil.copytree(R/'fixtures/public-site',root/'public-site')
    (folder/'.env').write_text('never include')
    (folder/'credentials.json').write_text('never include')
    (folder/'node_modules').mkdir()
    (folder/'node_modules/private.js').write_text('never include')
    cli('pack',folder)
    archive=root/'public-site.ia'
    assert archive.read_bytes()==(R/'fixtures/public-site.ia').read_bytes()
    check(archive)
    with ZipFile(archive) as z:
        m=json.loads(z.read('manifest.json'))
        assert m['format']=='0.4' and m['profile']=='web'
        origins=['https://api.example.org','wss://updates.example.org:8443']
        assert m['permissions']=={'storage':False,'network':{'origins':origins}}
        assert len(m['files'])==6
        for path in m['files']:
            assert z.read(path)==(folder/path).read_bytes()
    assert all(o in cli('inspect',archive) for o in origins)
    cli('unpack',archive,'copy')
    cli('pack','copy')
    assert archive.read_bytes()==(root/'copy.ia').read_bytes()
    cli('keygen','key')
    cli('sign',archive,'key','signed.ia')
    check(root/'signed.ia')
    def rewrite(source,mutate):
        with ZipFile(source) as src, ZipFile(root/'edited.ia','w') as dst:
            meta=json.loads(src.read('manifest.json'))
            mutate(meta)
            dst.writestr('manifest.json',json.dumps(meta))
            for path in meta['files']: dst.writestr(path,src.read(path))
        cli('validate','edited.ia',fail=True)
    rewrite(root/'signed.ia',lambda m:m['permissions']['network']['origins'].clear())
    for bad in [True,False,[],{'origins':['https://127.0.0.1']},{'origins':['https://local.internal']},
                {'origins':['https://site.test/user']},{'origins':['https://user:pass@site.test']},
                {'origins':origins*2},{'origins':[],'allow':True}]:
        rewrite(archive,lambda m:m['permissions'].update(network=bad))
    archive.unlink()
    (folder/'manifest.json').write_text('{"name":"Website"}')
    cli('pack',folder)
    with ZipFile(archive) as z:
        assert json.loads(z.read('ia-root.webmanifest'))=={'name':'Website'}
    cli('unpack',archive,'pwa')
    assert (root/'pwa/manifest.json').read_bytes()==(folder/'manifest.json').read_bytes()
    cli('pack','pwa')
    assert (root/'pwa.ia').read_bytes()==archive.read_bytes()
    archive.unlink()
    (folder/'alias.js').symlink_to(folder/'_assets/math.js')
    cli('pack',folder,fail=True)
    assert not archive.exists()
    print('PASS 0.4 web profile, public files, declarations, signature verification and invalid origins')

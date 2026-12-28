"""Cross-check media versioning, compression and expanded transfer budgets."""
import base64
import json
from pathlib import Path
import random
import subprocess as sp
from tempfile import TemporaryDirectory
import zipfile

from check import check, R

cli=R/'target/debug/iactl'
def run(*args, **kwargs):
    return sp.check_output([cli,*args],timeout=45,**kwargs)

with TemporaryDirectory() as work:
    project=Path(work)/'large'
    run('init',project)
    config=project/'.ia.json'
    settings=json.loads(config.read_text())
    rng=random.Random(86)
    for name in ['a.js','b.js','c.js','d.js','e.js']:
        # Mix repetitive comments with distinct text to stay below 100:1.
        (project/name).write_bytes(b''.join(b'//'+b' '*850+base64.b64encode(rng.randbytes(128))+b'\n' for _ in range(4096)))
        settings['files'].append(name)
    (project/'flat.css').write_bytes(b' '*300000)
    settings['files'].append('flat.css')
    config.write_text(json.dumps(settings))
    run('pack',project)
    output=project.with_suffix('.ia')
    check(output)
    with zipfile.ZipFile(output) as package:
        assert package.getinfo('a.js').compress_type==8
        assert package.getinfo('flat.css').compress_type==0
        assert json.loads(package.read('manifest.json'))['format']=='0.1'
    archive=output.read_bytes()
    assert 256*1024<len(archive)<16*1024**2
    assert len(run('--lab-assets',input=archive))>16*1024**2
    assert json.loads(sp.check_output([R/'target/debug/ia-reader'],input=archive))['title']=='large'
    assert Path(json.loads(run('build','--static',project))['path']).read_bytes()==archive
    tide=R/'examples/tide.ia'
    check(tide)
    assert b'Valid IA 0.2' in run('validate',tide)
    unpacked=Path(work)/'media'
    run('unpack',tide,unpacked)
    run('pack','--compress',unpacked)
    assert unpacked.with_suffix('.ia').read_bytes()==tide.read_bytes()
    for version in ('0.1','0.3'):
        bad=Path(work)/'bad.ia'
        with zipfile.ZipFile(tide) as source,zipfile.ZipFile(bad,'w') as dest:
            for name in source.namelist():
                data=source.read(name)
                if name=='manifest.json':
                    data=json.dumps(dict(json.loads(data),format=version)).encode()
                dest.writestr(name,data)
        assert sp.run([cli,'validate',bad],capture_output=True).returncode!=0
print('PASS media versioning, deterministic Deflate, ratio fallback and large archive transfer')

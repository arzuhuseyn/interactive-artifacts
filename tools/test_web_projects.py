"""Generate disposable signed and nested projects and run the public tutorial."""
import json
from pathlib import Path
import re
import subprocess as sp
from tempfile import TemporaryDirectory

cli=Path('target/debug/iactl').resolve()
with TemporaryDirectory() as work:
    def run(*args):
        return sp.check_output([cli,*args],cwd=work,text=True).strip()
    folder=Path(work)/'clicks'
    run('init','--template','vanilla','clicks')
    doc=Path('docs/getting-started.md').read_text()
    for lang,name in [('json','.ia.json'),('html','index.html'),('css','style.css'),('js','main.js')]:
        (folder/name).write_text(re.search('^```'+lang+'\n(.*?)```',doc,re.S|re.M)[1])
    run('build','--static','clicks')
    run('pack','clicks')
    run('validate','clicks.ia')
    run('inspect','clicks.ia')
    run('unpack','clicks.ia','clicks-source')
    print('PASS developer quickstart')
    meta=json.loads((folder/'.ia.json').read_text())
    (folder/'pages').mkdir()
    (folder/'index.html').write_text('<!doctype html><a href="pages/next.html">Next page</a><script src="main.js"></script>')
    (folder/'main.js').write_text("localStorage.setItem('v','42')")
    (folder/'pages/next.html').write_text('<!doctype html><output></output><script type="module" src="next.js"></script>')
    (folder/'pages/next.js').write_text("import {read} from '../read.js';document.querySelector('output').value=read()")
    (folder/'read.js').write_text("export function read(){return localStorage.getItem('v')}")
    meta['files'].extend(['read.js','pages/next.js','pages/next.html'])
    (folder/'.ia.json').write_text(json.dumps(meta))
    archive=json.loads(run('build','--static','clicks'))['path']
    run('keygen','temporary.ia-key')
    run('sign',archive,'temporary.ia-key','pages.ia')
    Path('.build/pages-test.ia').write_bytes((Path(work)/'pages.ia').read_bytes())

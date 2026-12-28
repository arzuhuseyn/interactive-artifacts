"""Run the exact published Python example and check both writers with iactl."""
from pathlib import Path
import hashlib
import json
import subprocess as sp
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
site = root / '.build/site'
guide = (site/'llms.txt').read_text()
assert guide == (root/'docs/agents.md').read_text()
recipe = guide.split('```python\n')[1].split('```')[0]
html = '<!doctype html><meta charset="utf-8"><title>Ideas</title><button onclick="this.textContent=42">🎨</button>'
with tempfile.TemporaryDirectory() as work:
    folder = Path(work)
    (folder/'index.html').write_bytes(html.encode())
    sp.run([sys.executable,'-c',recipe],cwd=work,check=True)
    js = """
        import { packHTML } from './.build/site/pack.js';
        import assert from 'node:assert/strict';
        import fs from 'node:fs';
        for(const [title,html] of [['', '<html>'],['Hello','text'],['Hello','<html>'+'a'.repeat(8388608)]])
          await assert.rejects(packHTML(title,html));
        const blob=await packHTML('Ideas',process.argv[1]);
        fs.writeFileSync(process.argv[2],new Uint8Array(await blob.arrayBuffer()));
    """
    sp.run(['node','--input-type=module','-e',js,html,folder/'browser.ia'],cwd=root,check=True)
    for name in ['browser.ia','meal-planner.ia']:
        sp.run([root/'target/debug/iactl','validate',folder/name],check=True)
        with zipfile.ZipFile(folder/name) as archive:
            assert archive.namelist()==['manifest.json','index.html']
            assert archive.read('index.html')==html.encode()
            manifest=json.loads(archive.read('manifest.json'))
            assert manifest['files']=={'index.html':hashlib.sha256(html.encode()).hexdigest()}
            assert manifest['permissions']=={'storage':False,'network':{'origins':[]}}
print('PASS agent recipe and browser writer with Unicode, size limits and native verification')

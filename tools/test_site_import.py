"""No live hosting or external accounts needed to exercise static import."""
from pathlib import Path
from tempfile import TemporaryDirectory
import importlib.util
import subprocess as sp
from unittest.mock import patch
from check import R,check

spec=importlib.util.spec_from_file_location('frontend',R/'cli/src/import_site.py')
frontend=importlib.util.module_from_spec(spec)
spec.loader.exec_module(frontend)
base='https://static.example.org'
def get(url,host,deadline):
    assert host=='static.example.org'
    mime,data={
        '/app/':('text/html','''<title>Lesson</title><link rel="stylesheet" href="assets/Main.css">
        <script type="module" src="lib/start.mjs?v=1"></script><a href="info.html">Next</a>
        <img src="https://external.example.org/cover.png"><script>throw Error('never run');</script>'''),
        '/app/info.html':('text/html','<a href="./">Back</a>'),
        '/app/assets/Main.css':('text/css','body{background:url(../photo.png)}'),
        '/app/photo.png':('image/png','fake'),
        '/app/lib/start.mjs?v=1':('application/javascript',"import { x } from './math.js';"),
        '/app/lib/math.js':('application/javascript','export const x=42'),
    }[url.removeprefix(base)]
    return url,mime,data.encode()
for url in ['file:///tmp/test','http://localhost','https://user@site.org','https://site.test:4040','https://127.0.0.1','https://example.local/']:
    try: frontend.parse(url)
    except ValueError: pass
    else: raise AssertionError(url)
for ip in ('127.0.0.1','192.168.10.2','10.1.1.1','169.254.169.254','::1','fdff::5','::ffff:127.0.0.1'):
    with patch('socket.getaddrinfo',return_value=[(0,0,0,'',(ip,443))]):
        try: frontend.addresses('static.example.org')
        except ValueError: pass
        else: raise AssertionError(ip)
with TemporaryDirectory() as work:
    def wrong_type(url,host,deadline):
        if url.endswith('start.mjs?v=1'):return url,'text/plain',b'untrusted content'
        return get(url,host,deadline)
    try: frontend.capture(base+'/app/',Path(work)/'bad',wrong_type)
    except ValueError as exc: assert 'content type' in str(exc)
    else: raise AssertionError('Promoted plain text to executable script')
    folder=Path(work)/'lesson'
    folder.mkdir()
    frontend.capture(base+'/app/',folder,get)
    assert 'https://external.example.org/cover.png' in (folder/'index.html').read_text()
    assert '/app/photo.png' in (folder/'app/assets/Main.css').read_text()
    assert '/app/lib/math.js' in next((folder/'imports').glob('*.mjs')).read_text()
    sp.run([R/'target/debug/iactl','pack',folder],check=True)
    check(folder.with_suffix('.ia'))
print('PASS import URLs, public routing, modules, static assets and nested pages')

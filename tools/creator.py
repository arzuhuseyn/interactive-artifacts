"""Bundle the same authoring form and verifier for use from file://."""
import base64
import hashlib
import json


def encode(data):
    return base64.b64encode(data).decode('ascii')


def bundle(site, output):
    def read(name):
        return (site / name).read_text(encoding='utf-8')

    def replace_once(source, old, new):
        if source.count(old) != 1:
            raise ValueError(f'Update creator bundle for {old}')
        return source.replace(old, new)

    form = read('index.html').split('<section id="agents">')[1].split('<details><summary>Optional local MCP integration')[0]
    form = form.replace('03 / CREATE WITH AI', 'IA CREATOR')
    form = replace_once(form, 'href="llms.txt"', 'download="ia-agent.txt" href="data:text/plain;base64,' + encode((site/'llms.txt').read_bytes()) + '"')
    form = replace_once(form, 'href="player.html"', 'target="_blank" rel="noopener" href="https://iafiles.com/player.html"')
    wasm = encode((site/'reader.wasm').read_bytes())
    worker = replace_once(read('verify.js'), "await fetch('reader.wasm')",
                          f"new Response(Uint8Array.from(atob('{wasm}'), c=>c.charCodeAt(0)))")
    script = replace_once(read('create.js'), "import {packHTML} from './pack.js';", read('pack.js'))
    script = replace_once(script, "const worker=new Worker('verify.js');",
                          "const url=URL.createObjectURL(new Blob([" + json.dumps(worker) +
                          "],{type:'text/javascript'})); const worker=new Worker(url);")
    script = replace_once(script, 'worker.terminate();', 'worker.terminate(); URL.revokeObjectURL(url);')
    digest = encode(hashlib.sha256(script.encode()).digest())
    output.write_bytes(f"""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-{digest}' 'wasm-unsafe-eval'; worker-src blob:; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<title>IA Creator</title><style>{read('style.css')}
body{{width:min(720px,90%);padding:6vh 0}}#agents>img{{width:42px;vertical-align:middle;margin-right:12px}}
</style><body><section id="agents"><img alt="" src="data:image/png;base64,{encode((site/'mark.png').read_bytes())}">{form}</section>
<script type="module">{script}</script></body></html>""".encode())

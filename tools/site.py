"""Assemble the static site from explicitly selected public sources."""
from creator import bundle
import base64
import hashlib
from html import escape
from pathlib import Path
import re
import shutil
import tempfile
from urllib.parse import urlsplit
from zipfile import ZipFile, ZIP_DEFLATED

from markdown_it import MarkdownIt
from notices import collect
import site_metadata

root=Path(__file__).resolve().parents[1]
build=root/'.build'
build.mkdir(exist_ok=True)
pages={
    'docs/getting-started.md':('start','Quickstart'),
    'docs/agents.md':('agents','Create with AI'),
    'CHANGELOG.md':('changelog','Changelog'),
    'docs/web.md':('web','Package a website'),
    'docs/browser.md':('browser','Web Player'),
    'docs/publishing.md':('author','Covers and signing'),
    'docs/state.md':('state','Saving progress'),
    'docs/permissions.md':('access','Permissions API'),
    'docs/sdk.md':('sdk','SDK reference'),
    'mcp-server/README.md':('mcp','MCP tools'),
    'spec/format.md':('format','Format and errors'),
    'spec/isolated-html-v1.md':('isolated','Isolated HTML'),
    'docs/chromium.md':('desktop','Desktop runtime'),
    'windows/README.md':('windows','Windows setup'),
    'SECURITY.md':('security','Security'),
    'docs/privacy.md':('privacy','Privacy and reporting')
}

def docs(out):
    md=MarkdownIt('commonmark',{'html':False}).enable('table')
    sections=[]
    nav=[]
    for src,(anchor,label) in pages.items():
        def link(match):
            href=match[1]
            url=urlsplit(href)
            if url.scheme or not url.path:return match[0]
            key=(root/src).parent.joinpath(url.path).resolve().relative_to(root).as_posix()
            if key in pages:target='#'+pages[key][0]
            elif key=='site/player.html':target='player.html'
            elif key=='mcp-server/template':target='print-run.ia'
            else:
                if not key.endswith(('.ia','.json','.js','.d.ts')):raise ValueError(key)
                target='files/'+key.replace('/.ia.json','/project.json')
                (out/target).parent.mkdir(exist_ok=True,parents=True)
                shutil.copyfile(root/key,out/target)
            return 'href="'+target+'"'
        def image(match):
            key=(root/src).parent.joinpath(match[1]).resolve().relative_to(root/'docs/images')
            if key.as_posix() not in ('web-player.png','player-folder.png'):
                raise ValueError(key)
            (out/'images').mkdir(exist_ok=True)
            shutil.copyfile(root/'docs/images'/key,out/'images'/key)
            return f'src="images/{key}" loading="lazy"'
        html=md.render((root/src).read_text())
        html=re.sub(r'src="([^"]+)"',image,html)
        html=re.sub(r'href="([^"]+)"',link,html)
        html=re.sub(r'<(/?)h([1-4])>',lambda m:f'<{m[1]}h{int(m[2])+1}>',html)
        sections.append(f'<section id="{anchor}">{html}</section>')
        nav.append(f'<a href="#{anchor}">{escape(label)}</a>')
    (out/'developers.html').write_text(f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Developer guide · Interactive Artifacts</title><link rel="icon" href="mark.png">
<link rel="stylesheet" href="style.css"><link rel="stylesheet" href="developers.css"><script defer src="developers.js"></script></head>
<body><header><a class="brand" href="./"><img src="mark.png" alt="" width="44" height="44">IA Developers</a>
<nav><a href="#format">Format 0.4</a><a href="player.html" class="primary">Web Player ↗</a></nav></header>
<main class="guide"><aside><small>DEVELOPER GUIDE</small><input type="search" aria-label="Filter chapters by keyword" placeholder="Find a topic…">{''.join(nav)}</aside>
<div><h1 class="sr">Developer guide</h1>{''.join(sections)}</div></main>
<footer>IA contributors · MIT <a href="#start">Back to start ↑</a></footer></body></html>''')

def feature(out):
    # Only the reviewed homepage example is built into this scripts-only frame.
    src=root/'examples/unfinished'
    with ZipFile(root/'examples/unfinished.ia') as package:
        for name in ('index.html','main.js','style.css'):
            if package.read(name)!=(src/name).read_bytes():
                raise ValueError(f'Update unfinished.ia to match {name}')
    html=(src/'index.html').read_text()
    script=(src/'main.js').read_text()
    css=(src/'style.css').read_text()+'\n'+(root/'site/feature.css').read_text()
    if '</script' in script.lower() or '</style' in css.lower():
        raise ValueError('Unsafe inline asset')
    def digest(text):
        return base64.b64encode(hashlib.sha256(text.encode()).digest()).decode()
    policy=(f"default-src 'none'; script-src 'sha256-{digest(script)}'; "
            f"style-src 'sha256-{digest(css)}'; base-uri 'none'; form-action 'none'")
    html=html.replace('<title>',f'<meta http-equiv="Content-Security-Policy" content="{policy}"><title>')
    html=html.replace('<link rel="stylesheet" href="style.css">',f'<style>{css}</style>')
    html=html.replace('<script defer src="main.js"></script>','')
    (out/'afterimage.html').write_text(html.replace('</body>',f'<script>{script}</script></body>'))

def assemble(out):
    feature(out)
    shutil.copyfile(root/"docs/agents.md",out/"llms.txt")
    for name in ('index.html','create.js','pack.js','mark.png','print-run.ia','site.js','style.css','player.css','player.html','player.js',
                 'verify.js','video.js','video.html','stream.js','developers.css','developers.js'):
        shutil.copyfile(root/'site'/name,out/name)
    shutil.copyfile(root/'target/wasm32-unknown-unknown/release/ia_web_reader.wasm',out/'reader.wasm')
    if (str(Path.home())+'/').encode() in (out/'reader.wasm').read_bytes():
        raise ValueError('Rebuild WebAssembly with remapped source paths using make site')
    video=(root/'site/video.js').read_text()+'\n'
    (out/'player.js').write_text(video+(root/'site/player.js').read_text())
    script=video+(root/'site/frame.js').read_text()
    if '</script' in script.lower():raise ValueError('Unsafe bootstrap')
    digest=base64.b64encode(hashlib.sha256(script.encode()).digest()).decode()
    policy=(f"default-src 'none'; script-src 'sha256-{digest}' blob:; style-src blob:; "
            "img-src blob: data:; font-src blob:; media-src blob:; connect-src 'none'; "
            "worker-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
    (out/'frame.html').write_text(f'''<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="{policy}"><meta name="referrer" content="no-referrer">
<title>Artifact sandbox</title></head><body><script>{script}</script></body></html>''')
    # Keep the older frame policy unchanged. The new sandbox supports inline
    # HTML and CSS and compiles Wasm without JS eval privileges.
    connected=policy.replace(f"'sha256-{digest}' blob:", "'unsafe-inline' 'wasm-unsafe-eval' blob:").replace("style-src blob:", "style-src blob: 'unsafe-inline'").replace("connect-src 'none'", "connect-src blob:")
    (out/'web-frame.html').write_text((out/'frame.html').read_text().replace(policy,connected))
    # The bootstrap installs a second CSP scoped to the user's selection
    # before it parses any artifact markup or runs any payload code.
    available=connected.replace("blob:;", "blob: https:;").replace("blob: 'unsafe-inline';","blob: 'unsafe-inline' https:;").replace("img-src blob: data:;", "img-src blob: data: https:;")
    (out/'connected-frame.html').write_text((out/'frame.html').read_text().replace(policy,available))
    (out/'gallery').mkdir()
    examples=('gust','bloom','unfinished','daybook','night-shift','koi','slipstream')
    for name in examples:
        shutil.copyfile(root/'examples'/(name+'.ia'),out/'gallery'/(name+'.ia'))
        preview = root/'examples'/name/'ia-preview.png'
        screenshot = root/'site/gallery'/(name+'.png')
        if not screenshot.is_file() or screenshot.read_bytes() != preview.read_bytes():
            raise ValueError(f'Update site/gallery/{name}.png from examples/{name}/ia-preview.png')
        shutil.copyfile(screenshot,out/'gallery'/screenshot.name)
    docs(out)
    site_metadata.publish(out, examples)
    # A cached pre-redesign stylesheet must never style a new homepage.
    homepage = out/'index.html'
    html = homepage.read_text()
    for name in ('style.css', 'site.js', 'create.js'):
        version = hashlib.sha256((out/name).read_bytes()).hexdigest()[:16]
        html = html.replace(f'"{name}"', f'"{name}?v={version}"')
    homepage.write_text(html)
    (out/'RUST-NOTICES.txt').write_text(collect('wasm32-unknown-unknown',['ia-web-reader']))
    for file in out.glob('*.html'):
        for link in re.findall(r'(?:href|src)="([^"]+)"',file.read_text()):
            url=urlsplit(link)
            if not url.scheme and url.path and not (out/url.path.lstrip('/')).exists():raise ValueError((file,link))
    for file in ['LICENSE','THIRD_PARTY_NOTICES.md']:
        shutil.copyfile(root/file,out/file)

with tempfile.TemporaryDirectory(dir=build) as temp:
    stage=Path(temp)/'public'
    stage.mkdir()
    assemble(stage)
    with ZipFile(Path(temp)/'site.zip','w',ZIP_DEFLATED) as z:
        for path in sorted(stage.rglob('*')):
            if path.is_file():z.write(path,path.relative_to(stage))
    dest=build/'site'
    if dest.exists():dest.rename(Path(temp)/'previous')
    stage.rename(dest)
    (Path(temp)/'site.zip').replace(build/'ia-site.zip')
    print('Built',dest)

bundle(build/'site', build/'IA-Creator.html')

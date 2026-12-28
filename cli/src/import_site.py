"""Static frontend importer embedded in iactl. No browser, script execution or credentials."""
from html import escape, unescape
from html.parser import HTMLParser
from http.client import HTTPSConnection
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import urljoin, urlsplit, urlunsplit, unquote, urldefrag, quote
import hashlib
from http.client import HTTPException
import json
import re
import socket
import ssl
import sys
import time

MAX_FILE = 8 * 1024**2
MAX_TOTAL = 32 * 1024**2
TYPES = {
    'text/html':'html','text/css':'css','text/javascript':'js','application/javascript':'js',
    'application/json':'json','application/manifest+json':'webmanifest','application/wasm':'wasm',
    'image/png':'png','image/webp':'webp','image/jpeg':'jpg','image/gif':'gif','image/avif':'avif',
    'image/svg+xml':'svg','image/x-icon':'ico','image/vnd.microsoft.icon':'ico',
    'font/ttf':'ttf','font/otf':'otf','font/woff':'woff','font/woff2':'woff2','text/plain':'txt',
}
EXTENSIONS = set(TYPES.values()) | {'jpeg','mjs','htm','csv','glb','gltf','bin','xml','vtt'}
CSS = re.compile(r'''(?i)(url\(\s*|@import\s+)(["']?)([^"')\s]+)\2''')
MODULE = re.compile(r'''(\b(?:from\s*|import\s*\(?\s*))(["'])((?:\.{1,2})?/[^"'\n]+)\2''')

def parse(url):
    if len(url)>4096 or any(ord(c)<=32 or ord(c)>126 or c=='\\' for c in url):
        raise ValueError('Expected an encoded HTTPS URL')
    u=urlsplit(url)
    host=u.hostname or ''
    if (u.scheme!='https' or u.netloc.lower() not in (host,host+':443') or
        not re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}',host)
        or host.split('.')[-1] in ('localhost','local','internal','lan','home','arpa')):
        raise ValueError('Expected a public HTTPS hostname without credentials')
    return u

def addresses(host):
    addresses=[ip_address(addr[4][0]) for addr in socket.getaddrinfo(host+'.',443,type=socket.SOCK_STREAM)]
    if not addresses or any(not a.is_global or a.is_multicast or a.is_reserved or
        (a.version==6 and (a.ipv4_mapped or a.sixtofour or a.teredo or a.packed[:4]==b'\x00\x64\xff\x9b'))
        for a in addresses):
        raise ValueError('Only public destinations are supported')
    return sorted(set(addresses),key=lambda a:a.version)

class PublicConnection(HTTPSConnection):
    def connect(self):
        # Connect to the checked numeric address. TLS and Host use the original name.
        for addr in addresses(self.host):
            try:
                raw=socket.create_connection((str(addr),443),timeout=self.timeout)
                break
            except OSError:
                continue
        else:
            raise OSError('Could not connect')
        self.sock=self._context.wrap_socket(raw,server_hostname=self.host)

def download(url,host,deadline):
    for _ in range(5):
        u=parse(url)
        if u.hostname!=host: raise ValueError('Redirect left the selected origin')
        if time.monotonic()>=deadline: raise ValueError('Import time limit')
        con=PublicConnection(host,timeout=min(12,max(1,deadline-time.monotonic())),context=ssl.create_default_context())
        try:
            con.request('GET',urlunsplit(('', '', u.path or '/',u.query,'')),
                        headers={'User-Agent':'iactl/0.4 static frontend importer','Accept-Encoding':'identity'})
            res=con.getresponse()
            if res.status in (301,302,303,307,308) and res.getheader('Location'):
                url=urldefrag(urljoin(url,res.getheader('Location'))).url
                continue
            if res.status!=200 or res.getheader('Content-Encoding','identity')!='identity':
                raise ValueError('Resource unavailable (HTTP %d)'%res.status)
            mime=res.headers.get_content_type()
            if mime.startswith(('audio/','video/')): raise ValueError('Supply media in a local project')
            data=bytearray()
            while len(data)<=MAX_FILE:
                if time.monotonic()>=deadline: raise ValueError('Import time limit')
                chunk=res.read1(65536)
                if not chunk: return url,mime,bytes(data)
                data.extend(chunk)
            raise ValueError('Member exceeds 8 MiB')
        finally:
            con.close()
    raise ValueError('Too many redirects')

def rewrite(match,resolve):
    prefix,delimiter,value=match.groups()
    return prefix+delimiter+resolve(value)+delimiter

class Page(HTMLParser):
    def __init__(self,src,base,collect):
        super().__init__(convert_charrefs=False)
        self.base=base
        self.collect=collect
        self.out=[]
        self.title=[]
        self.mode=''
        self.feed(src)
        self.close()

    def ref(self,s):return self.collect(urljoin(self.base,s)) if s and not s.startswith(('#','data:','blob:')) else s

    def start(self,tag,attrs,ending):
        values=dict(attrs)
        if tag=='base':
            if values.get('href'):self.base=urljoin(self.base,values['href'])
            return
        if tag=='link' and values.get('rel') in ('preconnect','dns-prefetch','prefetch'): return
        if tag in ('style','script','title'):self.mode=tag
        out='<'+tag
        for key,value in attrs:
            if value is None:
                out+=' '+key
                continue
            if ((key=='src' and tag in ('img','script','input','source','iframe') and not value.lower().split('?')[0].endswith(('.mp3','.m4a','.wav','.mp4','.webm','.ogg'))) or
                (key=='poster' and tag=='video') or
                (key=='href' and tag=='link' and set((values.get('rel') or '').split()) & {'stylesheet','icon','modulepreload','manifest','preload'} and values.get('as') not in ('audio','video')) or
                (key=='href' and tag=='a' and not value.startswith('#') and not urlsplit(value).query and
                 urlsplit(value).path.lower().endswith(('.html','.htm','/')))):
                value=self.ref(value)
            elif key=='style':
                value=CSS.sub(lambda m:rewrite(m,self.ref),value)
            elif key=='srcset' and 'data:' not in value:
                value=', '.join(' '.join([self.ref(parts[0]),*parts[1:]]) for parts in (s.split() for s in value.split(',')) if parts)
            out+=' '+key+'="'+escape(value,quote=True)+'"'
        self.out.append(out+ending)
    def handle_starttag(self,tag,attrs):self.start(tag,attrs,'>')
    def handle_startendtag(self,tag,attrs):self.start(tag,attrs,'/>')
    def handle_endtag(self,tag):
        if tag==self.mode:self.mode=''
        self.out.append('</'+tag+'>')
    def handle_data(self,data):
        if self.mode=='title':self.title.append(data)
        if self.mode=='style':data=CSS.sub(lambda m:rewrite(m,self.ref),data)
        if self.mode=='script':data=MODULE.sub(lambda m:rewrite(m,self.ref),data)
        self.out.append(data)
    def handle_decl(self,decl):self.out.append('<!'+decl+'>')
    def handle_entityref(self,name):self.handle_data('&'+name+';')
    def handle_charref(self,name):self.handle_data('&#'+name+';')
    def handle_comment(self,text):self.out.append('<!--'+text+'-->')

def capture(url,folder,get=download):
    url=urldefrag(url).url
    host=parse(url).hostname
    deadline=time.monotonic()+90
    paths={url:'index.html'}
    pending=[url]
    seen={'index.html','manifest.json','.ia.json','ia-preview.png','ia-project.json','ia-root.webmanifest'}
    remote=set()
    files=[]
    total=0
    title=host

    def collect(ref):
        clean,fragment=urldefrag(ref)
        u=urlsplit(clean)
        if u.scheme!='https' or u.hostname!=host or u.netloc.lower() not in (host,host+':443'):
            if u.hostname:remote.add(u.hostname)
            return ref
        parse(clean)
        if clean not in paths:
            if len(paths)>=127:raise ValueError('Over 127 files. Use a smaller public build folder.')
            path=unquote(u.path).lstrip('/')
            if not path or path.endswith('/'):path+='index.html'
            ext=path.rsplit('.',1)[-1].lower()
            valid=ext in EXTENSIONS and len(path)<=160 and len(path.split('/'))<=8 and all(
                re.fullmatch('[a-zA-Z0-9@_-][a-zA-Z0-9@_.+-]*',part) and not re.fullmatch(
                'con|prn|aux|nul|com[1-9]|lpt[1-9]',part.lower().split('.')[0]) for part in path.split('/'))
            if not valid or u.query or path.lower() in seen:
                suffix=ext if ext in EXTENSIONS else 'bin'
                path='imports/'+hashlib.sha256(clean.encode()).hexdigest()[:24]+'.'+suffix
                if path in seen:raise ValueError('Overlapping resources')
            paths[clean]=path
            seen.add(path.lower())
            pending.append(clean)
        return '/'+paths[clean]+('#'+fragment if fragment else '')

    while pending:
        source=pending.pop(0)
        final,mime,body=get(source,host,deadline)
        name=paths[source]
        if source==url and mime!='text/html':raise ValueError('The entry must be HTML')
        ext=name.lower().rsplit('.',1)[-1]
        if ext in ('js','mjs') and mime not in ('application/javascript','text/javascript','application/ecmascript','text/ecmascript'):
            raise ValueError('A script returned an unexpected content type')
        if ext in ('htm','html') and mime!='text/html' or ext=='css' and mime!='text/css':
            raise ValueError('A page or stylesheet returned an unexpected content type')
        if source!=url and name.endswith('.bin') and mime in TYPES:
            # Unknown extensions cannot be safely served as executable code.
            if TYPES[mime] in ('html','js','css'):raise ValueError('Use a build folder for extensionless HTML, JS or CSS')
        if not files:paths[final]='index.html'
        if mime=='text/html' and not name.lower().endswith(('.htm','.html')):
            raise ValueError('An asset returned HTML. Use a public build folder instead.')
        if name.lower().endswith(('.html','.htm')):
            doc=Page(body.decode('utf-8-sig'),final,collect)
            if not files:
                label=' '.join(unescape(''.join(doc.title)).split())
                if label and not re.search(r'[<>\x00-\x1f]',label):title=label[:100]
            body=''.join(doc.out).encode()
        elif name.lower().endswith(('.css','.js','.mjs')):
            pattern=CSS if name.lower().endswith('.css') else MODULE
            def ref(s):
                if s.startswith(('#','data:','blob:')):return s
                return collect(urljoin(final,s))
            body=pattern.sub(lambda m:rewrite(m,ref),body.decode('utf-8-sig')).encode()
        total+=len(body)
        if total>MAX_TOTAL or len(body)>MAX_FILE:raise ValueError('Import exceeds file limits')
        path=folder/name
        path.parent.mkdir(parents=True,exist_ok=True)
        with path.open('xb') as f:f.write(body)
        files.append(name)
    config=dict(profile='web',entry='index.html',title=title,description='Imported frontend from '+host,version='1.0.0',files=files)
    (folder/'.ia.json').write_text(json.dumps(config),encoding='utf-8')
    print(f'Captured {len(files)} static files from {host}. Dynamic requests, media and backend code need separate review.',file=sys.stderr)
    if remote:print('External dependencies left online:',', '.join(sorted(remote)[:64]),file=sys.stderr)

if __name__=='__main__':
    try:capture(sys.argv[1],Path(sys.argv[2]))
    except (ValueError,OSError,HTTPException) as exc:
        sys.exit('Import failed: '+str(exc)[:240])

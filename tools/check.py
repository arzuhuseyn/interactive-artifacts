"""Offline checks for trusted development fixtures. Never run on hostile archives."""
from pathlib import Path
import re, json, zipfile, hashlib, io, sys, stat
import jsonschema
R=Path(__file__).resolve().parents[1]
schema=json.loads((R/'spec/manifest.schema.json').read_text())
jsonschema.Draft202012Validator.check_schema(schema)
validator=jsonschema.Draft202012Validator(schema)
def require(cond,code):
    if not cond: raise ValueError(code)
def distinct(pairs):
    require(len(pairs)==len(dict(pairs)),'BAD_MANIFEST')
    return dict(pairs)
def check_html(data,manifest):
    require(all(len(v)<=2048 for v in data.values()),"LIMIT")
    source=data["main.js"].decode()
    require(source.strip() and not re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]",source),"BAD_SCENE")
    lines=[line.strip(" \t") for line in data["index.html"].decode().replace("\r\n","\n").removesuffix("\n").split("\n")]
    require(7<=len(lines)<=10 and lines[:2]==["<!doctype html>","<main>"] and
            lines[-2:]==["</main>",'<script src="main.js"></script>'],"BAD_SCENE")
    def literal(pattern,line):
        match=re.fullmatch(pattern,line)
        require(match and match[1].strip() and not re.search(r"[\x00-\x1f\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]",match[1]),"BAD_SCENE")
        return match[1]
    literal(r"<h1>([^<>&]{1,64})</h1>",lines[2])
    require(literal(r"<output>([^<>&]{1,128})</output>",lines[3]).isascii(),"BAD_SCENE")
    ids=set()
    labels=set()
    for row in lines[4:-2]:
        match=re.fullmatch(r'<button id="([a-z]{1,16})">(.+)</button>',row)
        require(match and match[1] not in ids,"BAD_SCENE")
        ids.add(match[1])
        label=literal(r"([^<>&]{1,32})",match[2])
        require(label not in labels,"BAD_SCENE")
        labels.add(label)
    for text in (manifest["title"],manifest["description"]):
        literal(r"([^<>]+)",text)


def check(path):
    require(path.stat().st_size<=16*1024**2,'LIMIT')
    with zipfile.ZipFile(io.BytesIO(path.read_bytes())) as z:
        items=z.infolist()
        require(len(items)<=128,'LIMIT')
        data={}
        total=0
        for i in items:
            p=i.filename
            parts=p.split('/')
            require(p==i.orig_filename and len(p)<=160 and len(parts)<=8 and
                    p not in data and all(re.fullmatch('[A-Za-z0-9_@-][A-Za-z0-9_@+ .-]*',s)
                    and not s.endswith(('.', ' ')) and not re.fullmatch('con|prn|aux|nul|com[1-9]|lpt[1-9]',s.split('.')[0].lower().rstrip())
                    for s in parts),'BAD_PATH')
            require(i.compress_type in (0,8) and not i.flag_bits & 9 and not i.extra
                    and stat.S_IFMT(i.external_attr>>16) in (0,stat.S_IFREG),'BAD_CONTAINER')
            total+=i.file_size
            require(total<=32*1024**2 and i.file_size<=min(8*1024**2,100*max(i.compress_size,1)),'LIMIT')
            data[p]=z.read(i)
        require('manifest.json' in data,'INVENTORY')
        raw=data.pop('manifest.json')
        require(len(raw)<=65536,'LIMIT')
        m=json.loads(raw.decode('utf8'),object_pairs_hook=distinct)
        require(isinstance(m,dict) and all(isinstance(m.get(k),str) and m[k]
                for k in ('format','profile')),'BAD_MANIFEST')
        profile=m['profile'] if m['profile'] in ('isolated-html-v1','web') else 'offline-web'
        if m['format']!='0.4':
            require(all(re.fullmatch('[a-z0-9][a-z0-9_.-]*',part) for name in data for part in name.split('/')),'BAD_PATH')
        else:
            names={n.lower() for n in data}
            require(len(names)==len(data) and 'manifest.json' not in names,'BAD_PATH')
            for n in names:
                require(n.rsplit('.',1)[-1] in 'html htm js mjs css json webmanifest png jpg jpeg gif avif ico svg webp woff2 woff ttf otf mp3 wav ogg m4a mp4 webm wasm txt csv vtt xml glb gltf bin'.split(),'BAD_MANIFEST')
                require(not any(n.startswith(other+'/') for other in names),'BAD_PATH')
        require(validator.is_valid(dict(m,format=m['format'] if m['format'] in ('0.2','0.3','0.4') else '0.1',profile=profile)),'BAD_MANIFEST')
        require(set(data)==set(m['files']) and m['entry'] in data,'INVENTORY')
        require(all(hashlib.sha256(v).hexdigest()==m['files'][p] for p,v in data.items()),'DIGEST')
        require(m['format'] in ('0.1','0.2','0.3','0.4') and m['profile']==profile,'UNSUPPORTED_PROFILE')
        if m['format']=='0.4':
            origins=m['permissions']['network']['origins']
            for origin in origins:
                authority=origin.split('://')[1]
                host,_,port=authority.partition(':')
                require(len(host)<=253 and host.split('.')[-1] not in ('local','localhost','internal','lan','home','arpa') and
                        (not port or (port!='443' and int(port)<=65535)) and not any(c.isspace() for c in origin),'BAD_MANIFEST')
        if 'publisher' in m:
            from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
            key,signature=map(bytes.fromhex,m['publisher'].split('.'))
            fields=[m[k] for k in ('format','profile','title','description','version','entry')]
            if m['format']=='0.4':
                fields.extend([str(len(origins)),*origins])
            for name,digest in sorted(m['files'].items()):
                fields.extend((name,digest))
            message=bytearray(b'IA publisher v1\0')
            for field in fields:
                encoded=field.encode('utf8')
                message.extend(len(encoded).to_bytes(4,'big')+encoded)
            Ed25519PublicKey.from_public_bytes(key).verify(signature,bytes(message))
        if profile=='isolated-html-v1': check_html(data,m)
if __name__=='__main__':
    for file in sys.argv[1:]:
        check(Path(file))
        print('Fixture checks passed',file)

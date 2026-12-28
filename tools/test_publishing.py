"""Non-executing author, publisher and thumbnail regression checks."""
import base64, json, os, struct, subprocess as sp, tempfile, zipfile, zlib
from pathlib import Path

bin_dir = Path(os.environ.get("IA_BIN", "target/debug")).resolve()
suffix = ".exe" if os.name == "nt" else ""
cli = bin_dir / ("iactl" + suffix)
reader = bin_dir / ("ia-reader" + suffix)

def call(*args, fail=False):
    p = sp.run([cli,*args],capture_output=True,timeout=25)
    assert (p.returncode != 0) == fail, (args,p.stderr)
    return p.stdout

def chunk(tag, data):
    return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data))

def png():
    raw = (b'\0'+bytes([23,45,67])*640)*400
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',640,400,8,2,0,0,0))
            +chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b''))

with tempfile.TemporaryDirectory() as work:
    root = Path(work)
    project = root/'demo'
    call('init',project)
    unsigned = Path(json.loads(call('build','--static',project))['path'])
    assert 'ia-preview.png' not in zipfile.ZipFile(unsigned).namelist()
    if os.getenv('IA_CAPTURE_TEST'):
        auto = Path(json.loads(call('build',project))['path'])
        assert zipfile.ZipFile(auto).read('ia-preview.png').startswith(b'\x89PNG')
    config=project/'.ia.json'
    model=json.loads(config.read_bytes())
    model['files'].append('ia-preview.png')
    config.write_text(json.dumps(model))
    image=project/'ia-preview.png'
    image.write_bytes(b'bad image')
    call('build','--static',project,fail=True)
    image.write_bytes(png())
    custom=Path(json.loads(call('build','--static',project))['path'])
    key=root/'test.ia-key'
    pin=call('keygen',key).decode().strip()
    call('keygen',key,fail=True)
    signed=root/'signed.ia'
    call('sign',custom,key,signed)
    call('verify',signed,pin)
    call('verify',signed,'0'*64,fail=True)
    call('verify',unsigned,pin,fail=True)
    call('sign',custom,key,signed,fail=True)
    scene=json.loads(sp.check_output([reader],input=signed.read_bytes()))
    assert scene['publisher']==pin
    assert base64.b64decode(scene['rgba']) == bytes([23,45,67,255])*640*400
    for field in ('title','publisher','files'):
        bad=root/'bad.ia'
        with zipfile.ZipFile(signed) as src,zipfile.ZipFile(bad,'w') as dst:
            for name in src.namelist():
                data=src.read(name)
                if name=='manifest.json':
                    m=json.loads(data)
                    if field=='title': m[field]='Replacement title'
                    elif field=='publisher': m[field]=m[field][:-1]+('1' if m[field][-1]=='0' else '0')
                    else:
                        import hashlib
                        m[field]['main.js']=hashlib.sha256(b'changed').hexdigest()
                    data=json.dumps(m).encode()
                if name=='main.js' and field=='files': data=b'changed'
                dst.writestr(name,data)
        call('validate',bad,fail=True)
    call('unpack',signed,root/'unpacked')
    assert (root/'unpacked/ia-preview.png').read_bytes()==png()
    if os.getenv('IA_TEST_FIXTURE'):
        Path(os.environ['IA_TEST_FIXTURE']).write_bytes(signed.read_bytes())
print('PASS embedded previews, signed inventory, publisher pins, tamper rejection and unpack')

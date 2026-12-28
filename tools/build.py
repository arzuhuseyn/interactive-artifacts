"""Rebuild sample files from the trusted sample source directories only."""
from check import *
def write(path,m,payload):
    with zipfile.ZipFile(path,'w') as z:
        for name,value in sorted(dict(payload,**{'manifest.json':json.dumps(m,indent=2,sort_keys=True).encode()}).items()):
            info=zipfile.ZipInfo(name)
            info.create_system=3
            info.external_attr=0o100644<<16
            z.writestr(info,value)
def sample(slug,title,desc,output):
    src=R/'fixtures'/slug
    payload={n:(src/n).read_bytes() for n in ('main.js','style.css','index.html')}
    m=dict(format='0.1',profile='offline-web',version='1.0.0',title=title,description=desc,
           entry='index.html',permissions=dict(network=False,storage=False),
           files={n:hashlib.sha256(b).hexdigest() for n,b in payload.items()})
    dest=output/(slug+'.ia')
    dest.parent.mkdir(exist_ok=True)
    write(dest,m,payload)
    check(dest)
    print(dest.name,hashlib.sha256(dest.read_bytes()).hexdigest())
    return dest
def build(output):
    sample('gravity','Gravity lab','Explore surface gravity at constant mass.',output)
    sample('capacity','Capacity desk','Estimate daily transfer for uncached launches.',output)

if __name__=='__main__':
    build(R/'.build')

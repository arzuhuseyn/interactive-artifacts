"""Generate disposable signed revisions. No user artifact or profile is opened."""
import json
from pathlib import Path
import subprocess as sp
import sys
import tempfile

cli=Path('target/debug/iactl').resolve()
reader=cli.with_name('ia-reader')

def run(*args, **kwargs):
    return sp.check_output([cli,*args], **kwargs)

def identity(archive):
    packet=run('--lab-assets',input=archive.read_bytes())
    size=int.from_bytes(packet[:4],'big')
    return json.loads(packet[4:4+size])

with tempfile.TemporaryDirectory() as work:
    root=Path(work)
    project=root/'test'
    run('init',project)
    config=json.loads((project/'.ia.json').read_text())
    config['files'].append('ia-project.json')
    (project/'.ia.json').write_text(json.dumps(config))
    (project/'index.html').write_text('<link rel="stylesheet" href="style.css"><canvas></canvas><script src="main.js"></script>')
    (project/'style.css').write_text('body{margin:0}canvas{width:100vw;height:100vh;display:block}')
    (project/'main.js').write_text("""
const db=indexedDB.open('check',1);
db.onupgradeneeded=()=>db.result.createObjectStore('kv');
db.onsuccess=()=>{
  const tx=db.result.transaction('kv','readwrite');
  const store=tx.objectStore('kv'), before=store.get('v');
  store.put('seen','v');
  tx.oncomplete=()=>{
    const seen=localStorage.getItem('value');
    const correct=(before.result??null)===seen && sessionStorage.getItem('k')===null;
    localStorage.setItem('value','seen');
    sessionStorage.setItem('k','yes');
    const ctx=document.querySelector('canvas').getContext('2d');
    ctx.fillStyle=correct?(seen?'#cc3311':'#33cc11'):'#1111ff';
    ctx.fillRect(0,0,300,150);
  };
};
""")
    keys=[root/'a.ia-key',root/'b.ia-key']
    for key in keys: run('keygen',key)
    def revision(name,project_id,key):
        (project/'ia-project.json').write_text(json.dumps({'id':project_id}))
        config['version']='1.0.'+str(len(list(root.glob('*.ia'))))
        (project/'.ia.json').write_text(json.dumps(config))
        run('pack',project)
        unsigned=root/'test.ia'
        before=identity(unsigned)
        assert before['storageID']==before['packageID']
        target=root/(name+'.ia')
        run('sign',unsigned,key,target)
        unsigned.unlink()
        signed=identity(target)
        model=json.loads(sp.check_output([reader],input=target.read_bytes()))
        if project_id=='invalid id':
            assert signed['storageID']==signed['packageID'] and 'project' not in model
        else:
            assert model['project']==project_id
        if len(sys.argv)>1:
            (Path(sys.argv[1])/target.name).write_bytes(target.read_bytes())
        return signed

    a=revision('first','studio.one',keys[0])
    b=revision('second','studio.one',keys[0])
    assert a['packageID']!=b['packageID'] and a['storageID']==b['storageID']
    assert revision('other','studio.two',keys[0])['storageID']!=a['storageID']
    assert revision('foreign','studio.one',keys[1])['storageID']!=a['storageID']
    revision('invalid','invalid id',keys[0])
    config['profile']='web'
    web=revision('online','studio.one',keys[0])
    assert web['storageID']!=a['storageID']
    assert revision('online-update','studio.one',keys[0])['storageID']==web['storageID']
    print('PASS storage identity by verified file or publisher and project')

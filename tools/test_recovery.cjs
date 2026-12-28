'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {seal,unseal,validate,vault}=require('../chromium/recovery.cjs');
const wire=require('../chromium/wire.cjs');

async function test(root){
  const key='test passphrase 01',scope='offline test';
  const raw=Buffer.from(JSON.stringify([['clear','private content'],['__proto__','🔒'],['test','x'.repeat(1400000)]]));
  const file=await seal(raw,key,scope);
  assert(!file.includes('private content'));
  assert.deepEqual(await unseal(file,key,scope),raw);
  await assert.rejects(unseal(file,key,'connected test'));
  await assert.rejects(unseal(file,'wrong passphrase',scope));
  const damaged=Buffer.from(file);
  damaged[54]^=1;
  await assert.rejects(unseal(damaged,key,scope));
  await assert.rejects(unseal(file.subarray(0,51),key,scope));
  for(const item of [{},[1],[['a',1]],[['a','b'],['a','c']]])
    assert.throws(()=>validate(Buffer.from(JSON.stringify(item))));
  const store=vault(root,scope);
  store.save(raw);
  const point=store.list()[0];
  assert.deepEqual(vault(root,scope).read(point.id),raw);
  assert.throws(()=>vault(root,'other').read(point.id));
  assert.throws(()=>store.read('../key'));
  assert.equal(fs.statSync(path.join(root,'key')).mode&0o777,0o600);
  store.save(Buffer.from('[]'));
  assert.deepEqual(store.list(),[point]);
  const write=fs.writeFileSync;
  try{
    fs.writeFileSync=(name,...args)=>{
      if(path.dirname(name)===root)throw Error('Disk full');
      return write(name,...args);
    };
    assert.throws(()=>store.save(Buffer.from('[["a","b"]]')),/Disk full/);
  }finally{fs.writeFileSync=write;}
  assert.deepEqual(store.read(point.id),raw);
  store.save(raw,true);
  store.save(Buffer.from('[["a","b"]]'),true);
  assert.equal(store.list().filter(p=>p.undo).length,1);
  fs.writeFileSync(path.join(root,point.id),damaged);
  assert.throws(()=>store.read(point.id));
  const now=Date.now;
  try{
    let t=now();
    Date.now=()=>t;
    for(let i=0;i<8;i++){
      t+=650000;
      store.save(Buffer.from(JSON.stringify([['step',String(i)]])));
    }
    const autos=store.list().filter(p=>!p.undo);
    assert.deepEqual(autos.map(p=>validate(store.read(p.id))[0][1]),['7','6','5']);
    assert.equal(store.list().filter(p=>p.undo).length,1);
  }finally{Date.now=now;}
  store.clear();
  assert.deepEqual(store.list(),[]);
  const commands=[];
  const receive=wire((e,bytes)=>commands.push([e,bytes]));
  const header=Buffer.from(JSON.stringify({type:'backup',action:'import',length:file.length})+'\n');
  receive(header.subarray(0,4));receive(Buffer.concat([header.subarray(4),file.subarray(0,15)]));
  receive(Buffer.concat([file.subarray(15),Buffer.from('{"type":"stop"}\n')]));
  assert.deepEqual(commands[0][1],file);
  assert.equal(commands[1][0].type,'stop');
  assert.throws(()=>receive(Buffer.from('{"type":"backup","action":"import","length":999999999}\n')));
  console.log('PASS recovery encryption, wrong password, identity, tamper, disk full, rotation, undo, reset and split imports');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'ia-recovery-'));
test(root).finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1;});

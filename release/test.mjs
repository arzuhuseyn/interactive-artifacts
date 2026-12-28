import {generate,publish,update,rollback} from './feed.mjs';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const root=mkdtempSync(join(tmpdir(),'ia-rehearsal-'));
const keys=join(root,'keys'),feed=join(root,'feed'),dir=join(root,'app');
const key=join(keys,'test.ia-key'),pub=join(keys,'public.pem');
const check=()=>update(feed,dir,pub);
try {
  generate(keys);
  const bad=join(root,'bad.zip');
  writeFileSync(bad,'bad');
  publish(feed,bad,1,key,'wrong-platform');
  assert.throws(check,/wrong platform/);
  publish(feed,bad,1,key);
  const path=join(feed,'latest.json');
  const signed=JSON.parse(readFileSync(path));
  writeFileSync(path,JSON.stringify({...signed,payload:signed.payload+' '}));
  assert.throws(check,/signature/);
  writeFileSync(path,JSON.stringify(signed));
  writeFileSync(join(feed,JSON.parse(signed.payload).digest+'.zip'),'changed');
  assert.throws(check,/integrity/);
  console.log('PASS invalid signatures, changed archives and wrong platforms');
  const archive=process.argv[2];
  if(archive){
    publish(feed,archive,2,key);
    const original=check();
    assert.equal(check(),'No newer release');
    publish(feed,bad,3,key);
    assert.throws(check);
    assert.equal(JSON.parse(readFileSync(join(dir,'active.json'))).highest,2);
    publish(feed,archive,4,key);
    assert.notEqual(check(),original);
    assert.equal(rollback(dir),original);
    assert.equal(check(),'No newer release');
    publish(feed,archive,2,key);
    assert.equal(check(),'No newer release');
    console.log('PASS install, failed extraction, promotion, rollback and replay protection');
  }
} finally {rmSync(root,{recursive:true,force:true});}

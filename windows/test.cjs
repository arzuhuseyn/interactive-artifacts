'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {review,snapshot}=require('./player.cjs');
const dir=process.env.IA_BIN||'target/debug';
const reader=path.resolve(dir,process.platform==='win32'?'ia-reader.exe':'ia-reader');
const bytes=fs.readFileSync('examples/bloom.ia');
assert.equal(review(bytes,reader).title,'Bloom');
assert.throws(()=>review(bytes.subarray(0,40),reader));
assert.throws(()=>snapshot('\\\\server\\file.ia'));
if(process.platform==='win32'){
  assert.deepEqual(snapshot(path.resolve('examples/bloom.ia')),bytes);
  const resources=path.resolve('.build/windows/IA Player/resources');
  assert.equal(review(bytes,path.join(resources,'helpers/ia-reader.exe')).title,'Bloom');
}
console.log('PASS Windows review adapter, verified snapshot and invalid input');
const {reviewText,chooseSites}=require('./player.cjs');
const forms=review(fs.readFileSync('fixtures/forms.ia'),reader);
assert.match(reviewText(forms),/Camera or microphone/);
assert.match(reviewText(forms),/File selection/);
const connected=review(fs.readFileSync('fixtures/connected.ia'),reader);
const choose=(...answers)=>chooseSites(connected,{showMessageBox:async()=>({response:answers.shift()})});
(async()=>{
  assert.equal((await choose(0)).grants.size,0);
  assert.equal((await choose(1)).ask,true);
  assert.equal(await choose(3),null);
  const allow=await choose(2,0,1,0);
  assert.deepEqual([...allow.grants],['origin.data https://iafiles.com']);
  assert.equal(allow.ask,false);
  console.log('PASS Windows initial permission choices and data-only grant');
})().catch(err=>{console.error(err);process.exitCode=1});

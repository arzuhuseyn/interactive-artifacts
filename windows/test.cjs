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

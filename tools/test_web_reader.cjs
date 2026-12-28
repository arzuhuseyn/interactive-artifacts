'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const wasm=new WebAssembly.Module(fs.readFileSync('.build/site/reader.wasm'));
assert.deepEqual(WebAssembly.Module.imports(wasm),[]);
function inspect(data){
  const {allocate,inspect,memory}=new WebAssembly.Instance(wasm).exports;
  const ptr=allocate(data.length);
  assert(ptr);
  new Uint8Array(memory.buffer,ptr,data.length).set(data);
  const at=inspect();
  const length=new DataView(memory.buffer).getUint32(at,true);
  const report=JSON.parse(Buffer.from(memory.buffer,at+4,length).toString());
  if(report.error)return report;
  const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
  assert.equal(report.id,digest(data));
  assert.equal(Object.keys(report.manifest.files).length,report.inventory.length);
  for(const [name,start,len] of report.inventory)
    assert.equal(digest(Buffer.from(memory.buffer,start,len)),report.manifest.files[name]);
  return report;
}
for(const name of fs.readdirSync('examples').filter(x=>x.endsWith('.ia'))){
  const bytes=fs.readFileSync('examples/'+name);
  assert.equal(inspect(bytes).manifest.profile,'offline-web');
  bytes[Math.floor(bytes.length/2)]^=1;
  assert(inspect(bytes).error);
}
assert.equal(inspect(fs.readFileSync('fixtures/score.ia')).error,'UNSUPPORTED_PROFILE');
assert(inspect(Buffer.from('invalid')).error);
assert.equal(new WebAssembly.Instance(wasm).exports.allocate(16*1024*1024+1),0);
console.log('PASS WebAssembly reader, all gallery payloads, size, profile and corruption checks');
const web=inspect(fs.readFileSync('fixtures/public-site.ia'));
assert.equal(web.manifest.profile,'web');
assert.deepEqual(web.manifest.permissions.network.origins,['https://api.example.org','wss://updates.example.org:8443']);

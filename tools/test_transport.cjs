'use strict';
const assert=require('node:assert/strict');
const range=require('../chromium/range.cjs');
const receiver=require('../chromium/wire.cjs');
const file=Buffer.from('0123456789');
for(const [header,expected] of [[null,'0123456789'],['bytes=2-5','2345'],['bytes=-3','789'],['bytes=8-','89'],['bytes=8-30','89']]){
  const result=range(file,header);
  assert.equal(result.status,header ? 206 : 200);
  assert.equal(result.body.toString(),expected);
  assert.equal(Number(result.headers['Content-Length']),expected.length);
}
for(const header of ['bytes=-','bytes=10-','bytes=3-1','bytes=0-1,4-5','bytes=-0','bogus'])
  assert.equal(range(file,header).status,416);
const line=length=>Buffer.from(JSON.stringify({type:'start',length,id:1,digest:'a'.repeat(64)})+'\n');
const max=16*1024*1024;
for(const length of [0,-1,1.5,max+1]) assert.throws(()=>receiver(()=>{})(line(length)));
const data=Buffer.alloc(max,10);
const events=[];
const receive=receiver((event,bytes)=>{
  if(event.type==='start') assert.deepEqual(bytes,data);
  events.push(event.type);
});
for(const n of line(max)) receive(Buffer.from([n]));
for(let i=0;i<max-65536;i+=65536) receive(data.subarray(i,i+65536));
assert.equal(events.length,0);
receive(Buffer.concat([data.subarray(max-65536),Buffer.from('{"type":"stop"}\n')]));
assert.deepEqual(events,['start','stop']);
console.log('PASS byte ranges and fragmented 16 MiB binary transfer');

'use strict';
const assert=require('node:assert/strict');
const {Access,resolvePublic,destination,publicIPv4}=require('../chromium/network.cjs');

async function test(){
  for(const url of ['http://example.org','ws://example.org','https://user@example.org','https://localhost',
    'https://127.1','https://[::1]','https://intranet.home','https://test.local','https://2130706433',
    'file:///etc','https://site.test:0','https://a.internal','https://example.org.'])
    assert.equal(destination(url),undefined,url);
  for(const ip of ['::1','0.0.0.0','10.20.30.40','100.85.0.1','127.2.3.4','169.254.169.254',
    '172.31.0.1','192.0.0.1','192.168.10.1','198.19.1.1','203.0.113.1','224.0.0.1','255.255.255.255'])
    assert(!publicIPv4(ip),ip);
  const domain='api.example.org';
  const address='93.184.216.34';
  await assert.rejects(resolvePublic(domain,async()=>[{address},{address:'10.0.0.1'}]));
  assert.equal(await resolvePublic(domain,async name=>{
    assert.equal(name,domain+'.');
    return [{address}];
  }),address);
  const prompts=[];
  const gate=new Access(async(op,origin)=>{
    prompts.push([op,origin]);
    return origin==='https://api.example.org' && op==='origin.data';
  });
  const request=(url,resourceType='xhr')=>gate.check({url,resourceType});
  const base='https://api.example.org';
  assert(!await request(base,'mainFrame'));
  assert(!await request('http://'+domain));
  assert.equal(prompts.length,0);
  assert.deepEqual(await Promise.all([request(base),request(base+'/path','image')]),[true,true]);
  assert.equal(prompts.length,1);
  assert(!await request(base,'script'));
  assert(!await request(base,'subFrame'));
  assert(!await request(base+':8443'));
  assert(!await request('https://redirect.example.org'));
  assert(!await request('wss://api.example.org','webSocket'));
  assert.equal(prompts.length,5);
  assert.deepEqual([...gate.allowed.keys()],[domain+':443']);
  gate.close();
  assert(!await request(base));
  assert.equal(gate.allowed.size,0);
  console.log('PASS origin approval, external code, redirects, port, WSS, DNS filtering and revocation');
}
test().catch(error=>{console.error(error);process.exitCode=1;});

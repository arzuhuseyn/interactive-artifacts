'use strict';
const assert=require('node:assert/strict');
const {Access,bindFeeds,resolvePublic,destination,publicIPv4}=require('../chromium/network.cjs');

async function test(){
  const verification=new Access(async()=>false,true);
  const embed={url:'https://www.youtube-nocookie.com/embed/abcdefghijk?start=50'};
  const scriptRequest={frame:embed,url:'https://www.google.com/js/th/test.js',resourceType:'script',method:'GET'};
  const dataRequest={frame:embed,url:'https://jnn-pa.googleapis.com/rpc',resourceType:'xhr',method:'POST'};
  for(const req of [scriptRequest,dataRequest]){
    assert.equal(await new Access(async()=>false).check(req),false);
    assert.equal(await verification.check(req),true);
    for(const url of ['ia-lab://test/','https://www.youtube.com/watch','https://www.youtube.com.example.org/embed/abcdefghijk']){
      assert.equal(await verification.check({...req,frame:{url}}),false);
    }
    for(const change of [{frame:null},{resourceType:'image'},{method:'PUT'},{url:req.url.replace('.com/', '.com:8080/')}])
      assert.equal(await verification.check({...req,...change}),false);
    assert.equal(await verification.check({...req,frame:{url:'https://www.youtube.com/embed/abcdefghijk'}}),true);
  }
  assert.equal(await verification.check({...scriptRequest,url:'https://www.google.com/other.js'}),false);
  assert.equal(await verification.check({...dataRequest,method:'OPTIONS'}),true);
  verification.close();
  assert.equal(await verification.check(scriptRequest),false);
  console.log('PASS YouTube verification opt-in, frame and request restrictions, revocation');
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
  const view=new (require('node:events').EventEmitter)();
  let invoke, calls=0;
  view.mainFrame={url:'ia-lab://test/index.html'};
  view.ipc={handle(name,fn){assert.equal(name,'ia:youtube-feed');invoke=fn;}};
  const frame={senderFrame:view.mainFrame};
  const id='UC'+'a'.repeat(22);
  let body='<feed/>', type='text/xml';
  const partition={async fetch(url,options){
    calls++;
    assert.equal(url,'https://www.youtube.com/feeds/videos.xml?channel_id='+id);
    assert.equal(options.redirect,'error');
    return new Response(body,{headers:{'Content-Type':type}});
  }};
  bindFeeds(view,partition,new Access(async()=>false),'ia-lab://test/');
  assert.equal(await invoke(frame,id),null);
  const approved=new Access(async(op,url)=>op==='origin.data'&&url==='https://www.youtube.com');
  bindFeeds(view,partition,approved,'ia-lab://test/');
  assert.equal(await invoke({senderFrame:{...view.mainFrame}},id),null);
  for(const input of [id+'#',id+'?q=x',{},'https://example.org'])assert.equal(await invoke(frame,input),null);
  assert.equal(calls,0);
  assert.equal(await invoke(frame,id),body);
  type='text/html';
  assert.equal(await invoke(frame,id),null);
  type='application/atom+xml';
  body='x'.repeat(262145);
  assert.equal(await invoke(frame,id),null);
  approved.close();
  assert.equal(await invoke(frame,id),null);
  assert.equal(calls,3);
  console.log('PASS channel feeds, origin consent, frame isolation, XML limits and revocation');
  console.log('PASS origin approval, external code, redirects, port, WSS, DNS filtering and revocation');
}
test().catch(error=>{console.error(error);process.exitCode=1;});

'use strict';
// Trusted main process only. The renderer never receives the proxy password,
// a raw socket, a DNS result or a way to answer a permission prompt.
const http=require('node:http');
const net=require('node:net');
const dns=require('node:dns').promises;
const {randomUUID}=require('node:crypto');

function destination(raw) {
  let url;
  try { url=new URL(raw); } catch { return; }
  const host=url.hostname;
  if(!['https:','wss:'].includes(url.protocol)||url.username||url.password||url.port==='0'||
    net.isIP(host)||host.length>253||!host.includes('.')||!/[.][a-z][^.]*$/.test(host)||
    /[.](local|localhost|internal|lan|home|arpa|onion)$/.test(host)||
    host.split('.').some(s=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/.test(s)))return;
  return {origin:url.origin,authority:host+':'+(url.port||443),host,port:Number(url.port||443)};
}

function publicIPv4(ip) {
  if(!net.isIPv4(ip))return false;
  const [a,b,c]=ip.split('.').map(Number);
  return a!==0 && a!==10 && a!==127 && a<224 &&
    !(a===100 && b>=64 && b<=127) && !(a===169 && b===254) &&
    !(a===172 && b>=16 && b<=31) &&
    !(a===192 && (b===168 || (b===0 && (c===0||c===2)) || (b===88&&c===99))) &&
    !(a===198 && (b===18 || b===19 || (b===51 && c===100))) &&
    !(a===203 && b===0 && c===113);
}
async function resolvePublic(host, lookup=dns.lookup) {
  const values=await lookup(host+'.',{family:4,all:true});
  if(!values.length || values.some(v=>!publicIPv4(v.address)))throw Error('Non-public destination');
  return values[0].address;
}

// This optional grant belongs to the provider frame. Never put it in the
// general origin answer cache, where the artifact itself could reuse it.
function youtubeDependency(request,target) {
  try {
    const source=new URL(request.frame.url);
    if(!['https://www.youtube-nocookie.com','https://www.youtube.com'].includes(source.origin) ||
       !/^\/embed\/[\w-]{11}$/.test(source.pathname))return false;
    if(target.origin==='https://www.google.com')
      return request.resourceType==='script' && request.method==='GET' &&
        new URL(request.url).pathname.startsWith('/js/th/');
    return target.origin==='https://jnn-pa.googleapis.com' &&
      request.resourceType==='xhr' && ['OPTIONS','POST'].includes(request.method);
  } catch { return false; }
}

class Access {
  constructor(prompt,youtubeSupport=false) {
    this.youtubeSupport=youtubeSupport===true;
    this.prompt=prompt;
    this.answers=new Map();
    this.allowed=new Map();
    this.tail=Promise.resolve();
    this.closed=false;
  }
  async check(request) {
    const target=destination(request.url);
    if(this.closed || !target || request.resourceType==='mainFrame')return false;
    if(this.youtubeSupport && youtubeDependency(request,target)){
      this.allowed.set(target.authority,target);
      return true;
    }
    const operation=['xhr','image','media','font','webSocket','ping'].includes(request.resourceType) || feedRequest(request)
      ? 'origin.data':'origin.code';
    const key=operation+' '+target.origin;
    if(!this.answers.has(key)){
      if(this.answers.size>=64)return false;
      const ask=async()=>{
        if(this.closed)return false;
        this.waiting=true;
        let result;
        try { result=await this.prompt(operation,target.origin); }
        finally { this.waiting=false; }
        if(result==='offline')this.close();
        if(result!==true||this.closed)return false;
        this.allowed.set(target.authority,target);
        return true;
      };
      this.tail=this.tail.then(ask).catch(()=>false);
      this.answers.set(key,this.tail);
    }
    const answer=await this.answers.get(key);
    return answer && !this.closed;
  }
  close(){
    this.closed=true;
    this.allowed.clear();
    this.disconnect?.();
  }
}

async function connect(partition,access,app) {
  const realm=randomUUID(), secret=randomUUID();
  const auth='Basic '+Buffer.from('ia:'+secret).toString('base64');
  const sockets=new Set();
  const server=http.createServer({maxHeaderSize:8192},(_req,res)=>res.writeHead(403).end());
  server.maxConnections=96;
  server.on('connection',client=>{
    sockets.add(client);
    client.on('close',()=>sockets.delete(client));
    client.on('error',()=>client.destroy());
    client.setTimeout(120000,()=>client.destroy());
  });
  server.on('connect',async(req,client,head)=>{
    if(req.headers['proxy-authorization']!==auth){
      client.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="'+realm+'"\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      return;
    }
    const target=access.allowed.get(req.url);
    if(!target)return client.destroy();
    try {
      // Only dial the address we validated. Chromium handles TLS and CORS.
      const host=await resolvePublic(target.host);
      if(client.destroyed || access.closed)return client.destroy();
      const remote=net.connect({host,port:target.port,family:4},()=>{
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if(head.length)remote.write(head);
        remote.pipe(client);
        client.pipe(remote);
      });
      client.once('close',()=>remote.destroy());
      remote.on('error',()=>client.destroy());
      remote.on('close',()=>client.destroy());
    }catch{client.destroy();}
  });
  await new Promise((resolve,reject)=>{
    server.once('error',reject);
    server.listen(0,'127.0.0.1',resolve);
  });
  const {port}=server.address();
  function login(event,_contents,_request,info,callback){
    event.preventDefault();
    if(info.isProxy && info.host==='127.0.0.1' && info.port===port && info.realm===realm && !access.closed)
      callback('ia',secret);
    else callback();
  }
  app.on('login',login);
  access.disconnect=()=>{
    app.removeListener('login',login);
    server.close();
    for(const client of sockets)client.destroy();
    partition.closeAllConnections().catch(()=>{});
  };
  if(access.closed)return access.disconnect();
  await partition.setProxy({mode:'fixed_servers',proxyRules:'http://127.0.0.1:'+port,proxyBypassRules:'<-loopback>'});
  // Some Chromium subresources suppress authentication UI. Prime only the
  // proxy auth cache using an unroutable, locally terminated CONNECT.
  if(access.closed)return;
  const probe='https://ia-proxy.invalid/';
  partition.webRequest.onBeforeRequest((request,done)=>done({cancel:request.url!==probe}));
  await new Promise(resolve=>{
    const req=require('electron').net.request({url:probe,session:partition,credentials:'include'});
    req.on('login',(info,callback)=>login({preventDefault(){}},null,null,info,callback));
    req.on('response',response=>{response.resume();resolve()});
    req.on('error',resolve);
    req.end();
  });
  partition.webRequest.onBeforeSendHeaders((details,done)=>{
    const headers=details.requestHeaders;
    for(const key of Object.keys(headers))if(/^(cookie|referer)$/i.test(key))delete headers[key];
    if(details.resourceType==='subFrame' && /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//.test(details.url))
      headers.Referer='https://iafiles.com/';
    done({requestHeaders:headers});
  });
  partition.webRequest.onHeadersReceived((details,done)=>{
    const headers=details.responseHeaders||{};
    for(const key of Object.keys(headers))if(/^(set-cookie2?|alt-svc|report-to|nel|link|clear-site-data)$/i.test(key))delete headers[key];
    done({responseHeaders:headers});
  });
}
module.exports={destination,publicIPv4,resolvePublic,Access,connect};

// A narrow reader for public Atom feeds. No arbitrary URL, redirects or
// credentials from the calling page. Use the same partition and proxy as media.
const feedPrefix='https://www.youtube.com/feeds/videos.xml?channel_id=';
const channelID=id=>typeof id==='string' && /^UC[A-Za-z0-9_-]{22}$/.test(id);
function feedRequest(request){
  return request.resourceType==='other' && request.method==='GET' &&
    request.url.startsWith(feedPrefix) && channelID(request.url.slice(feedPrefix.length));
}
function bindFeeds(contents,partition,access,base){
  let active=0, recent=[];
  contents.ipc.handle('ia:youtube-feed',async(event,id)=>{
    const frame=event.senderFrame;
    if(!frame || frame!==contents.mainFrame || !frame.url.startsWith(base) ||
       !channelID(id) || active>=4 || access.closed)return null;
    const now=Date.now();
    recent=recent.filter(t=>now-t<60000);
    if(recent.length>=48)return null;
    recent.push(now);
    active++;
    const url=feedPrefix+id;
    const controller=new AbortController();
    const cancel=()=>controller.abort();
    const timeout=setTimeout(cancel,12000);
    contents.once('destroyed',cancel);
    try {
      if(!await access.check({url,resourceType:'xhr'}) || controller.signal.aborted)return null;
      const response=await partition.fetch(url,{redirect:'error',cache:'no-store',signal:controller.signal});
      if(!response.ok || response.redirected || (response.url && response.url!==url) || !/^(text\/xml|application\/(atom\+)?xml)(;|$)/i.test(response.headers.get('content-type')||''))return null;
      let bytes=0;
      const chunks=[];
      for await(const part of response.body){
        bytes+=part.byteLength;
        if(bytes>262144)return null;
        chunks.push(part);
      }
      return access.closed ? null : Buffer.concat(chunks).toString('utf8');
    }catch{return null;}
    finally{
      clearTimeout(timeout);
      contents.removeListener('destroyed',cancel);
      cancel();
      active--;
    }
  });
}
module.exports.bindFeeds=bindFeeds;

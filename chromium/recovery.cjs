'use strict';
// Trusted process only. No bridge from page JavaScript to backup operations.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const derive=require('node:util').promisify(crypto.scrypt);
const max=12*1024*1024;
const magic=Buffer.from('IABACK01');
const requireThat=ok=>{if(!ok)throw Error('Invalid recovery data');};

async function deriveKey(password,salt){
  requireThat(typeof password==='string' && password.length>=12 && password.length<=1024);
  return derive(password.normalize('NFC'),salt,32,{N:131072,r:8,p:1,maxmem:192*1024*1024});
}
function encrypt(data,key,scope,salt){
  const iv=crypto.randomBytes(12);
  const cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(scope));
  return Buffer.concat([magic,salt,iv,cipher.update(data),cipher.final(),cipher.getAuthTag()]);
}
function decrypt(file,key,scope){
  requireThat(file.length>52 && file.length<=max && file.subarray(0,8).equals(magic));
  const cipher=crypto.createDecipheriv('aes-256-gcm',key,file.subarray(24,36));
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(file.subarray(-16));
  return Buffer.concat([cipher.update(file.subarray(36,-16)),cipher.final()]);
}
async function seal(data,password,scope){
  const salt=crypto.randomBytes(16), key=await deriveKey(password,salt);
  try{return encrypt(data,key,scope,salt);}finally{key.fill(0);}
}
async function unseal(file,password,scope){
  requireThat(file.length>52 && file.length<=max && file.subarray(0,8).equals(magic));
  const key=await deriveKey(password,file.subarray(8,24));
  try{return decrypt(file,key,scope);}finally{key.fill(0);}
}
function validate(raw){
  requireThat(raw.length<=max-52);
  const entries=JSON.parse(raw.toString('utf8'));
  requireThat(Array.isArray(entries)&&entries.length<=100000);
  const seen=new Set();
  for(const entry of entries){
    requireThat(Array.isArray(entry)&&entry.length===2&&entry.every(s=>typeof s==='string')&&!seen.has(entry[0]));
    seen.add(entry[0]);
  }
  return entries;
}
function atomic(root,name,data){
  const tmp=path.join(root,'.pending-'+crypto.randomUUID());
  try{
    fs.writeFileSync(tmp,data,{mode:0o600,flag:'wx',flush:true});
    fs.renameSync(tmp,path.join(root,name));
    const fd=fs.openSync(root,'r');
    try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  }finally{fs.rmSync(tmp,{force:true});}
}
function vault(root,scope){
  const filename=name=>path.join(root,name);
  function list(){
    if(!fs.existsSync(root))return [];
    return fs.readdirSync(root).filter(n=>/^(auto|undo)-\d{13}-[a-f0-9-]{36}$/.test(n))
      .map(id=>({id,time:Number(id.split('-')[1]),undo:id.startsWith('undo')})).sort((a,b)=>b.time-a.time);
  }
  function key(create){
    const file=filename('key');
    if(create&&!fs.existsSync(file)){
      requireThat(!list().length);
      atomic(root,'key',crypto.randomBytes(32));
    }
    const value=fs.readFileSync(file);
    requireThat(value.length===32);
    return value;
  }
  function read(id){
    requireThat(list().some(x=>x.id===id)&&fs.statSync(filename(id)).size<=max);
    const raw=decrypt(fs.readFileSync(filename(id)),key(false),scope);
    validate(raw);
    return raw;
  }
  function save(raw,undo=false){
    if(!validate(raw).length&&!undo)return;
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    const previous=list().filter(v=>v.undo===undo);
    if(!undo&&previous.length){
      try{if(read(previous[0].id).equals(raw))return;}catch{/* Preserve other versions. */}
    }
    const time=Date.now();
    const id=(undo?'undo-':'auto-')+time+'-'+crypto.randomUUID();
    atomic(root,id,encrypt(raw,key(true),scope,crypto.randomBytes(16)));
    // Keep an undo point and three generations, coalescing frequent autosaves.
    if(!undo&&previous.length>1 && Math.floor(previous[1].time/600000)===Math.floor(time/600000))
      fs.unlinkSync(filename(previous.shift().id));
    for(const entry of previous.slice(undo?0:2))fs.unlinkSync(filename(entry.id));
  }
  return {list,read,save,clear:()=>fs.rmSync(root,{recursive:true,force:true})};
}
module.exports={vault,validate,seal,unseal,max};

// These functions run in an isolated world on the package origin. Use
// prototype calls even when the artifact stores a key named "clear".
function snapshot(){
  const s=localStorage, entries=[];
  for(let i=0;i<s.length;i++){
    const k=Storage.prototype.key.call(s,i);
    entries.push([k,Storage.prototype.getItem.call(s,k)]);
  }
  return JSON.stringify(entries);
}
function replace(entries){
  Storage.prototype.clear.call(localStorage);
  for(const [k,v] of entries)Storage.prototype.setItem.call(localStorage,k,v);
}
function manage({view,partition,base,online,root,entry,blank,reply}){
  const scope='IA localStorage v1 '+(online?'connected ':'offline ')+base;
  const store=vault(root,scope);
  let busy=false,closed=false,last,problem=false;
  const live=()=>!closed&&!view.isDestroyed();
  const report=msg=>{if(live())reply({type:'backup',...msg});};
  async function run(fn,arg){
    requireThat(live()&&view.getURL().startsWith(base));
    const code='('+fn.toString()+')('+(arg===undefined?'':JSON.stringify(arg))+')';
    return view.executeJavaScriptInIsolatedWorld(997,[{code}]);
  }
  async function capture(){
    const data=Buffer.from(await run(snapshot));
    requireThat(live());
    validate(data);
    partition.flushStorageData();
    return data;
  }
  async function auto(){
    if(!live()||busy||!view.getURL().startsWith(base))return;
    busy=true;
    try{
      const data=await capture();
      const hash=crypto.createHash('sha256').update(data).digest('hex');
      if(last!==hash){store.save(data);last=hash;}
      if(problem)report({warning:false});
      problem=false;
    }catch{problem=true;report({warning:true});}
    finally{busy=false;}
  }
  async function restore(raw){
    const entries=validate(raw);
    requireThat(live());
    // Unload the artifact before replacement so its pagehide handler cannot
    // write stale data over the restored values.
    await view.loadURL(blank);
    requireThat(live()&&view.getURL()===blank);
    try{
      const current=await capture();
      store.save(current,true);
      try{
        await run(replace,entries);
        const actual=new Map(validate(await capture()));
        requireThat(actual.size===entries.length&&entries.every(([k,v])=>actual.get(k)===v));
        last=undefined;
      }catch(error){
        await run(replace,validate(current));
        partition.flushStorageData();
        throw error;
      }
    }finally{
      if(live()){
        await view.loadURL(base+entry);
        if(live())view.navigationHistory.clear();
      }
    }
  }
  async function command(e,bytes){
    if(busy){report({error:'A save is in progress. Try again.'});return;}
    busy=true;
    try{
      if(e.action==='export'){
        const data=await capture();
        requireThat(validate(data).length);
        const file=await seal(data,e.password,scope);
        for(let i=0;i<file.length;i+=750000)report({chunk:file.subarray(i,i+750000).toString('base64')});
        report({exported:true});
      }else if(e.action==='import'){
        await restore(await unseal(bytes,e.password,scope));
      }else if(e.action==='recover'){
        await restore(store.read(e.point));
      }else requireThat(e.action==='list');
      report({points:store.list(),done:e.action});
    }catch{
      report({error:e.action==='import'?'Could not restore. Check the password, file, artifact and playback mode.':
        e.action==='export'?'No saved localStorage data or backup unavailable.':'Recovery unavailable. Check storage space and try again.'});
    }finally{busy=false;}
  }
  const first=setTimeout(auto,2000);
  const timer=setInterval(auto,15000);
  const loaded=()=>{if(!busy)void auto();};
  view.on('did-finish-load',loaded);
  view.once('destroyed',()=>{closed=true;clearTimeout(first);clearInterval(timer);});
  return {command,auto,clear:store.clear};
}
module.exports.manage=manage;

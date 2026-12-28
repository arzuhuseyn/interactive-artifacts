// Local release rehearsal. No network, service registration or automatic app launch.
import {createHash,generateKeyPairSync,sign,verify,createPublicKey,randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const target=process.platform+'-'+process.arch;
const maxBytes=512*1024*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const read=(path,limit)=>{
  const stat=fs.lstatSync(path);
  if(!stat.isFile()||stat.size>limit) throw Error('Invalid release input');
  return fs.readFileSync(path);
};
function atomic(file,data) {
  const temp=file+'.'+randomUUID();
  fs.writeFileSync(temp,data,{flag:'wx',mode:0o600});
  fs.renameSync(temp,file);
}
export function generate(dir){
  fs.mkdirSync(dir,{mode:0o700});
  const {publicKey,privateKey}=generateKeyPairSync('ed25519');
  fs.writeFileSync(join(dir,'test.ia-key'),privateKey.export({format:'pem',type:'pkcs8'}),{mode:0o600,flag:'wx'});
  fs.writeFileSync(join(dir,'public.pem'),publicKey.export({format:'pem',type:'spki'}),{flag:'wx'});
}
export function publish(dir,archive,sequence,key,platform=target) {
  if(!Number.isSafeInteger(sequence)||sequence<1) throw Error('Invalid sequence');
  const bytes=read(archive,maxBytes);
  const digest=hash(bytes);
  const payload=JSON.stringify({product:'IA Player local v1',platform,sequence,digest,size:bytes.length});
  const signature=sign(null,Buffer.from(payload),read(key,4096)).toString('base64');
  fs.mkdirSync(dir,{recursive:true});
  atomic(join(dir,digest+'.zip'),bytes);
  atomic(join(dir,'latest.json'),JSON.stringify({payload,signature}));
}

function unpack(file,dir) {
  if(process.platform==='darwin') {
    execFileSync('/usr/bin/ditto',['-x','-k',file,dir]);
    const app=join(dir,'IA Player.app');
    execFileSync('/usr/bin/codesign',['--verify','--deep','--strict',app]);
    const id=execFileSync('/usr/bin/plutil',['-extract','CFBundleIdentifier','raw',join(app,'Contents/Info.plist')],{encoding:'utf8'}).trim();
    if(id!=='local.ia.player.finder') throw Error('Wrong bundle');
  } else if(process.platform==='win32'){
    execFileSync(join(process.env.SystemRoot,'System32','tar.exe'),['-xf',file,'-C',dir]);
    if(!fs.statSync(join(dir,'IA Player','IA Player.exe')).isFile()) throw Error('No Windows player');
  } else throw Error('Unsupported host');
}
function state(dir) {
  const file=join(dir,'active.json');
  if(!fs.existsSync(file)) return {highest:0};
  const data=JSON.parse(read(file,4096));
  if(!Number.isSafeInteger(data.highest)||data.highest<1||
      [data.active,data.previous].some(v=>v!==undefined&&!/^build-[a-f0-9-]{36}$/.test(v)))
    throw Error('Invalid local update state');
  return data;
}
export function rollback(dir){
  const current=state(dir);
  if(!current.previous||!fs.statSync(join(dir,current.previous)).isDirectory()) throw Error('Missing previous build');
  atomic(join(dir,'active.json'),JSON.stringify({highest:current.highest,active:current.previous}));
  return join(dir,current.previous);
}
export function update(feed,dir,pin) {
  const {payload,signature}=JSON.parse(read(join(feed,'latest.json'),8192));
  const key=createPublicKey(read(pin,4096));
  if(key.asymmetricKeyType!=='ed25519'||typeof payload!=='string'||
     !verify(null,Buffer.from(payload),key,Buffer.from(signature,'base64'))) throw Error('Invalid feed signature');
  const meta=JSON.parse(payload);
  if(meta.product!=='IA Player local v1'||meta.platform!==target||
      !Number.isSafeInteger(meta.sequence)||meta.sequence<1||!/^[a-f0-9]{64}$/.test(meta.digest))
    throw Error('Invalid release or wrong platform');
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  const lock=join(dir,'.updating');
  fs.mkdirSync(lock);
  try {
    const current=state(dir);
    if(meta.sequence<=current.highest) return 'No newer release';
    const zip=read(join(feed,meta.digest+'.zip'),maxBytes);
    if(zip.length!==meta.size||hash(zip)!==meta.digest) throw Error('Release integrity failed');
    const file=join(lock,'verified.zip');
    fs.writeFileSync(file,zip,{flag:'wx'});
    const next='build-'+randomUUID();
    const stage=join(dir,next);
    fs.mkdirSync(stage);
    try {
      unpack(file,stage);
      atomic(join(dir,'active.json'),JSON.stringify({highest:meta.sequence,active:next,previous:current.active}));
    } catch (error) {
      fs.rmSync(stage,{recursive:true,force:true});
      throw error;
    }
    return stage;
  } finally {fs.rmSync(lock,{recursive:true,force:true});}
}

if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd,a,b,c,d,e]=process.argv.slice(2);
  if(cmd==='keygen') generate(a);
  else if(cmd==='feed') publish(a,b,Number(c),d,e);
  else if(cmd==='current'){
    const {active}=state(a);
    if(!active) throw Error('No active build');
    console.log(join(resolve(a),active,process.platform==='darwin'?'IA Player.app':'IA Player/IA Player.exe'));
  }
  else if(cmd==='rollback') console.log(rollback(a));
  else if(cmd==='check'||cmd==='watch'){
    const check=()=>console.log(update(resolve(a),resolve(b),resolve(c)));
    check();
    if(cmd==='watch') setInterval(()=>{try{check();}catch(e){console.error(e.message);}},60000);
  } else throw Error('Use keygen, feed, check, watch or rollback');
}

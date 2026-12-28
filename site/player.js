'use strict';
const $=s=>document.querySelector(s),file=$('#file'),max=16*1024*1024;
const gallery={'night-shift':'Night Shift',koi:'Koi',slipstream:'Slipstream',unfinished:'Unfinished Consciousness',daybook:'Daybook',gust:'Gust',bloom:'Bloom'};
let current=null,worker=null,timeout,revision=0;
function text(s){return String(s).replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,' ')}
function node(tag,value){const el=document.createElement(tag);el.textContent=text(value);return el}
function view(id){
  $('#open').hidden=id==='playing';
  for(const name of ['welcome','review','playing'])$('#'+name).hidden=name!==id;
  $('#status').textContent='';
  window.scrollTo(0,0);
}
let blockedVideo=false, candidate=null;
const sessionVideos=new Set();
function reviewAccess(hints){
  const found=new Set(hints||[]);
  const lines=['Page storage is temporary. Stop clears it.'];
  if(found.has('file.pick')||found.has('file.open'))lines.push('File selection detected. Only choose files you want to share.');
  if(found.has('file.download')||found.has('file.save'))lines.push('File export detected. Browser downloads are blocked in this preview.');
  if(found.has('camera.photo')||found.has('microphone.clip')||found.has('media.live'))lines.push('Camera or microphone use detected. The preview has no direct device access.');
  if(found.has('clipboard.read')||found.has('clipboard.write'))lines.push('Clipboard requests detected. Native clipboard access is unavailable.');
  if(found.has('network.get'))lines.push('Native HTTPS requests require the Mac Player.');
  if(found.has('storage.read')||found.has('storage.write'))lines.push('Native saved notes require the Mac Player.');
  if(found.has('video.embed'))lines.push('External videos can share your IP address with a provider.');
  lines.push('This list comes from the source. Code can make additional requests while running.');
  $('#detected').textContent=lines.join(' ');
  $('#videoChoice').hidden=!found.has('video.embed');
  $('#videoPrompts').checked=false;
  $('#useSaved').checked=false;
  $('#savedChoice').hidden=!grants().length;
  sessionVideos.clear();
}
function grantsKey(){return 'ia.video.'+current.report.id}
function grants(){
  try{
    const urls=JSON.parse(localStorage.getItem(grantsKey()));
    if(Array.isArray(urls))return urls.filter(url=>videoTarget(url)?.url===url).slice(-32);
  }catch{}
  return [];
}
function dismissVideo(){
  candidate=null;
  $('#stream').replaceChildren();
  $('#video').close();
}
function loadVideo(remember){
  if(!candidate||!current||!$('#video').open)return;
  const {provider,url}=candidate;
  if(remember){
    try{
      localStorage.setItem(grantsKey(),JSON.stringify([...grants(),url].slice(-32)));
      sessionVideos.add(url);
      $('#forgetVideo').hidden=false;
    }catch{ $('#destination').textContent='Cannot save permission. Choose Allow once instead.';return }
  }
  candidate=null;
  $('#consent').hidden=true;
  const frame=document.createElement('iframe');
  frame.title=provider+' video';
  frame.src='video.html';
  frame.allow='fullscreen';
  frame.addEventListener('load',()=>{
    if(frame.isConnected)frame.contentWindow.postMessage(url,location.origin);
  },{once:true});
  $('#stream').replaceChildren(frame);
  $('#closeVideo').focus();
}
function askVideo(src){
  const target=videoTarget(src);
  if(!target||blockedVideo||$('#video').open||!navigator.userActivation.isActive)return;
  const saved=sessionVideos.has(target.url)||($('#useSaved').checked&&grants().includes(target.url));
  if(!saved&&!$('#videoChoice').hidden&&!$('#videoPrompts').checked)return;
  candidate=target;
  $('#videoName').textContent=target.provider+' · '+target.id;
  $('#destination').textContent=target.url;
  $('#consent').hidden=false;
  $('#video').showModal();
  $('#closeVideo').focus();
  if(saved)loadVideo(false);
}
$('#closeVideo').onclick=dismissVideo;
$('#video').oncancel=event=>{event.preventDefault();dismissVideo()};
$('#allowVideo').onclick=()=>loadVideo(false);
$('#rememberVideo').onclick=()=>loadVideo(true);
$('#blockVideo').onclick=()=>{blockedVideo=true;dismissVideo()};
$('#forgetVideo').onclick=()=>{
  sessionVideos.clear();
  $('#useSaved').checked=false;$('#savedChoice').hidden=true;
  try{localStorage.removeItem(grantsKey());$('#forgetVideo').hidden=true}
  catch{$('#status').textContent='Could not remove permission. Clear site data in your browser.'}
};
// The hosted preview needs a public address space, ephemeral credentials
// and browser-enforced denial of both private-network permission classes.
function supportsSites(){
  return location.origin==='https://iafiles.com' && 'credentialless' in HTMLIFrameElement.prototype &&
    ['local-network','loopback-network'].every(key=>document.featurePolicy?.features().includes(key));
}
function addSite(value){
  if(typeof value!=='string'||value.length>267||!/^https:\/\/[a-z0-9.-]+\.[a-z][a-z0-9-]*(:[0-9]{1,5})?$/.test(value)||
     /\.(localhost|local|internal|home|lan|arpa|onion)(:|$)/.test(value)||current.sites.size>=64||current.sites.has(value))return;
  try{if(new URL(value).origin!==value)return}catch{return}
  current.sites.add(value);
  $('#sites').hidden=false;
  const row=node('div','');
  for(const [role,title] of [['data',value+' · data, images, fonts and media'],['code','Also allow scripts and styles from '+value]]){
    const box=document.createElement('input');
    box.type='checkbox';box.value=value;box.name=role;
    const label=node('label',title);
    label.prepend(box);row.append(label);
  }
  $('#siteList').append(row);
}
$('#connections').onclick=()=>{
  dismissVideo();$('#surface').replaceChildren();document.body.classList.remove('expanded');
  $('#expand').textContent='Expand';view('review');$('#sites').scrollIntoView();
};
function stop(message=''){
  dismissVideo();blockedVideo=false;
  revision++;clearTimeout(timeout);worker?.terminate();worker=null;current=null;
  $('#surface').replaceChildren();document.body.classList.remove('expanded');
  $('#expand').textContent='Expand';view('welcome');$('#status').textContent=message;
  $('#pick').focus({preventScroll:true});
}
async function inspect(input){
  if(current&& !$('#playing').hidden)return;
  stop();const token=revision;
  $('#status').textContent='Checking archive, inventory and signature…';
  try{
    const blob=await input;
    if(token!==revision)return;
    if(!blob.size||blob.size>max)return stop('Choose a non-empty .ia file up to 16 MiB.');
    const data=await blob.arrayBuffer();
    if(token!==revision)return;
    worker=new Worker('verify.js');
    timeout=setTimeout(()=>stop('Verification timed out.'),15000);
    worker.onerror=()=>stop('Reader unavailable. Serve the built site over HTTP or HTTPS.');
    worker.onmessage=({data})=>{
      if(token!==revision)return;
      clearTimeout(timeout);worker.terminate();worker=null;
      if(data.error)return stop('Cannot open this file ('+text(data.error)+'). Choose a supported web archive.');
      current=data;
      reviewAccess(data.report.accessHints);
      current.sites=new Set();
      $('#connections').textContent='Website access · Review and restart';
      $('#siteList').replaceChildren();$('#sites').hidden=true;
      if(data.report.manifest.profile==='web'&&supportsSites())
        data.report.manifest.permissions.network.origins.forEach(addSite);
      const {manifest:m,publisher,size,id}=data.report;
      $('#title').textContent=text(m.title);$('#description').textContent=text(m.description);
      const meta=$('#metadata');meta.replaceChildren();
      for(const [key,val] of [['Format','IA '+m.format+' · '+m.profile],['Version',m.version],['Contents',data.payload.length+' files · '+Math.ceil(size/1024)+' KiB expanded'],['File SHA-256',id],['Publisher',publisher?'Key fingerprint '+publisher:'Unsigned']])
        meta.append(node('dt',key),node('dd',val));
      if(m.profile==='web'){
        meta.append(node('dt','Sites found in source'),node('dd',m.permissions.network.origins.join(', ')||'None declared'));
        if(!supportsSites())meta.append(node('dt','Website access'),node('dd','Offline preview. Use IA Player for connected playback.'));
      }
      $('#inventory').replaceChildren(...data.payload.map(([name,bytes])=>node('li',name+' · '+bytes.byteLength+' bytes')));
      $('details').open=false;view('review');$('#cancel').focus({preventScroll:true});
    };
    worker.postMessage(data,[data]);
  }catch{if(token===revision)stop('Could not read the file. Try another local copy.')}
}
function mount(path,storage={}){
  dismissVideo();
  $('#forgetVideo').hidden=!grants().length;
  const frame=document.createElement('iframe');
  frame.setAttribute('sandbox','allow-scripts');
  frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'; display-capture 'none'");
  const web=current.report.manifest.profile==='web';
  const canConnect=web && supportsSites();
  const sites=canConnect?[...document.querySelectorAll('#siteList input:checked')].map(el=>[el.name,el.value]):[];
  $('#connections').hidden=!current.sites.size;
  if(canConnect){
    frame.credentialless=true;
    frame.allow+="; local-network 'none'; loopback-network 'none'; local-network-access 'none'";
  }
  frame.referrerPolicy='no-referrer';frame.title=text(current.report.manifest.title);
  frame.src=canConnect?'connected-frame.html':web?'web-frame.html':'frame.html';
  // A transferred port keeps session messages scoped to this frame.
  const snapshot=current;
  frame.onload=()=>{
    if(current!==snapshot||!frame.isConnected)return;
    if(frame.dataset.started)return stop('Playback ended because the frame navigated away.');
    frame.dataset.started='1';
    const channel=new MessageChannel();
    channel.port1.onmessage=({data})=>{
      if(!frame.isConnected||current!==snapshot)return;
      if(canConnect && typeof data?.site==='string'){
        const count=current.sites.size;
        addSite(data.site);
        if(current.sites.size>count){
          $('#connections').hidden=false;
          $('#connections').textContent='New site requested · Review and restart';
        }
        return;
      }
      if(typeof data?.video==='string')return askVideo(data.video);
      if(data?.error)return stop('This page needs desktop playback. Check the compatibility guide.');
      if(typeof data?.path==='string'&&/\.html?$/i.test(data.path)&&Object.hasOwn(snapshot.report.manifest.files,data.path)
        &&typeof data.state==='string'&&data.state.length<=1048576){
        try{mount(data.path,JSON.parse(data.state))}catch{stop('Page change failed.')}
      }
    };
    frame.contentWindow.postMessage({path,files:snapshot.payload,storage,sites},'*',[channel.port2]);
    frame.focus();
  };
  $('#surface').replaceChildren(frame);
}
$('#play').onclick=()=>{
  if(!current)return;
  view('playing');$('#name').textContent=text(current.report.manifest.title);
  mount(current.report.manifest.entry);
};
$('#expand').onclick=()=>{$('#expand').textContent=document.body.classList.toggle('expanded')?'Restore':'Expand'};
$('#cancel').onclick=$('#stop').onclick=()=>stop();
$('#open').onclick=$('#pick').onclick=()=>{
  file.click();
};
file.onchange=()=>{if(file.files.length)inspect(file.files[0]);file.value=''};
const drop=$('#drop');
for(const event of ['dragenter','dragover','dragleave','drop'])window.addEventListener(event,e=>{
  e.preventDefault();drop.classList.toggle('active',event==='dragover');
  if(event==='drop'&&e.dataTransfer.files.length===1)inspect(e.dataTransfer.files[0]);
});
for(const [id,title] of Object.entries(gallery)){
  const card=node('div',''),link=node('a',title+' ↗'),img=node('img',''),save=node('a','Download .ia ↓');
  img.src='gallery/'+id+'.png';img.alt='';link.href=id+'.html';link.prepend(img);
  save.className='save';save.href='gallery/'+id+'.ia';save.download=id+'.ia';
  card.append(link,save);$('#examples').append(card);
}
const example=document.body.dataset.example || new URLSearchParams(location.search).get('example');
if(Object.hasOwn(gallery,example))inspect(fetch('gallery/'+example+'.ia').then(r=>{
  if(!r.ok||Number(r.headers.get('Content-Length'))>max)throw Error();
  return r.blob();
}));

'use strict';
const $=s=>document.querySelector(s), make=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const icons={
 feed:'M3 10 12 3 21 10V21H15V14H9V21H3Z',
 bookmark:'M6 3H18V21L12 17 6 21Z',
 search:'M18 10A8 8 0 1 1 2 10A8 8 0 1 1 18 10M16 16L22 22',
 share:'M12 15V2M7 7L12 2 17 7M4 12V21H20V12',
 edit:'M4 20L5 15 17 3 21 7 9 19ZM14 6L18 10',
 delete:'M4 6H20M9 6V3H15V6M6 6L7 21H17L18 6M10 10V17M14 10V17'
};
function icon(el,name){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const path=document.createElementNS(svg.namespaceURI,'path');
 path.setAttribute('d',icons[name]);svg.setAttribute('viewBox','0 0 24 24');
 svg.append(path);el.prepend(svg);
}
document.querySelectorAll('[data-icon]').forEach(el=>icon(el,el.dataset.icon));
const editor=$('textarea'),dialog=$('dialog'),key='daybook.v1',topic=/#[\p{L}\p{N}_-]+/gu;
let entries=[
 'Took the long way home. The whole valley looked like a paper cutout for about three minutes. #walks',
 'What if the first page of a notebook was always a map of where you wrote in it? #ideas',
 'Leave the phone in the hallway tonight. Put a book where the charger used to be. #rituals',
 'Try drawing the same hill every Sunday, in just two colours. #walks #ideas'
].map((text,i)=>({text,time:Date.now()-[12,1830,3280,9890][i]*60000,sample:true,art:i===0,saved:i===1}));
let filter='',editing=null,draft='',locked=false;
function status(text){$('#status').textContent=text}
try{
 const data=JSON.parse(localStorage.getItem(key));
 if(data){
   if(!Array.isArray(data.entries)||!data.entries.every(m=>typeof m.text==='string'&&Number.isFinite(m.time))) throw Error();
   entries=data.entries;draft=typeof data.draft==='string'?data.draft:'';
 }
}catch{locked=true;status('Saved feed unavailable. Changes are temporary.')}
function store(){
 if(locked)return;
 try{localStorage.setItem(key,JSON.stringify({entries,draft}));status('')}
 catch{status('Could not save. Keep this window open and export important memos.')}
}
function landscape(){
 const c=make('canvas');c.width=1100;c.height=380;c.setAttribute('aria-label','A vermilion sun over layered blue hills');
 const g=c.getContext('2d'),sky=g.createLinearGradient(0,0,0,380);
 sky.addColorStop(0,'#ffb07e');sky.addColorStop(.7,'#ffe8ae');g.fillStyle=sky;g.fillRect(0,0,1100,380);
 g.fillStyle='#ff4d25';g.beginPath();g.arc(733,162,100,0,Math.PI*2);g.fill();
 ['#e98758','#b96153','#63516a','#324860','#122e3d'].forEach((color,i)=>{
   g.fillStyle=color;g.beginPath();g.moveTo(0,380);
   for(let x=0;x<=1100;x++)g.lineTo(x,143+i*49+52*Math.sin(x/192+i*1.5)+17*Math.cos(x/62+i)+7*Math.sin(x/20+i*9)+2*Math.cos(x*.63));
   g.lineTo(1100,380);g.fill();
 });
 const image=g.getImageData(0,0,c.width,c.height);
 for(let i=0;i<image.data.length;i+=4){
   const grain=20*(Math.random()-.5);
   for(let j=0;j<3;j++)image.data[i+j]+=grain;
 }
 g.putImageData(image,0,0);return c;
}
function button(title,fn,symbol){
 const b=make('button',symbol?'':title);b.title=title;b.setAttribute('aria-label',title);
 if(symbol)icon(b,symbol);b.onclick=fn;return b;
}
function promptFor(title,text,actions){
 $('h3').textContent=title;$('dialog p').textContent=text;
 $('#actions').replaceChildren(...Object.entries(actions).map(([label,action])=>button(label,()=>{dialog.close();action()})));
 $('#actions button').className='primary';dialog.showModal();
}
$('#close').onclick=()=>dialog.close();
function share(m){
 async function send(operation){
   try{await window.ia.request(operation,m.text);status(operation==='file.save'?'Text file saved.':'Memo copied.')}
   catch{status('Sharing cancelled or unavailable. Your memo is unchanged.')}
 }
 promptFor('Share memo text',m.text,{'Copy text':()=>send('clipboard.write'),'Save .txt':()=>send('file.save')});
}
function update(){
 $('#count').textContent=editor.value.length+' / 500';$('#post').disabled=!editor.value.trim();
 $('#post').textContent=editing?'Save edit':'Post memo';$('#cancel').hidden=!editing;
}
function cancel(){editing=null;editor.value=draft;update()}
editor.oninput=()=>{if(!editing){draft=editor.value;store()}update()};
$('#cancel').onclick=cancel;
$('#hash').onclick=()=>{
 if(editor.value.length<498){
   editor.setRangeText(editor.selectionStart?' #':'#',editor.selectionStart,editor.selectionEnd,'end');editor.oninput();
 }editor.focus();
};
function select(value){filter=value;$('#search').value='';render()}
$('#all').onclick=()=>select('');$('#saved').onclick=()=>select('*');$('#search').oninput=render;
$('#post').onclick=()=>{
 const text=editor.value.trim();if(!text)return;
 if(editing)Object.assign(editing,{text,sample:false,art:false});
 else{entries.unshift({text,time:Date.now()});draft=''}
 cancel();store();select('');editor.focus();
};
editor.onkeydown=e=>{if((e.metaKey||e.ctrlKey)&&e.key==='Enter')$('#post').click()};
$('#clean').onclick=()=>promptFor('Remove sample memos?','Your own posts and edits will stay.',{Remove:()=>{
 entries=entries.filter(m=>!m.sample);if(editing?.sample)cancel();store();select('');
}});
const hills=landscape();
function card(m){
 const row=make('section'),content=make('div'),p=make('p'),bar=make('footer');
 row.className='box row';content.className='memo';
 const date=new Date(m.time).toLocaleString('en',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
 content.append(make('b','You'),make('time',date+(m.sample?' · Sample':'')));
 let last=0;
 for(const match of m.text.matchAll(topic)){
   p.append(m.text.slice(last,match.index),make('em',match[0]));last=match.index+match[0].length;
 }
 p.append(m.text.slice(last));content.append(p);
 if(m.art)content.append(hills);
 const mark=button(m.saved?'Remove bookmark':'Bookmark',()=>{m.saved=!m.saved;store();render()},'bookmark');
 mark.classList.toggle('marked',!!m.saved);
 bar.append(mark,button('Share memo',()=>share(m),'share'),button('Edit',()=>{
   editing=m;editor.value=m.text;update();editor.focus();editor.scrollIntoView({block:'center'});
 },'edit'),button('Delete',()=>promptFor('Delete memo?',m.text,{Delete:()=>{
   entries=entries.filter(item=>item!==m);if(editing===m)cancel();store();render();
 }}),'delete'));
 content.append(bar);row.append(make('i'),content);return row;
}
function render(){
 const tags=new Set(),counts=new Map();
 for(const m of entries){
   for(const t of m.text.match(topic)||[])tags.add(t);
   const day=new Date(m.time).toDateString();counts.set(day,(counts.get(day)||0)+1);
 }
 if(filter&&filter!=='*'&&!tags.has(filter))filter='';
 $('#all').classList.toggle('active',!filter);$('#saved').classList.toggle('active',filter==='*');
 $('#clean').hidden=!entries.some(m=>m.sample);
 $('#topics').hidden=!tags.size;
 $('#tags').replaceChildren(...Array.from(tags,t=>{
   const b=button(t,()=>select(t));b.classList.toggle('active',filter===t);return b;
 }));
 $('h2').textContent=filter==='*'?'Bookmarks':filter||'My feed';
 const q=$('#search').value.toLowerCase();
 const results=entries.filter(m=>(!filter||(filter==='*'?m.saved:m.text.match(topic)?.includes(filter)))&&m.text.toLowerCase().includes(q));
 $('#feed').replaceChildren(...results.map(card));
 if(!results.length)$('#feed').append(make('p',q?'No matching memos.':filter?'No bookmarks yet.':'Write your first memo above.'));
 $('#total').textContent=entries.length;
 $('#grid').replaceChildren(...Array.from({length:84},(_,i)=>{
   const d=new Date();d.setDate(d.getDate()+i-83);
   const count=counts.get(d.toDateString())||0,s=make('span');
   s.className=count>1?'hot':count?'lit':'';s.title=d.toDateString()+' · '+count;return s;
 }));
}
cancel();render();

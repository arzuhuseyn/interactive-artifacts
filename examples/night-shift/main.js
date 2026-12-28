'use strict';
const $=s=>document.querySelector(s),c=$('canvas'),g=c.getContext('2d');
const layer=document.createElement('canvas'),b=layer.getContext('2d');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const random=n=>{const x=Math.sin(n*12.9898+21.33)*43758.5453;return x-Math.floor(x)};
let W,H,k,ox,oy,dpr,angle=0,light=0,seed=12,selected=-1,tool=0,city=[],plots=[],historyStack=[];
const key='island.v1',msg=$('output');
function generate(){
 city=Array.from({length:81},(_,i)=>{
   const x=i%9-4,y=Math.floor(i/9)-4,a=random(i+seed*90);
   if(a<.23)return -1;
   if(a<.31)return 0;
   return Math.max(1,Math.round((11-Math.hypot(x,y)*1.95)*a));
 });
 city[40]=11;
}
generate();
try{
 const s=JSON.parse(localStorage.getItem(key));
 if(s&&Array.isArray(s.city)&&s.city.length===81&&s.city.every(n=>Number.isInteger(n)&&n>=-1&&n<=12)
   &&Number.isSafeInteger(s.seed)&&[0,1,2,3].includes(s.angle)&&[0,1].includes(s.light)){
   ({city,seed,angle,light}=s);msg.value='Island restored. Tap a roof to build higher.';
 }
}catch{}
function poly(color,...points){
 const path=new Path2D();points.forEach(([x,y])=>path.lineTo(x,y));path.closePath();
 b.fillStyle=color;b.fill(path);return path;
}
function oval(x,y,rx,ry,color){
 b.fillStyle=color;b.beginPath();b.ellipse(x,y,rx,ry,0,0,Math.PI*2);b.fill();
}
function box(x,y,w,h,top,l,r){
 poly(l,[x-w,y],[x,y+w/2],[x,y+w/2-h],[x-w,y-h]);
 poly(r,[x+w,y],[x,y+w/2],[x,y+w/2-h],[x+w,y-h]);
 return poly(top,[x-w,y-h],[x,y-h-w/2],[x+w,y-h],[x,y-h+w/2]);
}
function id(u,v){
 for(let i=0;i<angle;i++)[u,v]=[v,8-u];
 return u+v*9;
}
const colors=[
 ['#8081ff','#373d98','#232061','#7effff'],['#fe87b5','#963974','#522467','#ffe693'],
 ['#58e2ed','#177995','#174167','#b5ffff'],['#c8a9ff','#6753ad','#392869','#ffbe82']
];
function render(){
 b.setTransform(dpr,0,0,dpr,0,0);
 const bg=b.createRadialGradient(W*.5,H*.33,0,W*.5,H*.48,Math.max(W,H)*.8);
 bg.addColorStop(0,light?'#e98a85':'#433385');bg.addColorStop(.53,light?'#623967':'#191a4e');bg.addColorStop(1,'#08091c');
 b.fillStyle=bg;b.fillRect(0,0,W,H);
 for(let i=0;i<780;i++){
   b.fillStyle=i%4?'#a699ff50':'#ffb4d45c';
   b.fillRect(random(i)*W,random(i+3000)*H,1+random(i+80)*9,1);
 }
 b.translate(ox,oy);b.scale(k,k);
 for(let i=-650;i<680;i+=24){
   b.strokeStyle='#99cfff12';b.beginPath();b.moveTo(-800,i-400);b.lineTo(800,i+400);b.moveTo(800,i-400);b.lineTo(-800,i+400);b.stroke();
 }
 box(0,20,439,20,'#32325e','#121538','#090d25');
 box(0,5,439,5,light?'#725476':'#242448','#ff7ba7','#58e2ed');
 plots=[];
 for(let v=0;v<9;v++)for(let u=0;u<9;u++){
   const i=id(u,v),n=city[i],x=(u-v)*48,y=(u+v-8)*24;
   box(x,y,43,3,n===-1?'#399579':light?'#d48e8e':'#565885','#414168','#151733');
   const h=Math.max(0,n)*13;
   plots.push({u,v,i,x,y,h});
   if(!n)continue;
   if(n<0){
     for(let j=0;j<5;j++){
       const tx=x+Math.sin(j*2.4+i)*21,ty=y-4+j*3-6,sz=7+random(j+i)*6;
       oval(tx,ty,sz,sz*.5,'#196766');b.fillStyle='#192e43';b.fillRect(tx-1,ty-14,2,15);
       oval(tx,ty-13,sz*.78,sz*1.25,'#105d62');oval(tx-2,ty-16,sz*.68,sz,'#2fb58a');
       oval(tx-4,ty-21,sz*.46,sz*.55,'#acfa91');
     }
     continue;
   }
   const [roof,left,right,shine]=colors[Math.floor(random(i+seed)*4)],w=32;
   box(x,y-3,w,h,roof,left,right);
   for(const side of [-1,1])for(let f=0;f<n;f++)for(let j=0;j<4;j++){
     const a=4+j*7,s=y-3-h+16+f*13+3-a/2;
     poly(random(i*130+j*17+f*3+side)>(light?.82:.4)?shine:'#14143899',
       [x+a*side,s],[x+(a+4)*side,s-2],[x+(a+4)*side,s+3],[x+a*side,s+5]);
   }
   if(n>2)box(x,y-3-h,17,6,roof,right,left);
   if(n>=7){
     b.fillStyle='#c2caef';b.fillRect(x-1,y-29-h,2,21);
     b.shadowColor='#ff4657';b.shadowBlur=10;oval(x,y-30-h,2.4,2.4,'#ff838a');b.shadowBlur=0;
   }
 }
 $('#pop').textContent=(city.reduce((sum,n)=>sum+Math.max(n,0),0)*36).toLocaleString('en');
 $('#green').textContent=city.filter(n=>n===-1).length;
 $('#undo').disabled=!historyStack.length;
 $('#sky').textContent=light?'☾':'☼';
 draw(performance.now());
}
function resize(){
 W=c.clientWidth;H=c.clientHeight;dpr=Math.min(devicePixelRatio,2);
 c.width=layer.width=Math.round(W*dpr);c.height=layer.height=Math.round(H*dpr);
 k=Math.min(W*.92/880,H*.69/510);ox=W/2;oy=H*.475+22*k;render();
}
function draw(t){
 g.setTransform(1,0,0,1,0,0);g.drawImage(layer,0,0);
 g.setTransform(k*dpr,0,0,k*dpr,ox*dpr,oy*dpr);
 for(let j=0;j<10;j++){
   const side=j%2?1:-1,z=((t*.046+j*87)%440);
   const x=side*z,y=237-z*.5;
   g.fillStyle=j%3?'#ffe199':'#82faff';
   g.beginPath();g.ellipse(x,y,6,2,-side*.46,0,Math.PI*2);g.fill();
 }
 const p=plots[selected];
 if(p){
   g.beginPath();g.strokeStyle='#e3ffac';g.lineWidth=3;
   const y=p.y-p.h-4;
   g.moveTo(p.x-42,y);g.lineTo(p.x,y-21);g.lineTo(p.x+42,y);g.lineTo(p.x,y+21);g.closePath();g.stroke();
 }
}
function hit(e){
 const x=(e.clientX-ox)/k,y=(e.clientY-oy)/k;
 selected=plots.findLastIndex(p=>{
   const dx=Math.abs(p.x-x),dy=y-p.y+3;
   return Math.abs(dy)*2+dx<=45||(dx<=33&&dy>=-p.h-16+dx/2&&dy<=16-dx/2);
 });
 draw(performance.now());
}
function save(){
 render();
 try{localStorage.setItem(key,JSON.stringify({city,seed,angle,light}))}
 catch{msg.value='Storage unavailable. This city is temporary.'}
}
function record(){
 historyStack.push({city:city.slice(),seed});if(historyStack.length>60)historyStack.shift();
}
function build(){
 if(selected<0)return;
 const i=plots[selected].i,n=city[i];
 const next=[Math.min(12,Math.max(1,n+1)),-1,Math.max(0,n-1)][tool];
 if(next===n){msg.value=n===12?'Height limit · 12 floors':'Choose another plot.';return}
 record();city[i]=next;msg.value=next<0?'A new pocket park.':next===0?'Plot cleared.':next+' floors · '+next*36+' residents';save();
}
c.onpointermove=hit;c.onpointerleave=()=>{selected=-1;draw(performance.now())};
c.onpointerdown=e=>{hit(e);build()};
const tools=[...document.querySelectorAll('[data-tool]')];
tools.forEach((button,j)=>button.onclick=()=>{
 tool=j;tools.forEach((el,i)=>el.setAttribute('aria-pressed',String(i===j)));
 msg.value=['Tap a plot to add one floor.','Replace a building with trees.','Remove one floor or clear a park.'][j];
});
$('#undo').onclick=()=>{if(historyStack.length){({city,seed}=historyStack.pop());msg.value='Last edit undone.';save()}};
$('#remix').onclick=()=>{record();seed++;generate();msg.value='New skyline. Undo restores your last city.';save()};
$('#rotate').onclick=()=>{angle=(angle+1)%4;selected=-1;save()};
$('#sky').onclick=()=>{light=1-light;save()};
c.onfocus=()=>{if(selected<0)selected=40;draw(performance.now())};
onkeydown=e=>{
 if(e.key==='r')$('#rotate').click();
 if(e.key==='l')$('#sky').click();
 if(['1','2','3'].includes(e.key))tools[+e.key-1].click();
 if(e.key.startsWith('Arrow')){
   e.preventDefault();c.focus();
   const p=plots[Math.max(selected,0)];
   const clamp=x=>Math.max(0,Math.min(x,8));
   selected=clamp(p.u+(e.key==='ArrowRight')-(e.key==='ArrowLeft'))+9*clamp(p.v+(e.key==='ArrowDown')-(e.key==='ArrowUp'));
   draw(performance.now());
 }else if(e.key==='Enter'&&e.target===c)build();
};
onresize=resize;resize();
if(!reduced){let last=0;requestAnimationFrame(function tick(t){if(t-last>=32){draw(t);last=t}requestAnimationFrame(tick)})}

'use strict';
const $=s=>document.querySelector(s),c=$('canvas'),g=c.getContext('2d');
const bg=document.createElement('canvas'),b=bg.getContext('2d');
const tau=Math.PI*2,sin=Math.sin,cos=Math.cos,rand=i=>Math.abs(sin(i*234.71+3.4)*1528)%1;
let W,H,dpr,unit,night=false,paused=false,t=0,last=0,score=0,drag=null,cursor=null;
const food=[],rings=[],fish=[];
function ellipse(ctx,x,y,w,h,fill,a=0){
 ctx.fillStyle=fill;ctx.beginPath();ctx.ellipse(x,y,w,h,a,0,tau);ctx.fill();
}
function pad(x,y,r,angle,flower){
 b.save();b.translate(x,y);b.rotate(angle);
 ellipse(b,4,10,r,r*.94,'#011e2780');
 const leaf=b.createLinearGradient(-r,-r,r,r);
 leaf.addColorStop(0,night?'#58a7ae':'#c3dd74');leaf.addColorStop(.55,night?'#1e666e':'#559764');leaf.addColorStop(1,'#174d49');
 b.fillStyle=leaf;b.beginPath();b.moveTo(0,0);b.arc(0,0,r,.12,tau-.18);b.closePath();b.fill();
 for(let j=1;j<17;j++){
   b.strokeStyle='#e2ecbb39';b.lineWidth=r*.023;b.beginPath();b.moveTo(0,0);
   b.lineTo(cos(tau*j/17)*r*.9,sin(tau*j/17)*r*.9);b.stroke();
 }
 ellipse(b,0,0,r*.08,r*.08,'#cfde87');
 if(flower){
   for(let j=0;j<20;j++){
     const a=j*2.4,s=j<10?.39:.26;
     ellipse(b,cos(a)*r*s,sin(a)*r*s,r*s*1.1,r*.145,j<10?'#ffa597':'#fff3cf',a);
   }
   ellipse(b,0,0,r*.155,r*.155,'#ffa600');
 }
 b.restore();
}
function paint(){
 b.setTransform(dpr,0,0,dpr,0,0);
 const water=b.createRadialGradient(W*.42,H*.46,0,W*.5,H*.48,Math.hypot(W,H)*.55);
 water.addColorStop(0,night?'#21567d':'#278887');water.addColorStop(.65,night?'#102e4c':'#0c4e52');water.addColorStop(1,night?'#060e25':'#06272f');
 b.fillStyle=water;b.fillRect(0,0,W,H);
 for(let i=0;i<460;i++){
   const x=rand(i)*W,y=rand(i+230)*H,r=(4+rand(i+3)*30)*unit;
   ellipse(b,x,y,r,r*.76,i%3?'#021a2b17':'#d7f0ab0b',i);
 }
 for(let i=0;i<11000;i++){
   b.fillStyle=i%2?'#fdfde912':'#00171b1f';b.fillRect(rand(i+6)*W,rand(i+19)*H,1.3,1.3);
 }
 for(const [x,y,size] of [[.02,.66,1],[.685,.015,.92],[.96,.79,.92],[.3,.99,.7]]){
   for(let i=0;i<10;i++){
     const a=2.4*i,r=Math.sqrt(i)*45*unit*size;
     pad(x*W+r*cos(a),y*H+r*sin(a),unit*size*(22+rand(i*4+x)*32),i+x,i===3);
   }
 }
}
function resize(){
 const w=c.clientWidth,h=c.clientHeight;
 if(W)for(const obj of [...fish,...food,...rings]){obj.x*=w/W;obj.y*=h/H}
 W=w;H=h;unit=Math.max(.56,Math.min(W/1000,H/700,1.65));dpr=Math.min(2,devicePixelRatio);
 c.width=bg.width=Math.round(W*dpr);c.height=bg.height=Math.round(H*dpr);
 cursor=null;paint();draw();
}
resize();
for(const [i,[x,y,a,l]] of [[.31,.38,.55,1.24],[.57,.54,-.74,1.42],[.67,.68,2.1,1.07],[.42,.77,3.8,.89],[.81,.38,1.8,.98],[.44,.24,2.7,.74],[.22,.64,-1.3,.72],[.58,.82,.22,.68]].entries()){
 fish.push({i,x:x*W,y:y*H,a,l,speed:32,phase:i*3,fear:0,turn:0});
}
function ripple(x,y,size=1){
 rings.push({x,y,size,age:0});if(rings.length>30)rings.shift();
}
function feed(x,y){
 if(paused)return;
 for(let j=0;j<4;j++)food.push({x:x+cos(j*2.4)*j*6*unit,y:y+sin(j*2.4)*j*6*unit,age:0});
 while(food.length>40)food.shift();ripple(x,y);
}
function scatter(x,y,r){
 ripple(x,y,1+r/340);
 for(const f of fish)if(Math.hypot(f.x-x,f.y-y)<r*unit){
   f.fear=1;f.away=Math.atan2(f.y-y,f.x-x);
 }
}
function move(f,dt){
 let target=f.a+sin(t*.72+f.i*3)*.65,speed=38+f.i*3,near=Infinity,closest;
 for(const p of food){
   const dist=Math.hypot(p.x-f.x,p.y-f.y);
   if(dist<near){near=dist;closest=p}
 }
 if(closest){
   target=Math.atan2(closest.y-f.y,closest.x-f.x);
   speed=95;
   const mouth=Math.hypot(closest.x-f.x-cos(f.a)*f.l*unit*46,closest.y-f.y-sin(f.a)*f.l*unit*46);
   if(mouth<16*unit||near<19*unit){
     food.splice(food.indexOf(closest),1);ripple(closest.x,closest.y,.52);
     $('output').value=++score;
   }
 }
 let dx=cos(target),dy=sin(target);
 for(const other of fish){
   if(other===f)continue;
   const d=Math.hypot(f.x-other.x,f.y-other.y)||1;
   const repulse=Math.max(0,1-d/(unit*(closest?48:114)))*2;
   dx+=repulse*(f.x-other.x)/d;dy+=repulse*(f.y-other.y)/d;
 }
 const edge=unit*(closest?32:130);
 dx+=Math.max(0,1-f.x/edge)*3-Math.max(0,1-(W-f.x)/edge)*3;
 dy+=Math.max(0,1-f.y/edge)*3-Math.max(0,1-(H-f.y)/edge)*3;
 if(f.fear>0){
   dx+=cos(f.away)*f.fear*2;dy+=sin(f.away)*f.fear*2;speed+=f.fear*170;f.fear=Math.max(0,f.fear-dt*1.6);
 }
 const delta=Math.atan2(dy,dx)-f.a;
 const turn=Math.atan2(sin(delta),cos(delta));
 f.turn+=(turn-f.turn)*dt*6;f.a+=Math.max(-2.8,Math.min(2.8,turn*(closest?5:2.5)))*dt;
 f.speed+=(speed-f.speed)*dt*3;
 f.x=Math.max(0,Math.min(W,f.x+cos(f.a)*unit*f.speed*dt));
 f.y=Math.max(0,Math.min(H,f.y+sin(f.a)*unit*f.speed*dt));f.phase+=dt*(2.5+f.speed*.041);
}
function koi(f){
 g.save();g.translate(f.x,f.y);g.rotate(f.a);g.scale(unit*f.l,unit*f.l);
 const bend=x=>{const q=Math.max(0,(22-x)/122);return q*q*(sin(f.phase+x*.032)*32+f.turn*14)};
 const gold=f.i%3===2,dark=f.i===3||f.i===5;
 const red=gold?'#efa827':'#f24416',white=dark?'#122430':gold?'#ffde72':'#fff5ce';
 const shape=new Path2D();
 const strip=[[52,0],[51,6],[47,11],[39,16],[22,20],[6,20],[-14,17],[-32,13],[-55,8],[-74,5],[-79,0]];
 for(const [x,w] of strip)shape.lineTo(x,bend(x)+w);
 for(const [x,w] of [...strip].reverse())shape.lineTo(x,bend(x)-w);
 shape.closePath();
 g.save();g.translate(5,14);g.fillStyle='#031f2a66';g.fill(shape);g.restore();
 for(const side of [-1,1]){
   const fin=new Path2D();
   fin.moveTo(28,side*12);fin.bezierCurveTo(22,side*36,1,side*(36+sin(f.phase)*4),-5,side*32);
   fin.quadraticCurveTo(6,side*16,16,side*8);
   fin.moveTo(-32,bend(-32)+side*8);fin.quadraticCurveTo(-40,bend(-40)+22*side,-56,bend(-56)+side*18);
   fin.lineTo(-49,bend(-49));
   fin.moveTo(-62,bend(-62)+side*4);
   fin.bezierCurveTo(-83,bend(-83)+side*4,-89,bend(-89)+side*23,-112,bend(-112)+side*18);
   fin.quadraticCurveTo(-96,bend(-96)+side*4,-91,bend(-91));
   fin.lineTo(-62,bend(-62)-side*3);
   g.fillStyle=dark?'#b9d1c28a':gold?'#ffd66fa6':'#fff4cdb0';g.fill(fin);
   for(let j=0;j<6;j++){
     g.beginPath();g.strokeStyle='#ffffe17a';g.lineWidth=.6;
     g.moveTo(22,side*13);g.lineTo(j*3,side*32);
     g.moveTo(-73,bend(-73));g.lineTo(-106+j*2,bend(-106+j*2)+side*(16-j*2));g.stroke();
   }
 }
 g.save();g.clip(shape);g.fillStyle=white;g.fill(shape);
 for(let j=0;j<5;j++){
   const x=34-j*22+rand(f.i*29+j)*8,y=bend(x)+(rand(j+f.i*42)-.5)*17;
   const color=(f.i%2&&j%3===1)?dark?'#fff5dc':'#192631':red;
   if(f.i===7&&j>0)continue;
   for(let m=0;m<8;m++)ellipse(g,x+cos(m*2.4)*m*1.35,y+sin(m*2.4)*m*1.5,5+rand(j+m)*6,6+rand(m+12)*4,color);
 }
 for(let i=0;i<16;i++)for(let j=-4;j<=4;j++){
   const x=21-i*6+(j%2)*3;
   g.strokeStyle='#fffae339';g.lineWidth=.75;g.beginPath();g.arc(x,bend(x)+j*4.5,3.4,1.85,4.45);g.stroke();
 }
 const light=g.createLinearGradient(0,-20,0,21);
 light.addColorStop(0,'#283d443d');light.addColorStop(.38,'#ffffea44');light.addColorStop(1,'#34161548');
 g.fillStyle=light;g.fill(shape);g.restore();
 for(const s of [-1,1]){
   ellipse(g,39,s*13,3.5,2.4,'#352322');ellipse(g,40,s*13,1,1,'white');
   g.strokeStyle='#fff9db99';g.lineWidth=1;g.beginPath();g.moveTo(50,s*6);g.quadraticCurveTo(57,s*8,57,s*14);g.stroke();
 }
 g.restore();
}
function draw(){
 g.setTransform(1,0,0,1,0,0);g.drawImage(bg,0,0);
 g.setTransform(dpr,0,0,dpr,0,0);
 for(const f of fish)koi(f);
 if(night){g.fillStyle='#05224c47';g.fillRect(0,0,W,H)}
 for(let i=0;i<145;i++){
   const x=rand(i+14)*W+7*sin(t*.4+i),y=rand(i+47)*H+8*sin(i-t*.35);
   ellipse(g,x,y,unit*(2+sin(t*2+i)),unit*.9,night?'#ffe89aba':'#fffdd36b',i);
 }
 for(const p of food)ellipse(g,p.x,p.y,4*unit,4*unit,'#ffd77c');
 for(const ring of rings){
   for(let j=0;j<3;j++){
     const r=(ring.age*99-j*12)*ring.size*unit;if(r<=0)continue;
     g.globalAlpha=(1-ring.age/1.5)*.62;g.strokeStyle='#ddffef';g.lineWidth=1.5;
     g.beginPath();g.ellipse(ring.x,ring.y,r,r*.86,0,0,tau);g.stroke();
   }
 }
 g.globalAlpha=1;
 if(cursor){g.beginPath();g.strokeStyle='#fff';g.arc(cursor.x,cursor.y,15,0,tau);g.stroke()}
}
function frame(ms){
 const dt=Math.min(.045,(ms-last)/1000);
 if(!paused&&dt>=1/40){
   last=ms;t+=dt;
   fish.forEach(f=>move(f,dt));
   for(const [list,max] of [[food,12],[rings,1.5]])for(let i=list.length-1;i>=0;i--)if((list[i].age+=dt)>max)list.splice(i,1);
   draw();
 }
 requestAnimationFrame(frame);
}
c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);cursor=null;drag={x:e.clientX,y:e.clientY,moved:false}};
c.onpointermove=e=>{
 if(!drag||paused)return;
 if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>14){
   scatter(e.clientX,e.clientY,140);drag={x:e.clientX,y:e.clientY,moved:true};
 }
};
c.onpointerup=e=>{if(drag&&!drag.moved)feed(e.clientX,e.clientY);drag=null};
c.onpointercancel=()=>drag=null;
$('#swell').onclick=()=>scatter(W/2,H/2,Math.hypot(W,H)/unit);
$('#dusk').onclick=()=>{night=!night;$('#dusk').setAttribute('aria-pressed',String(night));paint();draw()};
$('#pause').onclick=()=>{
 paused=!paused;$('#pause').textContent=paused?'Resume':'Pause';$('#swell').disabled=paused;
 $('#hint').textContent=paused?'Pond paused':'Tap to feed · Drag to stir';
};
onkeydown=e=>{
 if(e.key==='p')$('#pause').click();
 if(e.key==='m')$('#dusk').click();
 if(e.key.startsWith('Arrow')||(e.code==='Space'&&e.target.tagName!=='BUTTON')){
   e.preventDefault();c.focus();cursor??={x:W/2,y:H/2};
   cursor.x=Math.max(0,Math.min(W,cursor.x+20*((e.key==='ArrowRight')-(e.key==='ArrowLeft'))));
   cursor.y=Math.max(0,Math.min(H,cursor.y+20*((e.key==='ArrowDown')-(e.key==='ArrowUp'))));
   if(e.code==='Space')feed(cursor.x,cursor.y);draw();
 }
};
onresize=resize;draw();requestAnimationFrame(frame);
if(matchMedia('(prefers-reduced-motion: reduce)').matches)$('#pause').click();

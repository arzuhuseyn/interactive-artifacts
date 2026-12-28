'use strict';
const $=s=>document.querySelector(s),c=$('canvas'),g=c.getContext('2d');
const pi=Math.PI,sin=Math.sin,cos=Math.cos,rand=n=>Math.abs(sin(n*37.4+1)*5839)%1;
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const sky=document.createElement('canvas'),b=sky.getContext('2d');
let W,H,dpr,horizon,half,mode='ready',lane=0,x=0,distance=0,clock=0,points=0,chain=0,speed=0,best=0,flash=0,record=false;
let objects=[],next=0,last=0,course=0;
try{
 const n=Number(localStorage.getItem('pass.best'));
 if(Number.isSafeInteger(n)&&n>0)best=n;
}catch{}
function number(n){return String(n).padStart(6,'0')}
function gradient(ctx,y,end,colors){
 const grad=ctx.createLinearGradient(0,y,0,end);
 colors.forEach((v,i)=>grad.addColorStop(i/(colors.length-1),v));return grad;
}
function polygon(ctx,color,...verts){
 ctx.fillStyle=color;ctx.beginPath();
 for(let i=0;i<verts.length;i+=2)ctx.lineTo(verts[i],verts[i+1]);
 ctx.closePath();ctx.fill();
}
function resize(){
 W=c.clientWidth;H=c.clientHeight;horizon=H*.49;half=Math.min(W*.66,H*1.03);
 dpr=Math.min(devicePixelRatio,2);
 c.width=sky.width=Math.round(W*dpr);c.height=sky.height=Math.round(H*dpr);
 b.setTransform(dpr,0,0,dpr,0,0);
 b.fillStyle=gradient(b,0,horizon,['#1a0948','#561887','#ff4e84','#ff9061']);b.fillRect(0,0,W,horizon+2);
 for(let i=0;i<180;i++){
   b.fillStyle=i%4?'#ffe9e58c':'#fff';b.fillRect(rand(i)*W,rand(i+230)*horizon*.68,i%3+1,1);
 }
 const sunX=W*.69,sunY=H*.325,r=Math.min(H*.205,W*.224);
 const haze=b.createRadialGradient(sunX,sunY,r*.5,sunX,sunY,r*2.15);
 haze.addColorStop(0,'#ffb428dd');haze.addColorStop(1,'#ff474000');
 b.fillStyle=haze;b.fillRect(0,0,W,horizon);
 b.save();b.beginPath();b.arc(sunX,sunY,r,0,pi*2);b.clip();
 b.fillStyle=gradient(b,sunY-r,sunY+r,['#fffaae','#ffcd48','#ff6f56','#ff2860']);
 b.fillRect(sunX-r,sunY-r,r*2,r*.84);
 for(let j=0;j<12;j++)b.fillRect(sunX-r,sunY+r*(-.16+j*.1),r*2,r*(.09-j*.005));
 b.restore();
 for(let j=0;j<3;j++){
   let prev=horizon;
   for(let i=0;i<=54;i++){
     const px=W*i/54;
     const height=(.12+.6*Math.abs(i/54-.5))*(.36+rand(i+9*j)*.4+.2*cos(i*.66+j))*(1-j*.25);
     const py=horizon-H*height;
     polygon(b,['#b4388f','#5e247f','#30175b'][j],px-W/54,prev,px,py,px,horizon,px-W/54,horizon);
     if(py<prev)polygon(b,['#f66b9c','#ad479d','#6d3697'][j],px-W/54,prev,px,py,px-W/80,prev+H*.026);
     prev=py;
   }
 }
 for(let i=0;i<106;i++){
   const px=rand(i)*W,w=4+rand(i+303)*W*.03,h=(.01+rand(i+65)*.08)*H;
   b.fillStyle='#24134a';b.fillRect(px,horizon-h,w,h+1);
   if(i%3===0){b.fillRect(px+w*.5,horizon-h-12,1,13);b.fillStyle='#ff838a';b.fillRect(px+w*.5,horizon-h-12,2,2)}
   for(let j=2;j<h;j+=5){
     b.fillStyle=i%4?'#cc5399':'#7df1ff';b.fillRect(px+2,horizon-j,Math.max(1,w*.32),1);
   }
 }
 const shade=b.createLinearGradient(0,0,W,0);
 shade.addColorStop(0,'#1a103388');shade.addColorStop(.55,'#1a103300');b.fillStyle=shade;b.fillRect(0,0,W,horizon);
 draw();
}
function center(q){
 return W/2+half*(1-q)*(1-q)*(.28*sin(distance*.009+.5)+.1*sin(distance*.021))-.11*half*x;
}
function roadY(q){return horizon+H*.51*q}
function road(){
 g.fillStyle=gradient(g,horizon,H,['#562169','#1a0d3b','#090822']);g.fillRect(0,horizon,W,H);
 const phase=distance%12;
 for(let j=0;j<36;j++){
   const q=18/(18+j*12-phase);
   g.fillStyle='#cb54c456';g.fillRect(0,roadY(q),W,1.5);
 }
 for(let i=-16;i<=16;i++){
   polygon(g,'#ae46a077',center(0),horizon,center(1)+i*half*.23,H,center(1)+i*half*.23+2,H);
 }
 const paint=gradient(g,horizon,H,['#764177','#362053','#191630']);
 for(let i=0;i<100;i++){
   const q=i/100,v=(i+1)/100,ca=center(q),cb=center(v),y=roadY(q),z=roadY(v)+1;
   function band(a,b,col){polygon(g,col,ca+half*q*a,y,ca+half*q*b,y,cb+half*v*b,z,cb+half*v*a,z)}
   const stripe=Math.floor((18/(q+.005)+distance)/7)%2;
   band(-1,1,paint);
   for(const s of [-1,1]){
     band(s,s*1.076,stripe?'#fb478c':'#ffaf81');
     band(s*.968,s*.982,'#ffdaed');
     if(!stripe)band(s*.326,s*.34,'#c9a9dc');
   }
 }
}
function palm(px,py,w,side){
 g.save();g.translate(px,py);g.scale(w*side,w);
 const ink='#170d37';
 polygon(g,ink,-.02,0,.035,0,.14,-.94,.11,-.94);
 for(let j=0;j<9;j++){
   const a=j*.71;
   g.beginPath();g.moveTo(.12,-.91);
   g.quadraticCurveTo(.12+.26*cos(a),-1.08+sin(a)*.28,.12+.53*cos(a),-.84+sin(a)*.28);
   g.quadraticCurveTo(.12+.27*cos(a),-.96+sin(a)*.21,.12,-.91);g.fill();
 }
 g.restore();
}
function car(cx,cy,w,color,hero){
 g.save();g.translate(cx,cy);g.scale(w/100,w/100);
 const shape=(col,...v)=>polygon(g,col,...v);
 g.fillStyle='#0f0929';g.fillRect(-47,-17,18,17);g.fillRect(29,-17,18,17);
 g.shadowColor=hero?'#3efcfb':'#ff316a';g.shadowBlur=hero?18:6;
 g.fillStyle=hero?'#67ffff':'#e63788';g.fillRect(-41,-6,82,2);g.shadowBlur=0;
 shape(color,-50,-11,-49,-26,-35,-33,-27,-46,27,-46,35,-33,49,-26,50,-11,35,-6,-35,-6);
 shape('#2c1649',-31,-32,-24,-44,24,-44,31,-32);
 shape('#74409a',-22,-43,18,-43,-6,-37,-26,-37);
 shape('#120e31',-48,-25,48,-25,45,-11,-45,-11);
 shape('#fff2c8',-46,-26,-31,-31,31,-31,45,-26,37,-28,-36,-28);
 for(const side of [-1,1]){
   g.shadowColor='#ff004c';g.shadowBlur=9;g.fillStyle='#ff174f';g.fillRect(side*43,-23,-side*29,8);
   g.shadowBlur=0;g.fillStyle='#ffd2a3';g.fillRect(side*42,-21,-side*26,2);
   if(hero){
     shape('#fc7545',side*21,-7,side*30,-7,side*25,2+Math.random()*10);
     g.fillStyle='#272042';g.fillRect(side*35,-36,3,7);
   }
 }
 if(hero){g.fillStyle='#29143e';g.fillRect(-44,-38,88,3);g.fillStyle='#ffdee6';g.fillRect(-43,-38,86,1)}
 g.fillStyle='#fffbcf';g.fillRect(-9,-19,18,6);g.fillStyle='#250a46';g.font='bold 5px monospace';g.textAlign='center';g.fillText('IA-01',0,-14);
 g.restore();
}
function draw(){
 g.setTransform(1,0,0,1,0,0);g.drawImage(sky,0,0);
 g.setTransform(dpr,0,0,dpr,0,0);road();
 for(let i=17;i>=0;i--){
   const q=18/(18+i*19-distance%19);
   if(q>1.3)continue;
   for(const sign of [-1,1]){
     const px=center(q)+sign*half*1.17*q,py=roadY(q);
     if((i+Math.floor(distance/19))%2===0)palm(px,py,q*H*.64,sign);
     g.fillStyle='#ff62a9';g.fillRect(px,py-q*H*.13,3*q,q*H*.13);
     g.fillStyle='#ffdf8d';g.fillRect(px,py-q*H*.13,4*q,5*q);
   }
 }
 for(const item of [...objects].sort((a,b)=>b.z-a.z)){
   const q=18/(24+item.z),px=center(q)+item.lane*half*q*.66,py=roadY(q),w=half*q;
   if(item.gate){
     g.strokeStyle='#5dfff7';g.shadowColor='#40fbff';g.shadowBlur=10;g.lineWidth=Math.max(1,w*.02);
     g.beginPath();g.moveTo(px-w*.3,py);g.lineTo(px-w*.3,py-w*.28);g.lineTo(px-w*.22,py-w*.36);
     g.lineTo(px+w*.22,py-w*.36);g.lineTo(px+w*.3,py-w*.28);g.lineTo(px+w*.3,py);g.stroke();g.shadowBlur=0;
     polygon(g,'#95fff4',px,py-w*.28,px+w*.054,py-w*.2,px,py-w*.12,px-w*.054,py-w*.2);
   }else car(px,py,w*.395,item.color,false);
 }
 car(center(.75)+x*half*.495,roadY(.75),half*.315,'#edd5ff',true);
 if(mode!=='racing'){
   g.fillStyle='#10062128';g.fillRect(0,0,W,H);
 }
}
function add(){
 const row=objects.length?Math.max(...objects.map(o=>o.z)):0;
 const n=next++,gate=n%3!==1,track=n===0?0:Math.floor(rand(n+course)*3)-1;
 objects.push({lane:track,gate,z:row+60,color:n%2?'#ff8b38':'#f04598'});
 if(n>1&&gate&&n%2===0)objects.push({lane:track===1?0:track+1,z:row+60,gate:false,color:'#fa6498'});
}
function reset(){
 distance=clock=chain=points=x=lane=next=flash=0;speed=96;objects=[];record=false;course=Math.floor(Math.random()*10000);
 for(let i=0;i<5;i++)add();
}
function hud(){
 $('#score').textContent=number(Math.floor(points));$('#best').textContent=number(best);
 $('#km').textContent=String(Math.round(speed)).padStart(3,'0');
}
function begin(){
 if(mode!=='paused')reset();
 mode='racing';$('main').hidden=true;$('#pause').hidden=false;$('#bonus').textContent='';
 last=performance.now();hud();
}
function stop(crash){
 if(mode!=='racing')return;
 save();
 mode=crash?'over':'paused';
 $('main').hidden=false;$('#pause').hidden=true;$('#bonus').textContent='';
 $('#label').textContent=crash?(record?'NEW RECORD':'RUN ENDED'):'PIT STOP';
 $('h1').textContent=crash?'Crash!':'Paused';
 $('#info').textContent=Math.floor(points)+' points · '+Math.floor(distance)+' metres';
 $('#go').textContent=crash?'Race again ↗':'Resume ↗';
 $('#go').focus({preventScroll:true});draw();
}
function advance(dt){
 clock+=dt;speed=Math.min(245,96+clock*3.1);const step=speed*dt/3.6;
 distance+=step;points+=step;flash-=dt;
 if(flash<=0)$('#bonus').textContent='';
 x+=(lane-x)*(1-Math.exp(-dt*12));
 let crash=false;
 for(const item of objects){
   item.z-=step;
   if(item.z<=0&&Math.abs(item.lane-x)<(item.gate?.5:.48)){
     if(!item.gate)crash=true;
     else{
       chain=Math.min(5,chain+1);points+=chain*100;flash=.74;$('#bonus').textContent='+'+chain*100+'  ×'+chain;
     }
   }else if(item.z<=0&&item.gate)chain=0;
 }
 objects=objects.filter(item=>item.z>0);
 if(!objects.length||objects.at(-1).z<245)add();
 const now=Math.floor(points);
 if(now>best){
   best=now;record=true;
   save();
 }
 hud();if(crash)stop(true);
}
function save(){try{localStorage.setItem('pass.best',String(best))}catch{}}
function steer(direction){
 if(mode==='racing')lane=Math.max(-1,Math.min(1,lane+direction));
}
$('#go').onclick=begin;$('#pause').onclick=()=>stop(false);
$('#left').onclick=()=>steer(-1);$('#right').onclick=()=>steer(1);
c.onpointerdown=e=>steer(e.clientX<W/2?-1:1);
onkeydown=e=>{
 if(e.repeat)return;
 if(e.code==='Space'||e.code==='Enter'){
   if(e.target.tagName==='BUTTON'&&e.code==='Enter')return;
   e.preventDefault();if(mode!=='racing')begin();else stop(false);
 }
 if(e.key.toLowerCase()==='p'){if(mode==='racing')stop(false);else if(mode==='paused')begin()}
 if(['ArrowLeft','a','A'].includes(e.key))steer(-1);
 if(['ArrowRight','d','D'].includes(e.key))steer(1);
};
onblur=()=>{if(mode==='racing')stop(false);save()};
onpagehide=save;onresize=resize;
objects=[{z:29,lane:1,gate:true},{z:70,lane:-1,gate:false,color:'#ff625a'}];
resize();hud();
requestAnimationFrame(function tick(ms){
 const dt=Math.max(0,Math.min(.06,(ms-last)/1000));
 if(dt>=1/90){
   last=ms;
   if(mode==='racing'){advance(dt);draw()}
   else if(mode==='ready'&&!reduced){distance+=dt*6;draw()}
 }
 requestAnimationFrame(tick);
});

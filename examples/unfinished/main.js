'use strict';
const $=s=>document.querySelector(s), canvas=$('canvas'),g=canvas.getContext('2d');
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const scenes=[
 ['Prologue','Unfinished<br><em>Consciousness</em>','When did you finish becoming you?\nTry to catch the moment a perception turns into a story.','Move through the portrait · click to scatter'],
 ['Perception','Which face<br>is <em>closer?</em>','Follow the orange corner. Is it pointing toward you or away? Hold that reading, then try the other one.','Choose a reading · click the cube to flip'],
 ['Time','How long<br>is <em>now?</em>','Draw a slow circle. The white point is your hand. The violet point is where your hand used to be.','Draw here · adjust the delay'],
 ['Memory','Keep this<br><em>landscape.</em>','Take in the horizon. When you’re ready, close the shutter. You’ll be asked about one detail.','Study the scene · close the shutter'],
 ['Coda','Still<br><em>becoming.</em>','', 'Touch the portrait to begin dissolving it']
];
let page=0,reading=0,delay=420,answer='',shut=false,burst=-9000,clock=0;
let point={x:0,y:0},inside=false,trail=[],drawn=false;
const tau=Math.PI*2,ink='#fff6df',orange='#ff7147',violet='#ac93ff';
function action(label,fn){
 const b=document.createElement('button');b.textContent=label;b.onclick=fn;$('#choices').append(b);return b;
}
function flip(direction){
 reading=direction;
 [...$('#choices').children].forEach((el,i)=>el.setAttribute('aria-pressed',String(i===(reading===1?0:1))));
 $('#response').textContent='The lines stayed put. Only the depth cue changed. Can you flip it back with your eyes alone?';
 burst=clock;
}
function shutter(){
 shut=true;$('#next').disabled=true;$('#choices').replaceChildren();$('h1').innerHTML='What was<br><em>over the sea?</em>';
 $('#copy').textContent='Which of these do you remember seeing above the water?';
 $('figcaption').textContent='Choose from memory';
 for(const item of ['A moon','Two birds','Neither'])action(item,()=>{
   answer=item;shut=false;$('#next').disabled=false;$('#choices').replaceChildren();
   $('#response').textContent=(item==='Neither'?'You caught it. ':'Look again. ')+'There was only a reflection. Did you put a light in the sky to explain it?';
   $('figcaption').textContent='The original scene';
 });
}
function go(n){
 if(n<0||n>=scenes.length)return;
 page=n;shut=false;inside=false;trail=[];burst=-9000;
 const [name,title,copy,caption]=scenes[n];
 $('#chapter').textContent='0'+(n+1)+' / 05';
 $('small').textContent='0'+(n+1)+'  —  '+name;
 $('h1').innerHTML=title;$('#copy').textContent=copy;$('figcaption').textContent=caption;
 $('#response').textContent='';$('#choices').replaceChildren();
 $('#back').disabled=!n;$('#next').disabled=false;
 $('#next').textContent=['Begin  ↗','Continue  →','Continue  →','Coda  →','Replay  ↻'][n];
 [...$('nav').children].forEach((b,i)=>b.setAttribute('aria-current',String(i===n)));
 if(n===1){
   action('Toward me',()=>flip(1));action('Away from me',()=>flip(-1));
   if(reading)flip(reading);
 }
 if(n===2){
   const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=1400;slider.step=20;slider.value=delay;
   slider.setAttribute('aria-label','Delay in milliseconds');
   const out=document.createElement('output');
   slider.oninput=()=>{delay=+slider.value;out.textContent=delay+' ms';$('#response').textContent='At what delay does the second point start to feel like someone else?'};
   out.textContent=delay+' ms';$('#choices').append(slider,out);
 }
 if(n===3){answer='';action('Close shutter',shutter)}
 if(n===4){
   $('#copy').textContent=[
     reading?'A corner turned '+(reading===1?'toward you.':'away from you.'):'A cube kept both possibilities.',
     drawn?'Your hand left an echo of '+delay+' ms.':'Time passed without a mark.',
     answer?({'A moon':'You made a moon from its reflection.','Two birds':'You gave the empty sky two birds.',Neither:'You left the empty sky empty.'})[answer]:'A horizon went unrecorded.'
   ].join('\n');
   $('#response').textContent='You can revisit every frame. Can you revisit the person who first saw it?';
 }
 window.scrollTo(0,0);
}
scenes.forEach(([name],i)=>{
 const b=document.createElement('button');b.setAttribute('aria-label',name);b.onclick=()=>go(i);$('nav').append(b);
});
$('#back').onclick=()=>go(page-1);
$('#next').onclick=()=>{
 if(page===3&&!answer){shutter();return}
 if(page===4){reading=0;delay=420;answer='';drawn=false;go(0)}
 else go(page+1);
};
onkeydown=e=>{
 if(e.target.matches('input'))return;
 if(e.key==='ArrowRight')$('#next').click();
 if(e.key==='ArrowLeft')$('#back').click();
};
function track(e){
 const r=canvas.getBoundingClientRect(),scale=600/Math.min(r.width,r.height);
 point={x:(e.clientX-r.left-r.width/2)*scale,y:(e.clientY-r.top-r.height/2)*scale};
 inside=true;if(page===2)drawn=true;
}
canvas.onpointermove=track;
canvas.onpointerleave=()=>inside=false;
canvas.onpointerdown=e=>{
 track(e);burst=clock;
 if(page===1)flip(reading===1?-1:1);
};
canvas.onkeydown=e=>{
 if(e.key==='Enter'||e.key===' '){e.preventDefault();burst=clock;if(page===1)flip(reading===1?-1:1)}
};
function dot(x,y,r,c){
 g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill();
}
function line(x,y,u,v,color,w=1){
 g.strokeStyle=color;g.lineWidth=w;g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();
}
function glow(x,y,r,c){
 const gradient=g.createRadialGradient(x,y,0,x,y,r);gradient.addColorStop(0,c);gradient.addColorStop(1,'transparent');dot(x,y,r,gradient);
}
// Sample a drawn silhouette once. Each strand can separate from its neighbours.
const face=new Path2D('M-110 255 Q-102 183 -122 144 Q-189 73 -178 -51 C-179 -194 -64 -248 30 -228 Q167 -216 174 -81 Q175 -62 162 -36 Q161 -24 202 26 Q211 42 167 43 L165 62 Q181 73 154 81 Q177 85 157 100 Q148 106 155 124 Q165 163 103 159 L56 156 Q33 179 82 256 Z');
const rows=[];
for(let y=-232;y<256;y+=3){
 let a=-201,b=206;
 while(a<b&&!g.isPointInPath(face,a,y))a++;
 while(b>a&&!g.isPointInPath(face,b,y))b--;
 if(a<b)rows.push([a,b,y]);
}
function portrait(t){
 const end=page===4;
 const impulse=Math.max(0,1-(clock-burst)/1600);
 glow(8,-30,300,'#512fc18c');
 g.save();g.rotate(-.27);
 g.strokeStyle='#ad9af33a';g.lineWidth=.8;
 for(let i=0;i<4;i++){g.beginPath();g.ellipse(0,0,226+i*15,250-i*26,0,0,tau);g.stroke()}
 g.restore();
 const sunX=end?-90:72;
 glow(sunX,-95,190,'#ff401d99');dot(sunX,-95,101,orange);
 const fill=g.createLinearGradient(-165,120,128,-145);
 fill.addColorStop(0,'#2c1f73');fill.addColorStop(.43,'#8368ff');fill.addColorStop(.8,'#d3bdff');fill.addColorStop(1,'#ffdfbf');
 g.fillStyle=fill;
 for(const [a,b,y] of rows){
   const drift=Math.sin(y*.08+t)*3+Math.sin(y*.54+t)*1.5;
   for(let x=a;x<b;x+=2.9){
     const u=(x-a)/(b-a);
     const phase=x*.024+y*.016+t;
     const noise=Math.sin(x*34.7+y*71.3);
     const wave=16*Math.sin(phase)+9*Math.sin(x*.041-t+y*.011);
     const curve=wave*Math.sin(u*Math.PI);
     const dx=x-point.x,dy=y-point.y;
     const force=inside?Math.max(0,1-(dx*dx+dy*dy)/9300):0;
     const scatter=impulse*130+(end?38:4)*(1-u)**2;
     const px=x+drift+noise*scatter+dx*force*.85;
     const py=y+curve+Math.sin(x*43+y)*scatter+dy*force*.85;
     g.globalAlpha=.48+.32*Math.sin(phase*1.6)+.19*noise;
     g.fillRect(px,py,2.7,1.9);
   }
 }
 g.globalAlpha=1;
 for(let i=0;i<440;i++){
   const x=260*Math.sin(i*31.113+t*.07),y=254*Math.cos(i*44.021);
   g.fillStyle=i%4?'#d7c7ff75':orange;g.fillRect(x,y,1.25,1.25);
 }
 g.save();g.translate(0,-14);g.rotate(-.31);
 g.beginPath();g.ellipse(0,0,293,59,0,0,Math.PI);g.lineWidth=1.2;g.strokeStyle=ink;g.stroke();
 dot(293*Math.cos(1.6+Math.sin(t*.55)),59*Math.sin(1.6+Math.sin(t*.55)),5,ink);
 g.restore();
}
function cube(t){
 glow(0,0,295,'#5130bdad');
 for(let i=0;i<180;i++){
   const a=i*tau/180+t*.03;
   line(247*Math.cos(a),247*Math.sin(a),252*Math.cos(a),252*Math.sin(a),'#9489d4',.65);
 }
 const corners=[[-192,-64],[64,-64],[64,192],[-192,192],[-64,-192],[192,-192],[192,64],[-64,64]];
 for(const face of [0,4]){
   const front=reading===(face===0?1:-1);
   if(front){g.fillStyle='#885cff38';g.fillRect(...corners[face],256,256)}
   for(let i=0;i<4;i++){
     line(...corners[i+face],...corners[(i+1)%4+face],front?ink:reading?'#8f78df':'#ddd4ff',front?4:2);
     if(!face)line(...corners[i],...corners[i+4],violet,2);
   }
 }
 for(const v of corners)dot(...v,4,ink);
 glow(64,-64,58,'#ff5429');dot(64,-64,13+2*Math.cos(t*2),orange);
}
function echo(t){
 const p=inside?point:{x:180*Math.sin(t*1.6),y:116*Math.sin(t*3.2)};
 trail.push({...p,at:clock});
 while(trail[0].at<clock-3400)trail.shift();
 const past=trail.find(v=>v.at>=clock-delay)||p;
 for(let i=0;i<5;i++){
   g.strokeStyle='#8365df38';g.lineWidth=1;g.beginPath();g.arc(0,0,50+i*50,0,tau);g.stroke();
 }
 trail.forEach((v,i)=>{
   const prev=trail[i-1];
   if(!prev)return;
   g.globalAlpha=Math.max(0,1-(clock-v.at)/3400);
   line(prev.x,prev.y,v.x,v.y,v.at<past.at?violet:orange,2.4);
 });
 g.globalAlpha=1;
 glow(past.x,past.y,62,'#794aff');dot(past.x,past.y,10,violet);
 glow(p.x,p.y,42,'#ff7049');dot(p.x,p.y,7,ink);
}
function sea(t){
 g.save();g.beginPath();g.arc(0,0,246,0,tau);g.clip();
 if(shut){
   g.fillStyle='#171329';g.fillRect(-250,-250,500,500);
   for(let i=-250;i<250;i+=7)line(-250,i,250,i,'#8578ad',.55);
   dot(0,0,10,orange);
 }else{
   const sky=g.createLinearGradient(0,-250,0,250);
   ['#19133c','#7655ae','#fc8a63','#492d6b','#121025'].forEach((c,i)=>sky.addColorStop(i/4,c));
   g.fillStyle=sky;g.fillRect(-250,-250,500,500);
   for(let j=0;j<3;j++){
     g.fillStyle=['#b85d6c','#713960','#35204e'][j];g.beginPath();g.moveTo(-250,3);
     for(let x=-250;x<=250;x++)g.lineTo(x,-(Math.abs(x-42)*.26+Math.sin(x*.038+j*4)*12+Math.sin(x*.18)*3+24)*(1-j*.28));
     g.lineTo(250,3);g.fill();
   }
   for(let i=0;i<800;i++){
     const y=4+(i*137)%250,x=244*Math.sin(52*i+t*.08);
     line(x,y,x+14,y,'#ffc6d233',.65);
   }
   for(let i=0;i<100;i++){
     const y=4+2*i,x=43+(11+i*.5)*Math.sin(i*12.98+t);
     line(x-21,y,x+15,y,i%3?'#ffc68e':'#ffe6b7',1.45);
   }
 }
 g.restore();
}
function frame(ms){
 clock=ms;
 const {width:w,height:h}=canvas.getBoundingClientRect();
 const ratio=Math.min(2,devicePixelRatio);
 if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
   canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
 }
 const scale=ratio*Math.min(w,h)/600;
 g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,canvas.width,canvas.height);
 g.setTransform(scale,0,0,scale,canvas.width/2,canvas.height/2);
 [portrait,cube,echo,sea,portrait][page](reduce?1:ms/1000);
 requestAnimationFrame(frame);
}
go(0);requestAnimationFrame(frame);

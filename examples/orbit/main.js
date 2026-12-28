'use strict';
const canvas=document.querySelector('canvas'), ctx=canvas.getContext('2d');
const $=id=>document.getElementById(id);
const slider=document.querySelector('input');
const colors=['#8af5dd','#ffb46f','#a59aff','#f884ba','#82d7ff'];
let bodies=[],serial=0,gravity=1,paused=false,drag;
function count(){ document.querySelector('output').value=bodies.length+(bodies.length===1?' comet':' comets'); }
function add(x,y,vx,vy){
  if(bodies.length>=24) bodies.shift();
  bodies.push({x,y,vx,vy,color:colors[serial++%colors.length],trail:[]});
  count();
}
function reset(){
  bodies=[]; serial=0; gravity=1; slider.value=100; slider.oninput();
  paused=false; $('pause').textContent='Pause';
  for(let i=0;i<5;i++){
    const r=115+50*i, a=i*2.4, speed=Math.sqrt(6000000/r)*.91;
    add(r*Math.cos(a),r*Math.sin(a),-speed*Math.sin(a),speed*Math.cos(a));
  }
  for(let i=0;i<280;i++) advance(1/60);
}
function advance(dt){
  for(const b of bodies){
    for(let i=0;i<4;i++){
      const acc=6000000*gravity/(b.x*b.x+b.y*b.y+400)**1.5;
      b.vx-=b.x*acc*dt/4; b.vy-=b.y*acc*dt/4;
      b.x+=b.vx*dt/4; b.y+=b.vy*dt/4;
    }
    b.trail.push([b.x,b.y]);
    if(b.trail.length>380) b.trail.shift();
  }
  if(bodies.some(b=>Math.hypot(b.x,b.y)>750)){
    bodies=bodies.filter(b=>Math.hypot(b.x,b.y)<=750);
    count();
  }
}
function dot(x,y,r,color){
  ctx.fillStyle=color;
  ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
}
ctx.translate(550,375);
const halo=ctx.createRadialGradient(0,0,12,0,0,100);
halo.addColorStop(0,'#ffb35588');
halo.addColorStop(1,'#ff9b4200');
function render(){
  // Match object-fit: contain while preserving the 1100 × 750 simulation.
  const fit=Math.min(canvas.clientWidth/22,canvas.clientHeight/15);
  const unit=Math.max(1,Math.ceil(fit*Math.min(devicePixelRatio,2)));
  if(canvas.width!==22*unit){
    canvas.width=22*unit;
    canvas.height=15*unit;
    ctx.setTransform(unit/50,0,0,unit/50,canvas.width/2,canvas.height/2);
  }
  ctx.clearRect(-550,-375,1100,750);
  for(let i=0;i<270;i++) dot((i*389)%1100-550,(i*i*61)%751-375,.6+i%3*.34,'#c1def066');
  ctx.lineWidth=1; ctx.strokeStyle='#93c4ea23';
  for(let r=100;r<550;r+=75){
    ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.stroke();
  }
  dot(0,0,100,halo);dot(0,0,18,'#ffbe64');dot(-2,-2,15,'#fff2bb');
  for(const b of bodies){
    ctx.strokeStyle=b.color; ctx.lineWidth=2;
    const trail=b.trail;
    for(let j=0;j<trail.length-1;j+=20){
      ctx.globalAlpha=.1+.9*j/trail.length;
      ctx.beginPath();ctx.moveTo(...trail[j]);
      for(let k=j+1;k<=j+20 && k<trail.length;k++) ctx.lineTo(...trail[k]);
      ctx.stroke();
    }
    ctx.globalAlpha=1;
    dot(b.x,b.y,14,b.color+'30');dot(b.x,b.y,6,b.color);
  }
  if(drag){
    ctx.strokeStyle='white';ctx.beginPath();ctx.moveTo(drag.x,drag.y);ctx.lineTo(drag.end.x,drag.end.y);ctx.stroke();
    dot(drag.x,drag.y,6,'white');
  }
}
function point(e){
  const r=canvas.getBoundingClientRect(), scale=Math.min(r.width/1100,r.height/750);
  return {x:(e.clientX-r.left-r.width/2)/scale,y:(e.clientY-r.top-r.height/2)/scale};
}
canvas.onpointerdown=e=>{
  const p=point(e);
  if(Math.abs(p.x)>550||Math.abs(p.y)>375) return;
  canvas.setPointerCapture(e.pointerId);
  drag={...p,end:p};
};
canvas.onpointermove=e=>{ if(drag) drag.end=point(e); };
canvas.onpointerup=e=>{
  if(!drag) return;
  const p=point(e), dx=p.x-drag.x,dy=p.y-drag.y;
  const scale=Math.min(1.6,400/Math.max(1,Math.hypot(dx,dy)));
  add(drag.x,drag.y,dx*scale,dy*scale);
  drag=null;
};
canvas.onpointercancel=()=>{ drag=null; };
slider.oninput=()=>{gravity=Number(slider.value)/100;document.querySelector('b').textContent=slider.value+'%';};
$('pause').onclick=()=>{ paused=!paused; $('pause').textContent=paused?'Resume':'Pause'; };
$('clear').onclick=()=>{ bodies=[]; count(); };
$('reset').onclick=reset;
reset();
let previous=performance.now();
function frame(now){
  if(!paused) advance(Math.min(.04,(now-previous)/1000));
  previous=now;
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

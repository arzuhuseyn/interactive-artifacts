'use strict';
const $ = id => document.getElementById(id);
const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
const card = $('start'), pause = $('pause');
const sky = ctx.createLinearGradient(0,0,0,810);
['#605299','#d9778e','#ffb77a','#ffdf9c'].forEach((color,i)=>sky.addColorStop(i/3,color));
let mode='ready', y=400, vy=0, distance=0, gates=[], points=0, best=0;
const recordKey='gust.best.v1';
try {
  const saved=Number(localStorage.getItem(recordKey));
  if(Number.isSafeInteger(saved) && saved>0) best=saved;
} catch { /* Storage is optional. */ }
$('best').textContent=best;
function polygon(color,...coords){
  ctx.fillStyle=color;
  ctx.beginPath();
  for(let i=0;i<coords.length;i+=2) ctx.lineTo(coords[i],coords[i+1]);
  ctx.closePath();
  ctx.fill();
}
function circle(x,y,r,color){
  ctx.fillStyle=color;
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fill();
}
function render(t){
  // Keep the 1080 × 810 flight coordinates independent of display density.
  const unit=Math.max(1,Math.ceil(canvas.clientWidth*Math.min(devicePixelRatio,2)/4));
  if(canvas.width!==4*unit){
    canvas.width=4*unit;
    canvas.height=3*unit;
    ctx.setTransform(unit/270,0,0,unit/270,0,0);
  }
  ctx.fillStyle=sky;
  ctx.fillRect(0,0,1080,810);
  for(let i=0;i<60;i++) circle((i*307)%1080,(i*i*41)%350,1.6+Math.sin(t+i),'#fff3d4aa');
  for(const r of [168,133,98]) circle(805,345,r,r===98?'#ffebae':'#ffce8b35');
  ['#cb767e','#975978','#553f68','#312d52'].forEach((color,i)=>{
    const step=230+i*34, offset=distance*(i+1)*.095;
    for(let k=Math.floor(offset/step)-1;k<offset/step+1080/step+2;k++){
      const x=k*step-offset, h=485+i*76+60*Math.sin(k*47+i);
      polygon(color,x-step,810,x,h,x+step,810);
      polygon('#ffe4b81a',x,h,x+step,810,x+step*.48,810);
    }
  });
  for(const gate of gates){
    for(const dir of [-1,1]){
      ctx.save();
      ctx.translate(gate.x,gate.y+dir*gate.gap);
      ctx.scale(1,dir);
      polygon('#372949',-40,850,-40,48,0,0,40,48,40,850);
      polygon('#674060',0,0,40,48,40,850,0,850);
      polygon('#ffc47a',-40,48,0,0,40,48,0,22);
      ctx.fillStyle='#ed8967';
      ctx.fillRect(-40,62,80,6);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.translate(222,y);
  ctx.rotate(Math.atan(vy/630));
  polygon('#ff744b',-38,17,6,-6,32,1,-9,20);
  polygon('#fffbea',-39,-20,32,1,-12,8);
  polygon('#ffd08a',-12,8,32,1,-21,23);
  polygon('#fff8e4',-22,22,32,1,-3,25);
  ctx.restore();
}
function play(){
  if(mode==='paused'){ mode='flying'; }
  else {
    if(mode!=='flying'){
      y=400; points=0; distance=0; gates=[{x:810,y:370,gap:152}]; $('score').textContent=0;
    }
    mode='flying'; vy=-415;
  }
  card.hidden=true;
  pause.disabled=false;
  pause.textContent='Pause';
}
function stop(state){
  mode=state;
  card.hidden=false;
  card.querySelector('span').textContent=mode==='paused'?'Wind on hold':points+' gates cleared';
  card.querySelector('em').textContent=mode==='paused'?'Resume':'Fly again ↗';
  pause.disabled=mode==='over';
  pause.textContent=mode==='paused'?'Resume':'Pause';
}
function toggle(){ if(mode==='flying') stop('paused'); else if(mode==='paused') play(); }
function step(dt){
  vy+=1180*dt;
  y+=vy*dt;
  const dx=dt*Math.min(415,255+points*6);
  distance+=dx;
  if(y<16||y>794) return stop('over');
  for(const g of gates){
    g.x-=dx;
    const x=Math.abs(g.x-222);
    if(x<59 && Math.abs(y-g.y)>g.gap-15+Math.max(0,x-18)*1.2) return stop('over');
    if(!g.passed && g.x<163){
      g.passed=true;
      $('score').textContent=++points;
      if(points>best){
        best=points;
        $('best').textContent=best;
        try { localStorage.setItem(recordKey,String(best)); } catch { /* Keep the in-memory record. */ }
      }
    }
  }
  const last=gates.at(-1);
  if(last.x<750) gates.push({x:last.x+420,y:Math.max(205,Math.min(605,last.y+340*(Math.random()-.5))),gap:Math.max(108,150-2*points)});
  if(gates[0].x < -45) gates.shift();
}
card.onclick=play;
canvas.onpointerdown=play;
pause.onclick=toggle;
window.addEventListener('keydown',e=>{
  if(e.code==='Space'||e.code==='KeyP'){
    e.preventDefault();
    if(!e.repeat) e.code==='Space'?play():toggle();
  }
});
window.onblur=()=>{ if(mode==='flying') stop('paused'); };
let previous=performance.now();
function frame(now){
  const dt=Math.min(.05,(now-previous)/1000);
  previous=now;
  if(mode==='ready') y=400+18*Math.sin(now*.003);
  for(let i=0;i<5 && mode==='flying';i++) step(dt/5);
  render(now*.001);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

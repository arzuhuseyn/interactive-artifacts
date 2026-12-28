import {worlds} from './worlds.js';
import {stage,globe,circle} from './art.js';
const $=s=>document.querySelector(s);
const planet=worlds.find(w=>location.pathname.endsWith('/'+w.path));
function visitedWorlds(){
  try {
    const names=JSON.parse(localStorage.getItem('visited'));
    if(Array.isArray(names)) return new Set(names.filter(name=>worlds.some(w=>w.name===name)));
  } catch { /* No readable progress. */ }
  return new Set();
}
if(planet){
  const draw=stage($('canvas'));
  const visited=visitedWorlds();
  visited.add(planet.name);
  try { localStorage.setItem('visited',JSON.stringify([...visited])); } catch { /* Storage is optional. */ }
  $('#visited').textContent=visited.size+' / 8 visited';
  const redraw=()=>globe(draw(),planet,0,0,planet.index===5?151:222);
  new ResizeObserver(redraw).observe($('canvas'));redraw();
}else{
  const canvas=$('#map'),draw=stage(canvas),points=[];
  let years=Number(sessionStorage.getItem('epoch')||0),last=performance.now();
  let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const label=()=>$('#pause').textContent=paused?'Resume':'Pause';
  label();$('#pause').onclick=()=>{paused=!paused;label();};
  window.addEventListener('pagehide',()=>sessionStorage.setItem('epoch',years));
  const refresh=()=>$('#visited').textContent=visitedWorlds().size+' / 8 visited';
  window.addEventListener('pageshow',refresh);refresh();
  function frame(t){
    if(!paused) years+=Math.min(.06,(t-last)/1000)*Number($('#rate').value)/100;
    last=t;
    const c=draw();
    const glow=c.createRadialGradient(0,0,10,0,0,118);
    glow.addColorStop(0,'#ffb553bd');glow.addColorStop(1,'#ff712000');
    circle(c,0,0,118,glow);circle(c,0,0,23,'#ffe4a0');
    for(const w of worlds){
      const r=51+w.index*32,a=2*Math.PI*years/w.year+w.index*2.39;
      c.beginPath();c.arc(0,0,r,0,7);c.lineWidth=1;c.strokeStyle='#c2d5ff3e';c.stroke();
      const x=r*Math.cos(a),y=r*Math.sin(a);
      points[w.index]={x,y};
      globe(c,w,x,y,[5,8,9,7,17,14,12,11][w.index]);
    }
    $('output').value=years.toFixed(2)+' yr';
    requestAnimationFrame(frame);
  }
  canvas.onclick=e=>{
    const rect=canvas.getBoundingClientRect();
    const hit=points.findIndex(p=>Math.hypot((e.clientX-rect.left)*600/rect.width-300-p.x,(e.clientY-rect.top)*600/rect.height-300-p.y)<20);
    if(hit>=0) location.href='planets/'+worlds[hit].path;
  };
  requestAnimationFrame(frame);
}

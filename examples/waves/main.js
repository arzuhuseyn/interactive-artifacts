'use strict';
const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const fields = [$('#fa'), $('#fb'), $('#phase')];
const presets = { beats: [3, 3.5, 0], boost: [3, 3, 0], cancel: [3, 3, 180] };
let elapsed = 0, last = 0, frame;
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
const values = () => fields.map(field => field.valueAsNumber);
function draw() {
  const [a,b,phase] = values();
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const scale = Math.min(2, devicePixelRatio);
  if (canvas.width !== Math.round(width*scale) || canvas.height !== Math.round(height*scale)) {
    canvas.width = Math.round(width*scale);
    canvas.height = Math.round(height*scale);
  }
  ctx.setTransform(scale,0,0,scale,0,0);
  ctx.clearRect(0,0,width,height);
  for (let i=0; i<=32; i++) {
    ctx.fillStyle = i%8 ? '#192b43' : '#2c405b';
    ctx.fillRect(Math.floor(i*width/32),0,1,height);
  }
  for (let i=0; i<=8; i++) {
    ctx.fillStyle = i===4 ? '#506480' : '#22334a';
    ctx.fillRect(0,Math.floor(i*height/8),width,1);
  }
  const tau = 2*Math.PI;
  const u = t => Math.sin(tau*a*t);
  const v = t => Math.sin(tau*(b*t+phase/360));
  function trace(fn, color, weight) {
    ctx.beginPath();
    for(let i=0; i<=width; i++) {
      const y = height*(0.5 - 0.225*fn(elapsed+2*i/width));
      ctx.lineTo(i,y);
    }
    ctx.lineWidth = weight;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  if ($('#layers').checked) {
    trace(u,'#69e9da',1.8);
    trace(v,'#ffa279',1.8);
  }
  ctx.shadowBlur = 9;
  ctx.shadowColor = '#b7ccff70';
  trace(t => u(t)+v(t),'#f4f4ff',3);
  ctx.shadowBlur = 0;
}
function update() {
  const [a,b,p] = values();
  fields.forEach((f,i) => {
    const text = i===2 ? p+'°' : f.valueAsNumber.toFixed(2)+' Hz';
    f.previousElementSibling.value = text;
    f.setAttribute('aria-valuetext',text);
  });
  document.querySelectorAll('[data-preset]').forEach(button => {
    button.setAttribute('aria-pressed',presets[button.dataset.preset].every((v,i)=>v===values()[i]));
  });
  const delta = Math.abs(b-a);
  const amplitude = 2*Math.abs(Math.cos(Math.PI*p/360));
  $('#metric').textContent = delta ? 'Beat rate '+delta.toFixed(2)+' Hz' : 'Amplitude '+amplitude.toFixed(2);
  $('#note').textContent = delta ? 'The waves drift in and out of alignment. Their sum swells every '+(1/delta).toFixed(2)+' s.'
    : p===180 ? 'Opposite phases cancel perfectly. The sum is zero.'
    : p%360===0 ? 'Matching waves reinforce each other and double the amplitude.'
    : 'Equal frequencies produce a steady wave. Change the phase to adjust its amplitude.';
  draw();
}
function tick(now) {
  if(last) elapsed += Math.min(100,now-last)/4000;
  last = now;
  draw();
  frame = requestAnimationFrame(tick);
}
function playback() {
  cancelAnimationFrame(frame);
  last = 0;
  $('#pause').textContent = paused ? 'Play' : 'Pause';
  $('#pause').classList.toggle('still',paused);
  if(!paused) frame = requestAnimationFrame(tick);
}
function preset(name) {
  fields.forEach((f,i)=>f.value=presets[name][i]);
  elapsed = 0;
  update();
}
for(const button of document.querySelectorAll('[data-preset]')) button.onclick=()=>preset(button.dataset.preset);
for(const field of fields) field.oninput=update;
$('#layers').onchange=draw;
$('#pause').onclick=()=>{paused=!paused;playback()};
$('#reset').onclick=()=>{$('#layers').checked=true;preset('beats')};
new ResizeObserver(draw).observe(canvas);
update();
playback();

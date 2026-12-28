'use strict';
// Each move is its own inverse. Tracking the parity of all moves gives a
// valid solution even after an arbitrary detour through the garden.
const patterns=[[12],[6,18],[0,4,12,20,24],[2,6,8,16,18,22],[1,3,7,10,12,14,17,21,23]];
const $ = id=>document.getElementById(id);
let level=0, moves, closed, remaining, hint;
const tiles=Array.from({length:25},(_,i)=>{
  const button=document.createElement('button');
  button.setAttribute('aria-label','Row '+(1+Math.floor(i/5))+', flower '+(i%5+1));
  for(let n=0;n<8;n++) button.append(document.createElement('i'));
  button.onclick=()=>{
    if(!closed.size) return;
    flip(i);
    toggle(remaining,i);
    moves++;
    hint=null;
    render();
  };
  $('garden').append(button);
  return button;
});
function toggle(set,i){ if(!set.delete(i)) set.add(i); }
function flip(i){
  for(let j=0;j<25;j++){
    const dx=Math.abs(i%5-j%5), dy=Math.abs(Math.floor(i/5)-Math.floor(j/5));
    if(dx+dy<=1) toggle(closed,j);
  }
}
function render(){
  try {
    localStorage.setItem('bloom.v1',JSON.stringify({level,moves,remaining:[...remaining]}));
  } catch { /* Keep playing without persistence. */ }
  const done=closed.size===0;
  tiles.forEach((tile,i)=>{
    tile.setAttribute('aria-pressed',String(!closed.has(i)));
    tile.classList.toggle('hint',hint===i);
  });
  document.querySelector('output').value=(done?'In bloom! · ':'')+moves+(moves===1?' move':' moves');
  $('level').textContent='GARDEN 0'+(level+1)+' / 05';
  $('hint').hidden=done;
  $('next').hidden=!done;
  $('next').textContent=level===4?'Play again':'Next garden →';
}
function reset(saved){
  moves=saved?.moves??0; hint=null; closed=new Set();
  remaining=new Set(saved?.remaining??patterns[level]);
  remaining.forEach(flip);
  render();
}
$('next').onclick=()=>{ level=(level+1)%patterns.length; reset(); };
$('reset').onclick=()=>reset();
$('hint').onclick=()=>{ hint=remaining.values().next().value; render(); };
function restore(){
  try {
    const saved=JSON.parse(localStorage.getItem('bloom.v1'));
    if(saved && Number.isInteger(saved.level) && saved.level>=0 && saved.level<patterns.length &&
       Number.isSafeInteger(saved.moves) && saved.moves>=0 &&
       Array.isArray(saved.remaining) && saved.remaining.length<=25 &&
       saved.remaining.every(i=>Number.isInteger(i) && i>=0 && i<25)){
      level=saved.level;
      return saved;
    }
  } catch { /* Start fresh if the save is unreadable. */ }
}
reset(restore());

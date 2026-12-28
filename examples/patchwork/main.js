'use strict';
const colors=['#f5ecda','#ff754e','#ffca45','#25897c','#b9a2ff','#29243c'];
const names=['Cream','Coral','Honey','Jade','Lilac','Ink'];
const board=document.querySelector('#board');
const palette=document.querySelector('#palette');
const statusLine=document.querySelector('output');
const undo=document.querySelector('#undo');
const starter=Array.from({length:144},(_,i)=>{
  const x=i%12,y=Math.floor(i/12),r=Math.floor(x/4)+3*Math.floor(y/4);
  const corners=[0,3].includes(x%4)&&[0,3].includes(y%4);
  const center=[1,2].includes(x%4)&&[1,2].includes(y%4);
  return corners?0:center?[2,5,1][r%3]:[1,4,3,3,1,4,4,3,1][r];
});
let tiles=starter.slice(), color=5, drawing=false;
const historyStack=[];
try {
  const saved=localStorage.getItem('quilt-v1');
  if(saved && /^[0-5]{144}$/.test(saved)){
    tiles=Array.from(saved,Number);
    statusLine.textContent='Restored your quilt';
  }
} catch {statusLine.textContent='Storage unavailable';}
function render(){
  tiles.forEach((value,i)=>{
    const cell=board.children[i];
    cell.style.backgroundColor=colors[value];
    cell.setAttribute('aria-label','Tile '+(i+1)+', '+names[value]);
  });
  undo.disabled=!historyStack.length;
}
function save(){
  render();
  try {
    localStorage.setItem('quilt-v1',tiles.join(''));
    statusLine.textContent='Updated in browser storage';
  } catch {statusLine.textContent='Could not save your changes';}
}
function checkpoint(){
  historyStack.push(tiles.slice());
  if(historyStack.length>40) historyStack.shift();
}
colors.forEach((value,i)=>{
  const button=document.createElement('button');
  button.style.backgroundColor=value;
  button.setAttribute('aria-label',names[i]);
  button.onclick=()=>{
    color=i;
    Array.from(palette.children).forEach((item,n)=>item.setAttribute('aria-pressed',String(n===i)));
  };
  palette.append(button);
});
palette.children[color].click();
tiles.forEach((_,i)=>{
  const button=document.createElement('button');
  function paint(){
    if(tiles[i]!==color){tiles[i]=color;save();}
  }
  button.onpointerdown=e=>{
    if(e.button!==0) return;
    if(button.hasPointerCapture(e.pointerId)) button.releasePointerCapture(e.pointerId);
    drawing=true;checkpoint();paint();
  };
  button.onpointerenter=e=>{if(drawing && e.buttons===1) paint();};
  button.onclick=e=>{if(e.detail===0){checkpoint();paint();}};
  board.append(button);
});
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{drawing=false;});
undo.onclick=()=>{if(historyStack.length){tiles=historyStack.pop();save();}};
document.querySelector('#clear').onclick=()=>{checkpoint();tiles.fill(0);save();};
document.querySelector('#original').onclick=()=>{checkpoint();tiles=starter.slice();save();};
render();

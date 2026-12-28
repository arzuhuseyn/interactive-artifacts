'use strict';
const $ = s => document.querySelector(s);
async function start() {
  const response = await fetch('../data/prints.json');
  if (!response.ok) throw Error('Missing palette data');
  const prints = await response.json();
  let selected = 0;
  function show(step) {
    selected = (selected + step + prints.length) % prints.length;
    const print = prints[selected];
    $('img').src = '../art/'+print.id+'.png';
    $('img').alt = 'Geometric coastal landscape at '+print.time;
    $('h1').textContent = print.name;
    $('#number').textContent = 'PRINT 0'+(selected+1)+' / 03';
    $('time').textContent = print.time;
    $('#palette').replaceChildren(...print.colors.map(color=>{
      const cell=document.createElement('span');
      const swatch=document.createElement('i');
      swatch.style.backgroundColor=color;
      cell.append(swatch,color);
      return cell;
    }));
  }
  $('#next').onclick=()=>show(1);
  $('#prev').onclick=()=>show(-1);
  show(0);
}
start().catch(()=>{ $('h1').textContent='Print unavailable'; });

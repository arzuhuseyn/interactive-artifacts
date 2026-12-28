import {worlds} from './worlds.js';
const $=s=>document.querySelector(s);
if($('#gravity')){
  const {stage,circle}=await import('./art.js');
  const paint=stage($('canvas'));
  const select=$('select'),height=$('input');
  let start=0;
  function reset(){
    start=0;
    const g=9.81*worlds[select.selectedIndex].g;
    $('#height').textContent=height.value+' m';
    $('output').value=Math.sqrt(2*height.value/g).toFixed(2)+' s';
    draw(0);
  }
  function draw(t){
    const c=paint();
    [worlds[2],worlds[select.selectedIndex]].forEach((w,i)=>{
      const x=i?127:-127,y=Math.min(1,.5*9.81*w.g*t*t/height.value);
      c.fillStyle='#eff4ff';c.font='20px system-ui';c.textAlign='center';c.fillText(w.name,x,-228);
      c.fillStyle='#ffffff33';c.fillRect(x-1,-180,2,360);
      c.fillStyle=w.color;c.fillRect(x-82,198,164,5);
      circle(c,x,-180+y*360,18,w.color);
      c.fillText(y===1?'Landed':(t.toFixed(2)+' s'),x,245);
    });
  }
  select.selectedIndex=3; select.onchange=height.oninput=reset;
  $('button').onclick=()=>{start=performance.now();};
  new ResizeObserver(reset).observe($('canvas'));reset();
  function tick(now){if(start){const t=(now-start)/1000;draw(t);if(t>8) start=0;}requestAnimationFrame(tick);}
  requestAnimationFrame(tick);
}else{
  const questions=[
    ['Which planet has the shortest year?',0,[3,0,1]],
    ['Where would a dropped ball land first from the same height in a vacuum?',4,[2,3,4]],
    ['Which ice giant spins nearly on its side?',6,[6,7,5]],
    ['Which world has the Great Red Spot?',4,[5,4,1]]
  ];
  let answers=[];
  try {
    const saved=JSON.parse(localStorage.getItem('quiz'));
    if(Array.isArray(saved) && saved.length<=questions.length &&
       saved.every((choice,i)=>questions[i][2].includes(choice))) answers=saved;
  } catch { /* Start a new quiz. */ }
  function render(){
    try { localStorage.setItem('quiz',JSON.stringify(answers)); } catch { /* Storage is optional. */ }
    const box=$('#choices'),n=answers.length;
    box.replaceChildren();
    const score=answers.filter((v,i)=>v===questions[i][1]).length;
    $('small').textContent=score+' correct / '+questions.length;
    const option=(text,action)=>{
      const button=document.createElement('button');button.textContent=text;button.onclick=action;box.append(button);
    };
    if(n===questions.length){
      $('h2').textContent=score===n?'Perfect orbit.':'Expedition complete.';
      option('Try again',()=>{answers=[];$('p').textContent='';render();});return;
    }
    const [question,key,choices]=questions[n];
    $('h2').textContent=question;
    choices.forEach(i=>option(worlds[i].name,()=>{
      answers.push(i);$('p').textContent=i===key?'Correct!':'It was '+worlds[key].name+'.';render();
    }));
  }
  render();
}

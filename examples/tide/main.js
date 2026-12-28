const $=s=>document.querySelector(s);
const film=$('video'), surf=$('audio'), seek=$('#seek'), mix=$('#mix');
const rates=[1,1.5,2,.5];
let speed=0;
mix.oninput=()=>{surf.volume=Number(mix.value)};
mix.oninput();
function sync(){if(surf.readyState) surf.currentTime=film.currentTime}
$('#play').onclick=async()=>{
  if(!film.paused){film.pause();return}
  $('p').textContent='';
  sync();
  try{await Promise.all([film.play(),surf.play()])}
  catch{film.pause();surf.pause();$('p').textContent='Media playback unavailable.'}
};
film.onplaying=()=>{$('#play').textContent='Pause'};
film.onpause=()=>{surf.pause();$('#play').textContent='Play film'};
film.ontimeupdate=()=>{
  seek.value=film.currentTime;
  $('output').textContent=film.currentTime.toFixed(2)+' s';
};
seek.oninput=()=>{film.currentTime=Number(seek.value)};
film.onseeked=sync;
$('#speed').onclick=()=>{
  speed=(speed+1)%rates.length;
  film.playbackRate=surf.playbackRate=rates[speed];
  $('#speed').textContent=rates[speed]+'×';
};

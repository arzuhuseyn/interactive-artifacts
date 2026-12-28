const field=document.querySelector('aside input');
const links=[...document.querySelectorAll('aside a')];
field.oninput=()=>{
  const q=field.value.trim().toLowerCase();
  for(const link of links)link.hidden=!document.querySelector(link.hash).textContent.toLowerCase().includes(q);
};
function activate(){
  for(const link of links)link.classList.toggle('current',link.hash===(location.hash||'#start'));
}
window.addEventListener('hashchange',activate);
activate();

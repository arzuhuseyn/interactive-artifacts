import {h,createRoot,useState} from './vendor.js';
function Counter(){
  const [count,setCount]=useState(0);
  return h('main',null,h('h1',null,'React studio'),h('output',null,count),
    h('button',{id:'add',onClick:()=>setCount(n=>n+1)},'Add one'),
    h('button',{id:'reset',onClick:()=>setCount(0)},'Reset'));
}
createRoot(document.querySelector('#app')).render(h(Counter));

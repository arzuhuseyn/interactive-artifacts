import {createApp,h,ref} from './vendor.js';
createApp({
  setup(){
    const count=ref(0);
    return ()=>h('main',null,[h('h1','Vue studio'),h('output',String(count.value)),
      h('button',{id:'add',onClick:()=>count.value++},'Add one'),
      h('button',{id:'reset',onClick:()=>count.value=0},'Reset')]);
  }
}).mount('#app');

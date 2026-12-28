// Runs only inside the opaque-origin, scripts-only frame. Never import into the host.
'use strict';
if (self !== parent && self.origin === 'null') {
  addEventListener('message', async function start(event) {
    if (event.source !== parent || event.origin !== location.origin || !event.ports[0]) return;
    removeEventListener('message', start);
    const port = event.ports[0];
    const {path,files,storage} = event.data;
    const assets = new Map(files);
    const urls = new Map();
    const decode = new TextDecoder('utf-8',{fatal:true});
    const types = {js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',
      jpg:'image/jpeg',webp:'image/webp',woff2:'font/woff2',webm:'video/webm',mp4:'video/mp4',
      ogg:'audio/ogg',m4a:'audio/mp4',wav:'audio/wav',mp3:'audio/mpeg'};
    function resolve(value,base=path) {
      const url = new URL(value,'https://artifact.invalid/'+base);
      const key = url.pathname.slice(1);
      return url.origin==='https://artifact.invalid' && assets.has(key) ? key : null;
    }
    function resource(name,module=false,stack=new Set()) {
      if(!name)return '';
      const ext=name.split('.').pop();
      if(!Object.hasOwn(types,ext))return '';
      const key=(module?'module:':'')+name;
      if(urls.has(key))return urls.get(key);
      if(stack.has(name))throw Error('Cyclic references need the desktop player');
      stack.add(name);
      let bytes=assets.get(name);
      if(ext==='css') {
        bytes=decode.decode(bytes).replace(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi,
          (_,ref)=>'url("'+resource(resolve(ref,name),false,stack)+'")');
      }
      if(ext==='js'&&module) {
        // Only literal relative module specifiers in this compatibility layer.
        bytes=decode.decode(bytes).replace(/(\b(?:from\s*|import\s*\(?\s*))(['"])(\.{1,2}\/[^'"]+)\2/g,
          (_,prefix,q,ref)=>prefix+q+resource(resolve(ref,name),true,stack)+q);
      }
      stack.delete(name);
      const url=URL.createObjectURL(new Blob([bytes],{type:types[ext]}));
      urls.set(key,url);
      return url;
    }
    function memory(items) {
      const map=new Map(items);
      return {get length(){return map.size},key:i=>[...map.keys()][i]??null,
        getItem:k=>map.get(String(k))??null,setItem:(k,v)=>map.set(String(k),String(v)),
        removeItem:k=>map.delete(String(k)),clear:()=>map.clear(),snapshot:()=>[...map]};
    }
    try {
      const local=memory(storage.local),session=memory(storage.session);
      Object.defineProperties(window,{localStorage:{value:local},sessionStorage:{value:session}});
      window.fetch=async (ref,options={})=>{
        const key=resolve(ref);
        if(!key||options.method&&options.method!=='GET')throw TypeError('Only local GET is supported');
        return new Response(assets.get(key).slice(0),{headers:{'Content-Type':types[key.split('.').pop()]||'text/plain'}});
      };
      const image=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
      Object.defineProperty(HTMLImageElement.prototype,'src',{...image,set(value){
        image.set.call(this,resource(resolve(value)));
      }});
      document.addEventListener('click',e=>{
        const link=e.target.closest('a[href]');
        if(!link)return;
        e.preventDefault();
        const href=link.getAttribute('href');
        if(href.startsWith('#'))return document.getElementById(href.slice(1))?.scrollIntoView();
        const target=resolve(href);
        if(target?.endsWith('.html'))port.postMessage({path:target,state:JSON.stringify({local:local.snapshot(),session:session.snapshot()})});
      },true);
      const doc=new DOMParser().parseFromString(decode.decode(assets.get(path)),'text/html');
      videoButtons(doc,url=>port.postMessage({video:url}));
      const scripts=[...doc.querySelectorAll('script[src]')];
      doc.querySelectorAll('script,base,meta,iframe,object,embed,style,link:not([rel=stylesheet])').forEach(el=>el.remove());
      for(const el of doc.querySelectorAll('link[rel=stylesheet],[src],[poster]')){
        for(const attr of ['href','src','poster']){
          if(!el.hasAttribute(attr))continue;
          const url=resource(resolve(el.getAttribute(attr)));
          if(url)el.setAttribute(attr,url);else el.removeAttribute(attr);
        }
      }
      document.documentElement.lang=doc.documentElement.lang||'en';
      document.head.append(...doc.head.children);
      document.body.replaceWith(doc.body);
      for(const source of scripts){
        const name=resolve(source.getAttribute('src'));
        if(!name?.endsWith('.js'))throw Error('Missing local script');
        const script=document.createElement('script');
        if(source.type==='module')script.type='module';
        script.src=resource(name,script.type==='module');
        await new Promise((ok,fail)=>{
          script.onload=ok;script.onerror=fail;document.head.append(script);
        });
      }
      document.dispatchEvent(new Event('DOMContentLoaded'));
      window.dispatchEvent(new Event('load'));
    }catch{port.postMessage({error:true})}
  });
}

// Runs only inside the opaque-origin, scripts-only frame. Never import into the host.
'use strict';
if (self !== parent && self.origin === 'null') {
  addEventListener('message', async function start(event) {
    if (event.source !== parent || event.origin !== location.origin || !event.ports[0]) return;
    removeEventListener('message', start);
    const port = event.ports[0];
    const {path,files,storage} = event.data;
    const connected=location.pathname.endsWith('/connected-frame.html');
    const web=connected||location.pathname.endsWith('/web-frame.html');
    if(connected){
      if(location.origin!=='https://iafiles.com' || !self.credentialless ||
        !['local-network','loopback-network'].every(key=>document.featurePolicy?.features().includes(key)&&!document.featurePolicy.allowsFeature(key)))
        return port.postMessage({error:true});
      const sources=role=>event.data.sites.filter(([key,url])=>key===role &&
        /^https:\/\/[a-z0-9.-]+\.[a-z][a-z0-9-]*(:[0-9]{1,5})?$/.test(url) && new URL(url).origin===url)
        .map(pair=>pair[1]).join(' ');
      const data=sources('data'), code=sources('code');
      // Bind the entire document to the reviewed list before parsing any
      // payload. Additional meta policies can only tighten this policy.
      const policy=document.createElement('meta');
      policy.httpEquiv='Content-Security-Policy';
      policy.content=`default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval' blob: ${code}; style-src 'unsafe-inline' blob: ${code}; img-src data: blob: ${data}; font-src data: blob: ${data}; media-src data: blob: ${data}; connect-src blob: ${data}; base-uri 'none'; form-action 'none'; frame-src 'none'; worker-src 'none'`;
      document.head.append(policy);
      const report=port.postMessage.bind(port);
      addEventListener('securitypolicyviolation',e=>{
        if(e.isTrusted && e.blockedURI.startsWith('https://'))report({site:new URL(e.blockedURI).origin});
      });
    }
    const remote=ref=>connected && typeof ref==='string' && /^(https:)?\/\//i.test(ref);
    const absolute=ref=>ref.startsWith('//')?'https:'+ref:ref;
    const nativeFetch=window.fetch.bind(window);
    const assets = new Map(files);
    const urls = new Map();
    const decode = new TextDecoder('utf-8',{fatal:true});
    const types = {svg:'image/svg+xml',avif:'image/avif',gif:'image/gif',jpeg:'image/jpeg',ico:'image/x-icon',
      wasm:'application/wasm',mjs:'text/javascript',woff:'font/woff',ttf:'font/ttf',otf:'font/otf',vtt:'text/vtt',
      csv:'text/csv',txt:'text/plain',xml:'application/xml',bin:'application/octet-stream',webmanifest:'application/manifest+json',
      gltf:'model/gltf+json',glb:'model/gltf-binary',js:'text/javascript',css:'text/css',json:'application/json',png:'image/png',
      jpg:'image/jpeg',webp:'image/webp',woff2:'font/woff2',webm:'video/webm',mp4:'video/mp4',
      ogg:'audio/ogg',m4a:'audio/mp4',wav:'audio/wav',mp3:'audio/mpeg'};
    function resolve(value,base=path) {
      const url = new URL(value,'https://artifact.invalid/'+base);
      let key = url.pathname.slice(1).replaceAll('%20',' ');
      if(web && key==='manifest.json')key='ia-root.webmanifest';
      if(web && key.endsWith('/'))key+=assets.has(key+'index.html')?'index.html':'index.htm';
      return url.origin==='https://artifact.invalid' && assets.has(key) ? key : null;
    }
    function asset(ref,base=path,stack=new Set()){
      if(remote(ref))return absolute(ref);
      if(web && /^(data|blob):/.test(ref))return ref;
      return resource(resolve(ref,base),false,stack);
    }
    function modules(source,name,stack=new Set()){
      return source.replace(/(\b(?:from\s*|import\s*\(?\s*))(['"])((?:\.{1,2})?\/[^'"]+)\2/g,
        (_,prefix,q,ref)=>prefix+q+(remote(ref)?absolute(ref):resource(resolve(ref,name),true,stack))+q);
    }
    function resource(name,module=false,stack=new Set()) {
      if(!name)return '';
      const ext=name.split('.').pop().toLowerCase();
      if(!Object.hasOwn(types,ext))return '';
      const key=(module?'module:':'')+name;
      if(urls.has(key))return urls.get(key);
      if(stack.has(name))throw Error('Cyclic references need the desktop player');
      stack.add(name);
      let bytes=assets.get(name);
      if(ext==='css') {
        bytes=decode.decode(bytes).replace(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi,
          (_,ref)=>'url("'+asset(ref,name,stack)+'")');
      }
      if((ext==='js'||ext==='mjs')&&module) {
        // Only literal relative module specifiers in this compatibility layer.
        bytes=modules(decode.decode(bytes),name,stack);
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
        const url=ref instanceof Request?ref.url:String(ref);
        if(remote(url))return nativeFetch(ref instanceof Request?ref:absolute(url),{...options,credentials:'omit'});
        if(web && /^(data|blob):/.test(url))return nativeFetch(ref,options);
        const key=resolve(ref);
        if(!key||options.method&&options.method!=='GET')throw TypeError('Only local GET is supported');
        return new Response(assets.get(key).slice(0),{headers:{'Content-Type':types[key.split('.').pop().toLowerCase()]||'text/plain'}});
      };
      if(web){
        const open=XMLHttpRequest.prototype.open;
        XMLHttpRequest.prototype.open=function(method,url,...rest){
          const key=resolve(url);
          return open.call(this,method,key?resource(key):url,...rest);
        };
      }
      const image=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');
      Object.defineProperty(HTMLImageElement.prototype,'src',{...image,set(value){
        image.set.call(this,asset(String(value)));
      }});
      document.addEventListener('click',e=>{
        const link=e.target.closest('a[href]');
        if(!link)return;
        e.preventDefault();
        const href=link.getAttribute('href');
        if(href.startsWith('#'))return document.getElementById(href.slice(1))?.scrollIntoView();
        const target=resolve(href);
        if(target && /\.html?$/i.test(target))port.postMessage({path:target,state:JSON.stringify({local:local.snapshot(),session:session.snapshot()})});
      },true);
      const doc=new DOMParser().parseFromString(decode.decode(assets.get(path)),'text/html');
      videoButtons(doc,url=>port.postMessage({video:url}));
      const scripts=[...doc.querySelectorAll(web?'script':'script[src]')].filter(s=>!web||!s.type||['module','text/javascript','application/javascript'].includes(s.type));
      if(web){
        for(const style of doc.querySelectorAll('style'))style.textContent=style.textContent.replace(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/gi,(_,ref)=>'url("'+asset(ref)+'")');
        for(const s of scripts)s.remove();
      }
      doc.querySelectorAll(web?'base,meta,iframe,object,embed,link:not([rel=stylesheet])':'script,base,meta,iframe,object,embed,style,link:not([rel=stylesheet])').forEach(el=>el.remove());
      for(const el of doc.querySelectorAll('link[rel=stylesheet],[src],[poster]')){
        for(const attr of ['href','src','poster']){
          if(!el.hasAttribute(attr))continue;
          const url=asset(el.getAttribute(attr));
          if(url)el.setAttribute(attr,url);else el.removeAttribute(attr);
        }
      }
      document.documentElement.lang=doc.documentElement.lang||'en';
      document.head.append(...doc.head.children);
      document.body.replaceWith(doc.body);
      for(const source of scripts){
        if(web && !source.hasAttribute('src')){
          const inline=document.createElement('script');
          inline.type=source.type;
          inline.textContent=source.type==='module'?modules(source.textContent,path):source.textContent;
          document.head.append(inline);
          continue;
        }
        const ref=source.getAttribute('src');
        if(web && /^(https?:)?\/\//i.test(ref)){
          if(remote(ref)){
            const script=document.createElement('script');
            for(const attr of ['integrity','crossorigin','type','referrerpolicy'])if(source.hasAttribute(attr))script.setAttribute(attr,source.getAttribute(attr));
            script.src=absolute(ref);
            await new Promise(done=>{script.onload=script.onerror=done;document.head.append(script)});
          }
          continue;
        }
        const name=resolve(ref);
        if(!name || !/\.m?js$/i.test(name))throw Error('Missing local script');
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

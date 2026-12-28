'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if (process.isMainFrame) {
  let active=false;
  const api={
    async request(operation,value='') {
      if(active || !navigator.userActivation.isActive || typeof operation!=='string' ||
          operation.length>24 || typeof value!=='string' || value.length>8192) throw Error('Request denied');
      active=true;
      try {
        const response=await ipcRenderer.invoke('ia:request',operation,value);
        if (!response?.ok) throw Error('Request denied or unavailable');
        return response.value;
      } finally {active=false;}
    }
  };
  if(process.argv.includes('--ia-connected')){
    api.youtubeFeed=id=>typeof id==='string' && /^UC[A-Za-z0-9_-]{22}$/.test(id)
      ? ipcRenderer.invoke('ia:youtube-feed',id) : Promise.resolve(null);
  }
  contextBridge.exposeInMainWorld('ia',api);
  if(process.argv.includes('--ia-forms')){
    async function choose(input){
      if(!navigator.userActivation.isActive || active)return;
      const capture=input.hasAttribute('capture');
      const audio=capture && input.accept.startsWith('audio/');
      const photo=capture && input.accept.startsWith('image/');
      let file;
      if(audio||photo){
        const url=await api.request(audio?'microphone.clip':'camera.photo');
        file={type:audio?'audio/mp4':'image/jpeg',name:audio?'clip.m4a':'photo.jpg',data:url.split(',')[1]};
      }else file=JSON.parse(await api.request('file.pick'));
      const bytes=Uint8Array.from(atob(file.data),ch=>ch.charCodeAt(0));
      const transfer=new DataTransfer();
      transfer.items.add(new File([bytes],file.name,{type:file.type}));
      input.files=transfer.files;
      for(const type of ['input','change'])input.dispatchEvent(new Event(type,{bubbles:true}));
    }
    async function save(url,name){
      if(!navigator.userActivation.isActive || active || typeof url!=='string' || typeof name!=='string' ||
         !/^(blob:|data:)/.test(url) || url.length>1420000)return;
      active=true;
      try{
        const response=await fetch(url);
        const type=response.headers.get('Content-Type')?.split(';')[0];
        const fallback={'text/plain':'txt','text/csv':'csv','application/json':'json','image/png':'png',
          'image/jpeg':'jpg','image/webp':'webp','application/pdf':'pdf'};
        const ext=/\.(txt|csv|json|png|jpg|webp|pdf)$/i.exec(name)?.[1].toLowerCase()||fallback[type];
        if(!ext || !response.ok || Number(response.headers.get('Content-Length'))>1048576)return;
        const reader=response.body.getReader();
        let data='';
        for(;;){
          const {value,done}=await reader.read();
          if(done)break;
          if(data.length+value.length>1048576){await reader.cancel();return}
          for(let offset=0;offset<value.length;offset+=8192)data+=String.fromCharCode(...value.subarray(offset,offset+8192));
        }
        await ipcRenderer.invoke('ia:request','file.download',ext+':'+btoa(data));
      }finally{active=false}
    }
    // A disconnected link does not bubble up to the document.
    contextBridge.exposeInMainWorld('iaSaveDownload',(url,name)=>save(url,name).catch(()=>{}));
    contextBridge.executeInMainWorld({func:()=>{
      const click=HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click=function(){
        if(!this.isConnected && this.hasAttribute('download'))return window.iaSaveDownload(this.href,this.download);
        return click.call(this);
      };
    }});
    window.addEventListener('click',event=>{
      const target=event.composedPath().find(el=>el instanceof HTMLInputElement && el.type==='file' ||
        el instanceof HTMLAnchorElement && el.hasAttribute('download'));
      if(!target||event.defaultPrevented)return;
      event.preventDefault();
      if(target instanceof HTMLInputElement)choose(target).catch(()=>target.dispatchEvent(new Event('cancel')));
      else save(target.href,target.download).catch(()=>{});
    },true);
  }
  addEventListener('DOMContentLoaded',()=>{
    if(process.argv.includes('--ia-connected')){
      for(const button of document.querySelectorAll('button[data-ia-video]')){
        const target=videoTarget(button.dataset.iaVideo);
        if(!target)continue;
        button.addEventListener('click',e=>{
          if(!e.isTrusted)return;
          const frame=document.createElement('iframe');
          frame.src=target.url;
          frame.title=target.provider;
          frame.style.cssText='width:100%;aspect-ratio:16/9;border:0';
          button.replaceWith(frame);
        });
      }
      return;
    }
    videoButtons(document,url=>api.request('video.embed',url).catch(()=>{}));
  },{once:true});
}

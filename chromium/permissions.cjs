'use strict';
const {randomUUID}=require('node:crypto');
const operations=new Set(['storage.read','storage.write','clipboard.read','clipboard.write',
  'file.open','file.save','file.pick','file.download','video.embed','network.get','camera.photo','microphone.clip']);
module.exports=function bind(view,valid,send,forms=false){
  let pending, requests=[];
  function finish(ok=false,value=''){
    const current=pending;
    if (!current) return;
    pending=null;
    current.resolve({ok,value});
  }
  function cancel(){
    if(pending) send({type:'cancel',token:pending.token});
    finish();
  }
  view.on('did-start-navigation',(_event,details)=>{
    if(details.isMainFrame) cancel();
  });
  view.once('destroyed',()=>finish());
  view.ipc.handle('ia:request',(event,operation,value)=>{
    const frame=event.senderFrame;
    requests=requests.filter(time=>Date.now()-time<60000);
    if (!frame || frame!==view.mainFrame || !valid(frame.url) || pending ||
        (!forms && (operation==='file.pick'||operation==='file.download')) ||
        !operations.has(operation) || typeof value!=='string' ||
        (operation==='file.download' ? (value.length>1398200 || !/^(?:txt|json|csv|png|jpg|webp|pdf):[A-Za-z0-9+/]*={0,2}$/.test(value)) : Buffer.byteLength(value)>8192) ||
        requests.length>=12) return {ok:false};
    requests.push(Date.now());
    return new Promise(resolve=>{
      const token=randomUUID();
      pending={token,resolve,frame,url:frame.url};
      send({type:'request',operation,value,token});
    });
  });
  return result=>{
    if(!pending || pending.token!==result.token) return;
    if(view.isDestroyed() || pending.frame!==view.mainFrame || pending.url!==view.getURL()) return finish();
    finish(result.ok===true,result.value);
  };
};

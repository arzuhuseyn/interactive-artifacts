'use strict';
// Only the Electron main process handles this local channel. Never expose
// the socket or Node to the artifact. Keep at most one frame in flight.
const copyFrame = require('./texture.node');

module.exports = function attach(window, channel, start, valid, item) {
  const view = window.webContents;
  const id = start.id;
  const frameInput=process.argv.includes('--ia-connected') ? require('./frame-input.cjs')(view) : null;
  let busy = false, pendingTexture;
  const history = view.navigationHistory;
  let previous = '';
  function reportHistory() {
    const data = JSON.stringify({type:'history',back:history.canGoBack(),forward:history.canGoForward()});
    if (data===previous) return;
    previous=data;
    writeControl(data);
  }
  let question;
  item.prompt=(operation,value)=>new Promise(resolve=>{
    const token=require('node:crypto').randomUUID();
    question={resolve,token};
    writeControl(JSON.stringify({type:'request',operation,value,token}));
  });
  view.once('destroyed',()=>question?.resolve(false));
  const answer=require('./permissions.cjs')(view,valid,message=>writeControl(JSON.stringify(message)),item.web);
  function writeControl(data) {
    const record = Buffer.alloc(12+Buffer.byteLength(data));
    record.writeUInt32LE(record.length-12,4);
    record.writeUInt32LE(id,8);
    record.write(data,12);
    channel.write(record);
  }
  for (const event of ['did-navigate','did-navigate-in-page','did-finish-load'])
    view.on(event,reportHistory);
  // The headless macOS window can have a different backing scale from
  // the visible Player. Enlarge its drawing surface and zoom CSS by the
  // same ratio so text is rasterized at native resolution without reflow.
  // Backing scale converts host points to surface pixels. Page zoom only
  // changes CSS layout. Applying it to pointer coordinates would shift hits.
  let scale = 1, percent = start.percent ?? 100;
  function applyZoom() {
    if (!Number.isInteger(percent) || percent<50 || percent>300) throw Error('Invalid zoom');
    const factor = scale * percent / 100;
    if (Math.abs(view.getZoomFactor()-factor)>0.0001) view.setZoomFactor(factor);
  }
  // Chromium can reset the initial zoom when the package origin commits.
  view.on('did-navigate',applyZoom);
  view.on('did-finish-load',applyZoom);
  let widthWanted, heightWanted, retry;
  function refresh(attempt=0) {
    clearTimeout(retry);
    if (view.isDestroyed()) return;
    if (attempt===0 || window.getContentSize().some((n,i)=>n!==[widthWanted,heightWanted][i]))
      window.setContentSize(widthWanted,heightWanted);
    applyZoom();
    view.invalidate();
    // A static page may finish painting its old layout while a resize is
    // pending. Request a fresh frame until the new size arrives.
    if (attempt<5) retry=setTimeout(()=>refresh(attempt+1),120*(attempt+1));
  }
  const keys = new Set(['shift','control','alt','meta','leftButtonDown']);
  item.backupReply=message=>writeControl(JSON.stringify(message));
  function input(e,bytes) {
    if (e.id!==id) return;
    if(e.type==='backup'){
      if(item.recovery)void item.recovery.command(e,bytes);
      else item.backupReply({type:'backup',error:'Open with remembering enabled to back up data.'});
      return;
    }
    if (e.type==='permissionResult') {
      if(!question || e.token!==question.token)return answer(e);
      question.resolve(e.ok===true ? true : e.value==='offline'?'offline':false);
      question=null;
      return;
    }
    if (e.type==='back') { if (history.canGoBack()) history.goBack(); return; }
    if (e.type==='forward') { if (history.canGoForward()) history.goForward(); return; }
    if (e.type==='reload') { view.reload(); return; }
    if (e.type==='zoom') {
      percent=e.percent;
      applyZoom();
      view.invalidate();
      return;
    }
    if (e.type==='resize') {
      if (![e.width,e.height].every(n=>Number.isInteger(n) && n>=1 && n<=2048)) throw Error('Invalid input');
      if (e.scale!==1 && e.scale!==2) throw Error('Invalid input');
      scale=e.scale;
      widthWanted=e.width*scale;
      heightWanted=e.height*scale;
      refresh();
    } else if (e.type==='ack') {
      busy=false;
      if (pendingTexture) {
        const texture=pendingTexture;
        pendingTexture=undefined;
        paint({texture});
      }
    } else if (e.type==='text') {
      if (typeof e.text==='string' && e.text.length<=4096) view.insertText(e.text);
    } else {
      if (!['mouseDown','mouseUp','mouseMove','mouseWheel','keyDown','keyUp','char'].includes(e.type) ||
          !Array.isArray(e.modifiers) || !e.modifiers.every(k=>keys.has(k))) throw Error('Invalid input');
      if (e.type.startsWith('mouse')) {
        if(frameInput?.(e,scale))return;
        for (const key of ['x','y','deltaX','deltaY']) {
          if (Number.isFinite(e[key])) e[key]=Math.round(e[key]*scale);
        }
      }
      view.sendInputEvent(e);
    }
  }
  input({...start,type:'resize'});
  let storage = Buffer.alloc(0);
  window.once('closed',()=>{
    clearTimeout(retry);
    pendingTexture?.release();
    pendingTexture=undefined;
    storage=Buffer.alloc(0);
  });
  view.setFrameRate(60);
  // An invalidate after dropping a static page's final frame may have no
  // damage to repaint. Keep just the newest texture until the host is ready.
  view.on('paint',paint);
  function paint({texture}){
    if (!texture) return;
    if (busy) {
      pendingTexture?.release();
      pendingTexture=texture;
      return;
    }
    try {
      const {handle,visibleRect,widgetType,pixelFormat}=texture.textureInfo;
      const {width,height}=visibleRect;
      if (widgetType!=='frame' || pixelFormat!=='bgra' ||
          width<1 || height<1 || width>4096 || height>4096) return;
      if (width!==widthWanted || height!==heightWanted) return;
      clearTimeout(retry);
      const bytes=width*height*4;
      if (storage.length<bytes) storage=Buffer.allocUnsafe(bytes);
      copyFrame(handle.ioSurface,storage,width,height);
      const header=Buffer.alloc(12);
      header.writeUInt32LE(width,0);
      header.writeUInt32LE(height,4);
      header.writeUInt32LE(id,8);
      busy=true;
      channel.write(header);
      channel.write(storage.subarray(0,bytes));
    } finally { texture.release(); }
  }
  view.focus();
  return input;
};

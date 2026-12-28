'use strict';

// Offscreen sendInputEvent reaches the main widget, but a cross-site iframe
// has its own widget. Only route trusted host input to the frame actually hit.
// The artifact never supplies target IDs, protocol methods or session IDs.
module.exports=function frameInput(view) {
  const debug=view.debugger;
  const sessions=new Map();
  const queue=[];
  let running=false, capture, hover, epoch=0;
  view.on('did-start-navigation',(_event,details)=>{
    if(!details.isMainFrame || details.isSameDocument)return;
    epoch++;
    queue.length=0;
    capture=hover=undefined;
    sessions.clear();
  });
  debug.on('message',(_event,method,params)=>{
    if(method==='Target.detachedFromTarget' && sessions.get(params.targetId)===params.sessionId)
      sessions.delete(params.targetId);
  });

  async function hit(x,y) {
    const {backendNodeId}=await debug.sendCommand('DOM.getNodeForLocation',
      {x:Math.floor(x),y:Math.floor(y)});
    const {node}=await debug.sendCommand('DOM.describeNode',{backendNodeId,depth:0});
    if(node.nodeName!=='IFRAME'||!node.frameId||node.contentDocument)return;
    const {model}=await debug.sendCommand('DOM.getBoxModel',{backendNodeId});
    const [left,top,right,y1,x2,bottom,x3,y3]=model.content;
    if(left!==x3 || right!==x2 || top!==y1 || bottom!==y3 ||
       x<left || x>=right || y<top || y>=bottom)return;
    const targetId=node.frameId;
    let session=sessions.get(targetId);
    if(!session){
      // Enumerate first so Chromium creates the child DevTools target.
      const {targetInfos}=await debug.sendCommand('Target.getTargets',{filter:[{type:'iframe'}]});
      if(!targetInfos.some(t=>t.targetId===targetId && t.type==='iframe' && t.url.startsWith('https://')))return;
      session=(await debug.sendCommand('Target.attachToTarget',{targetId,flatten:true})).sessionId;
      sessions.set(targetId,session);
    }
    return {session,left,top};
  }

  function send(frame,event,x,y) {
    const down=event.type==='mouseDown'||event.modifiers.includes('leftButtonDown');
    const modifiers=['alt','control','meta','shift'].reduce((bits,k,i)=>
      bits | (event.modifiers.includes(k) ? 1<<i : 0),0);
    const type={mouseMove:'mouseMoved',mouseDown:'mousePressed',mouseUp:'mouseReleased'}[event.type];
    const mouse={type,x:x-frame.left,y:y-frame.top,modifiers,buttons:down?1:0,
      button:event.type==='mouseMove'&&!down?'none':'left',clickCount:event.clickCount||0};
    debug.sendCommand('Input.dispatchMouseEvent',mouse,frame.session).catch(()=>{});
  }

  async function drain(){
    running=true;
    try {
      while(queue.length && !view.isDestroyed()){
        const {event,scale}=queue.shift();
        const generation=epoch;
        const factor=scale/view.getZoomFactor();
        const x=event.x*factor,y=event.y*factor;
        let frame;
        if(capture && event.type!=='mouseDown')frame=capture.frame;
        else {
          try { frame=await hit(x,y); } catch { /* Local or detached frame. */ }
        }
        if(generation!==epoch || view.isDestroyed())continue;
        if(event.type==='mouseDown')capture={frame};
        if(event.type==='mouseUp')capture=undefined;
        if(hover && hover.session!==frame?.session)
          send(hover,{type:'mouseMove',modifiers:[]},hover.left-1,hover.top-1);
        hover=frame;
        if(frame)send(frame,event,x,y);
        else view.sendInputEvent({...event,x:Math.round(event.x*scale),y:Math.round(event.y*scale)});
      }
    } finally { running=false; }
  }

  return (event,scale)=>{
    if(event.type==='mouseWheel'||!debug.isAttached())return false;
    if(!running&&!capture&&!hover&&!view.mainFrame.frames.length)return false;
    // Keep press/release order but coalesce motion while Chromium hit-tests.
    if(event.type==='mouseMove'&&queue.at(-1)?.event.type==='mouseMove')queue.pop();
    queue.push({event,scale});
    if(!running)drain().catch(()=>{});
    return true;
  };
};

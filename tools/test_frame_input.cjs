'use strict';
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const frameInput=require('../chromium/frame-input.cjs');
const flush=()=>new Promise(resolve=>setImmediate(resolve));

async function test(){
  const view=new EventEmitter(),debug=new EventEmitter();
  let hit,attached=0;
  const local=[],remote=[];
  view.debugger=debug;
  view.mainFrame={frames:[{}]};
  view.getZoomFactor=()=>2.5;
  view.isDestroyed=()=>false;
  view.sendInputEvent=e=>local.push(e);
  debug.isAttached=()=>true;
  debug.sendCommand=async(method,args,session)=>{
    switch(method){
      case 'DOM.getNodeForLocation': return {backendNodeId:hit};
      case 'DOM.describeNode': return {node:args.backendNodeId?
        {nodeName:'IFRAME',frameId:args.backendNodeId}:{nodeName:'BUTTON'}};
      case 'DOM.getBoxModel': return {model:{content:[20,40,420,40,420,240,20,240]}};
      case 'Target.getTargets': return {targetInfos:['second','first'].map(targetId=>({targetId,type:'iframe',url:'https://example.org/'}))};
      case 'Target.attachToTarget': attached++;return {sessionId:args.targetId};
      case 'Input.dispatchMouseEvent': remote.push({session,...args});return {};
      default: throw Error(method);
    }
  };
  const route=frameInput(view);
  const event=(type,x,y,modifiers=[])=>route({type,x,y,clickCount:1,modifiers},2);
  hit='first';
  event('mouseDown',100,125);
  event('mouseMove',110,125,['leftButtonDown']);
  event('mouseUp',600,125);
  await flush();
  assert.deepEqual(remote.map(e=>[e.session,e.type,e.x,e.y,e.buttons]),[
    ['first','mousePressed',60,60,1],['first','mouseMoved',68,60,1],['first','mouseReleased',460,60,0]
  ]);
  assert.equal(attached,1);
  hit='second';
  event('mouseDown',100,125);event('mouseUp',100,125);await flush();
  assert.equal(remote.at(-1).session,'second');
  hit=null;
  event('mouseDown',20,35);event('mouseUp',20,35);await flush();
  assert.deepEqual(local.map(e=>[e.type,e.x,e.y]),[['mouseDown',40,70],['mouseUp',40,70]]);
  assert.equal(event('mouseWheel',0,0),false);
  const count=remote.length;
  hit='first';
  event('mouseDown',100,125);
  view.emit('did-start-navigation',{}, {isMainFrame:true});
  await flush();
  assert.equal(remote.length,count);
  console.log('PASS embedded frame selection, Retina zoom, drag capture, host clicks and navigation');
}
test().catch(error=>{console.error(error);process.exitCode=1;});

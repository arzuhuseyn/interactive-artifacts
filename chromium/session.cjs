'use strict';
// The native host opens one private socket per Player. No archive or
// permission to read user files is needed to bring up the idle helper.
const net = require('node:net');
const { app } = require('electron');
const { verifiedAssets } = require('./package.cjs');
const attach = require('./surface.cjs');

module.exports = function serve(open) {
  const {supervise,limits,connectedLimits}=require('./limits.cjs');
  const budget=process.argv.includes('--ia-connected') ? connectedLimits : limits;
  const quit = () => app.quit();
  // Only the signed launcher supplies the anonymous duplex socket on stdin.
  const channel=new net.Socket({fd:0,readable:true,writable:true});
  require('./texture.node').tune(0);
  channel.on('error',quit);
  channel.once('close',quit);
  let current;
  function stop() {
    const previous = current;
    current = null;
    previous?.cancel?.();
    previous?.window?.destroy();
  }
  function handle(e,bytes) {
    if (e.type==='stop') { stop(); return; }
    if (e.type!=='start') { current?.input(e,bytes); return; }
    stop();
    const pkg=verifiedAssets(bytes,e.digest);
    // open creates the new window synchronously, before awaiting navigation.
    const session={id:e.id};
    current=session;
    open('session',pkg,(window,valid,item)=>{
      session.window=window;
      session.input=attach(window,channel,e,valid,item);
      session.cancel=supervise(window.webContents,reason=>{
        if (current!==session) return;
        const data=Buffer.from(JSON.stringify({type:'limit',reason}));
        const header=Buffer.alloc(12);
        header.writeUInt32LE(data.length,4);
        header.writeUInt32LE(e.id,8);
        const packet=Buffer.concat([header,data]);
        if(reason==='memory'){
          // Give the host a bounded chance to receive the reason before exit.
          setTimeout(()=>app.exit(1),250).unref();
          channel.write(packet,()=>app.exit(1));
          return;
        }
        channel.write(packet);
        stop();
      },budget,item.waitingForAccess);
    },e.storage || 'private',false,e.youtubeSupport===true).catch(error=>{ console.error(error); if (current===session) app.exit(1); });
  }
  const receive = require('./wire.cjs')(handle);
  channel.on('data',chunk=>{
    try { receive(chunk); } catch { channel.destroy(); quit(); }
  });
  channel.write('R');
};

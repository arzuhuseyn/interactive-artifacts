'use strict';
// Each control line is followed by exactly length raw bytes for start and encrypted imports.
// Assemble once, even if a large payload arrives in many socket reads.
module.exports = function receiver(handle) {
  const line = Buffer.alloc(1420000);
  let used=0, start, bytes, offset=0;
  return chunk=>{
    let pos=0;
    while(pos<chunk.length) {
      if(start) {
        const n=Math.min(bytes.length-offset,chunk.length-pos);
        chunk.copy(bytes,offset,pos,pos+n);
        pos+=n;
        offset+=n;
        if(offset===bytes.length) {
          handle(start,bytes);
          start=bytes=undefined;
          offset=0;
        }
        continue;
      }
      const end=chunk.indexOf(10,pos);
      const stop=end===-1 ? chunk.length : end;
      if(used+stop-pos>line.length) throw Error('Oversized control');
      used+=chunk.copy(line,used,pos,stop);
      if(end===-1) return;
      pos=end+1;
      const event=JSON.parse(line.toString('utf8',0,used));
      line.fill(0,0,used);
      used=0;
      if(event.type==='backup'&&event.action==='import'){
        if(!Number.isInteger(event.length)||event.length<53||event.length>12*1024*1024)
          throw Error('Invalid backup length');
        start=event;
        bytes=Buffer.alloc(event.length);
        continue;
      }
      if(event.type!=='start') { handle(event); continue; }
      if(!Number.isInteger(event.id)||event.id<1||event.id>0xffffffff||
         !Number.isInteger(event.length)||event.length<1||event.length>16*1024*1024||
         typeof event.digest!=='string'||!/^[a-f0-9]{64}$/.test(event.digest))
        throw Error('Invalid archive header');
      start=event;
      bytes=Buffer.alloc(event.length);
    }
  };
};

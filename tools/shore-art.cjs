// Original geometric prints for the lab. Regenerate locally with Node 22+.
const {crc32,deflateSync} = require('node:zlib');
const fs = require('node:fs');
const path = require('node:path');
const prints = require('../examples/shore/data/prints.json');
const n = 720;
function int(v) { const b=Buffer.alloc(4); b.writeUInt32BE(v); return b; }
function chunk(name,data) {
  const part=Buffer.concat([Buffer.from(name),data]);
  return Buffer.concat([int(data.length),part,int(crc32(part))]);
}
for(const [i,print] of prints.entries()) {
  const rows=Buffer.alloc((n+1)*n);
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    const u=x/n, v=y/n, h=[.53,.61,.48][i], sun=[.68,.37,.53][i];
    let color = 0;
    if(Math.hypot(u-sun,v-h+.17)<.19) color=1;
    if(v>h-.13+.065*Math.sin(u*7+i*2)+u*.12) color=2;
    if(v>h) {
      color=3;
      const row = Math.floor((v-h)*45);
      if ((v-h)*45-row<.16 && Math.abs(u-sun+.024*Math.sin(row*7)) < .13*(1-(v-h))+.04*Math.cos(row*3))
        color=1;
      if(u < .25+.16*Math.sin(v*7+i)+.1*Math.cos(v*24) && v>h+.06) color=2;
      if(v>.83+.11*Math.cos(4*u+i)+.025*Math.sin(u*12)) color=4;
    }
    if(v > .91-.32*u+.055*Math.sin(u*8+i) && u>.57 && v>1.3-.64*u) color=4;
    rows[y*(n+1)+x+1]=color;
  }
  const bytes=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),
    chunk('IHDR',Buffer.concat([int(n),int(n),Buffer.from([8,3,0,0,0])])),
    chunk('PLTE',Buffer.from(print.colors.join('').replaceAll('#',''),'hex')),
    chunk('IDAT',deflateSync(rows,{level:9})),chunk('IEND',Buffer.alloc(0))]);
  fs.writeFileSync(path.join(__dirname,'../examples/shore/art',print.id+'.png'),bytes);
}

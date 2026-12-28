// A small, deterministic IA 0.4 writer for one self-contained HTML page.
// No DOM access or code evaluation. Works in a browser or modern Node.
const encoder = new TextEncoder();
const table = Uint32Array.from({length:256}, (_, n) => {
  for (let j=0; j<8; j++) n=(n>>>1)^((n&1) ? 0xedb88320 : 0);
  return n;
});
function crc32(data) {
  let n=0xffffffff;
  for (const byte of data) n=(n>>>8)^table[(n^byte)&255];
  return (n^0xffffffff)>>>0;
}

// Store entries with explicit sizes, a fixed DOS date and no extra fields.
function archive(entries) {
  const local=[], central=[];
  let offset=0, directorySize=0;
  for (const [path,data] of entries) {
    const name=encoder.encode(path);
    const record=new Uint8Array(30);
    const header=new DataView(record.buffer);
    header.setUint32(0,0x04034b50,true);
    header.setUint16(4,20,true);
    header.setUint16(12,33,true);
    header.setUint32(14,crc32(data),true);
    header.setUint32(18,data.length,true);
    header.setUint32(22,data.length,true);
    header.setUint16(26,name.length,true);
    local.push(record,name,data);
    const index=new Uint8Array(46);
    const dir=new DataView(index.buffer);
    dir.setUint32(0,0x02014b50,true);
    dir.setUint16(4,20,true);
    index.set(record.subarray(4),6);
    dir.setUint32(42,offset,true);
    central.push(index,name);
    directorySize+=index.length+name.length;
    offset+=record.length+name.length+data.length;
  }
  const end=new Uint8Array(22);
  const view=new DataView(end.buffer);
  view.setUint32(0,0x06054b50,true);
  view.setUint16(8,entries.length,true);
  view.setUint16(10,entries.length,true);
  view.setUint32(12,directorySize,true);
  view.setUint32(16,offset,true);
  return new Blob([...local,...central,end],{type:'application/octet-stream'});
}

export async function packHTML(title, source) {
  title=title.trim();
  if (!title || [...title].length>100 || /[<>\p{Cc}\u202a-\u202e\u2066-\u2069]/u.test(title))
    throw Error('Enter a plain title up to 100 characters.');
  if (!/^\s*(?:<!--[^]*?-->\s*)*(?:<!doctype\s+html\b|<html\b)/i.test(source))
    throw Error('Use a complete HTML page starting with <!doctype html> or <html>.');
  const bytes=encoder.encode(source);
  if (bytes.length>8*1024*1024) throw Error('The HTML page must be 8 MiB or smaller.');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  const manifest={
    format:'0.4',profile:'web',version:'1.0.0',title,
    description:'A self-contained HTML artifact.',entry:'index.html',
    permissions:{storage:false,network:{origins:[]}},
    files:{'index.html':Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')}
  };
  return archive([['manifest.json',encoder.encode(JSON.stringify(manifest))],['index.html',bytes]]);
}

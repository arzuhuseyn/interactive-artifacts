'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const reviewed = require('./reviewed.json');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const types = new Map([
  ['.htm','text/html; charset=utf-8'],['.mjs','text/javascript; charset=utf-8'],
  ['.svg','image/svg+xml'],['.avif','image/avif'],['.gif','image/gif'],['.jpeg','image/jpeg'],['.ico','image/x-icon'],
  ['.ttf','font/ttf'],['.woff','font/woff'],['.otf','font/otf'],['.wasm','application/wasm'],
  ['.webmanifest','application/manifest+json'],['.xml','application/xml'],['.txt','text/plain; charset=utf-8'],
  ['.csv','text/csv'],['.vtt','text/vtt'],['.bin','application/octet-stream'],['.glb','model/gltf-binary'],['.gltf','model/gltf+json'],
  ['.html','text/html; charset=utf-8'], ['.css','text/css; charset=utf-8'],
  ['.js','text/javascript; charset=utf-8'], ['.json','application/json; charset=utf-8'],
  ['.webm','video/webm'], ['.mp4','video/mp4'], ['.wav','audio/wav'],
  ['.ogg','audio/ogg'], ['.mp3','audio/mpeg'], ['.m4a','audio/mp4'],
  ['.woff2','font/woff2'], ['.png','image/png'], ['.jpg','image/jpeg'], ['.webp','image/webp']
]);

function decode(packet, pin) {
  const size = packet.readUInt32BE();
  if (size > 65536 || size+4 > packet.length) throw Error('Invalid header length');
  const header = JSON.parse(packet.toString('utf8',4,4+size));
  if (header.packageID !== pin || !Array.isArray(header.files) || header.files.length > 127)
    throw Error('Unexpected inventory');
  const web=header.profile==='web';
  const component=web?/^[a-zA-Z0-9_@-][a-zA-Z0-9_@. +\-]*$/:/^[a-z0-9][a-z0-9_.-]*$/;
  const files = new Map();
  let offset = size+4;
  for (const [name,length,hash] of header.files) {
    const type = types.get(path.posix.extname(name).toLowerCase());
    if (!type || files.has(name) || name === 'manifest.json' || name.length>160 ||
        name.split('/').some(s=>!component.test(s) || /[. ]$/.test(s)) ||
        !Number.isSafeInteger(length) || length<0 || length>packet.length-offset)
      throw Error('Invalid resource');
    const bytes = packet.subarray(offset,offset+length);
    if (digest(bytes)!==hash) throw Error('Asset checksum mismatch');
    files.set(name,{bytes,type});
    offset += length;
  }
  if (offset!==packet.length || !files.has(header.entry) || !files.get(header.entry).type.startsWith('text/html'))
    throw Error('Invalid entry or trailing bytes');
  return { files, entry:header.entry, storageID:header.storageID, web, origins:header.origins||[], packageID:pin };
}

function assets(key, snapshot) {
  if (!Object.hasOwn(reviewed,key)) throw Error('Unreviewed package');
  const bytes = snapshot ?? fs.readFileSync(path.join(process.resourcesPath,key+'.ia'));
  const pin = reviewed[key].digest;
  if (digest(bytes)!==pin) throw Error('Package changed. Review sources before updating the pin.');
  return verifiedAssets(bytes,pin);
}

function verifiedAssets(bytes,pin=digest(bytes)) {
  const cli=process.platform==='win32'?'helpers/iactl.exe':'../Helpers/iactl';
  const result = spawnSync(path.join(process.resourcesPath,cli),['--lab-assets'],
    {input:bytes, timeout:10000, env:{}, maxBuffer:32*1024*1024+65540});
  if (result.status!==0) throw Error('iactl rejected the package');
  return decode(result.stdout,pin);
}

function routes(base,files,web=false) {
  const allowed = new Map([...files].map(([key,value])=>[base+key.replaceAll(" ","%20"),value]));
  return request => {
    if (request.method !== 'GET') return;
    const url = request.url.split('#',1)[0];
    const page = request.resourceType === 'mainFrame';
    const key = (page || web) ? url.split('?',1)[0] : url;
    let file = allowed.get(key);
    if(web && key===base+'manifest.json')file=files.get('ia-root.webmanifest');
    if(web && !file && key.endsWith('/'))file=allowed.get(key+'index.html')||allowed.get(key+'index.htm');
    if (!file || (page && !file.type.startsWith('text/html'))) return;
    return file;
  };
}
module.exports = { assets, reviewed, routes, verifiedAssets };

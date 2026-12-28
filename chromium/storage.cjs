'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {randomUUID} = require('node:crypto');
const {app,session} = require('electron');
const quota = 64 * 1024 * 1024;

function open(pkg, mode, testID) {
  if (mode === 'remember' || mode === 'reset') {
    // The Rust reader supplies this key after checking all digests and any signature.
    if (!/^[a-f0-9]{64}$/.test(pkg.storageID)) throw Error('Invalid storage identity');
    const root = path.join(app.getPath('appData'),'IA Player','Web Storage',pkg.storageID);
    fs.mkdirSync(root,{recursive:true,mode:0o700});
    return {id:pkg.storageID, partition:session.fromPath(root,{cache:false}), persistent:true};
  }
  const id = testID || randomUUID();
  return {id, partition:session.fromPartition('lab-'+id,{cache:false}),persistent:false};
}

// Apply a Chromium quota before navigation, including to private sessions.
// DOM localStorage has its own smaller browser limit.
const clearing=new WeakMap();
async function configure(contents,base,reset) {
  const partition=contents.session;
  if (reset) {
    const task=(clearing.get(partition) || Promise.resolve()).then(()=>partition.clearStorageData());
    clearing.set(partition,task);
    try { await task; }
    finally { if(clearing.get(partition)===task) clearing.delete(partition); }
  } else if (clearing.has(partition)) {
    await clearing.get(partition);
  }
  if(contents.isDestroyed()) return;
  contents.debugger.attach();
  await contents.debugger.sendCommand('Storage.overrideQuotaForOrigin',{origin:base,quotaSize:quota});
}
module.exports={open,configure,quota};

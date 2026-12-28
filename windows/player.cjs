'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {createHash} = require('node:crypto');

function snapshot(file) {
  if (!/^[a-z]:\\/i.test(file) || file.slice(2).includes(':') ||
      path.extname(file).toLowerCase() !== '.ia' || fs.lstatSync(file).isSymbolicLink())
    throw Error('Choose a local .ia file.');
  const fd = fs.openSync(file,'r');
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || !stat.size || stat.size > 16*1024*1024)
      throw Error('Choose a regular file up to 16 MiB.');
    const bytes = Buffer.alloc(stat.size);
    if (fs.readSync(fd,bytes,0,bytes.length,0)!==bytes.length) throw Error('Incomplete file.');
    return bytes;
  } finally { fs.closeSync(fd); }
}

function review(bytes,reader) {
  const result = spawnSync(reader,[],{input:bytes,windowsHide:true,timeout:10000,maxBuffer:1400000});
  if (result.status!==0) throw Error('The IA reader rejected this file.');
  const model = JSON.parse(result.stdout);
  if (model.packageID!==createHash('sha256').update(bytes).digest('hex') || !['offline-web','web'].includes(model.profile))
    throw Error('A verified web artifact is required.');
  return model;
}

async function start(openPackage) {
  const {app,dialog,Menu,nativeImage} = require('electron');
  const {verifiedAssets} = require('./package.cjs');
  const {supervise} = require('./limits.cjs');
  Menu.setApplicationMenu(null);
  app.setAppUserModelId('IA.Player');
  // No IPC or permission bridge. Only the trusted main process opens files.
  const arg = process.argv.slice(1).find(p=>/\.ia$/i.test(p));
  const file = arg ?? (await dialog.showOpenDialog({title:'Open in IA Player',
    properties:['openFile'],filters:[{name:'Interactive Artifacts',extensions:['ia']}]})).filePaths[0];
  if (!file) return app.quit();
  const bytes = snapshot(path.resolve(file));
  const model = review(bytes,path.join(process.resourcesPath,'helpers','ia-reader.exe'));
  let icon;
  if (model.rgba) {
    const pixels = Buffer.from(model.rgba,'base64');
    if(pixels.length!==640*400*4) throw Error('Invalid preview');
    for(let i=0;i<pixels.length;i+=4) [pixels[i],pixels[i+2]]=[pixels[i+2],pixels[i]];
    icon = nativeImage.createFromBitmap(pixels,{width:640,height:400}).resize({width:128});
  }
  const who = model.publisher ? 'Publisher key SHA-256\n'+model.publisher : 'Unsigned artifact';
  const scope = model.project ? 'Signed updates of '+model.project : 'Identical copies of this file';
  const {response} = await dialog.showMessageBox({type:'question',icon,title:'IA Player · Review',
    message:model.title,buttons:['Cancel','Play','Play privately','Clear data…'],defaultId:0,cancelId:0,
    detail:who+'\n\nPlay remembers data on this PC. '+scope+' share it.'+'\n\nFile SHA-256\n'+model.packageID+'\n\nRuns local HTML and JavaScript. Only play files you trust.'});
  if (response===0) return app.quit();
  if (response===3) {
    const confirm=await dialog.showMessageBox({type:'warning',title:'IA Player',
      message:'Clear saved data and play?',detail:scope+' will lose their saved browser data.',
      buttons:['Cancel','Clear and Play'],defaultId:0,cancelId:0});
    if (confirm.response!==1) return app.quit();
  }
  const online=model.profile==='web' && (await dialog.showMessageBox({
    title:'IA Player',message:'Ask before connecting to websites?',
    detail:'You can review each destination during playback. Declared sites (other requests may appear):\n'+(model.origins||[]).join('\n'),
    buttons:['Stay offline','Ask for each site'],defaultId:0,cancelId:0
  })).response===1;
  const {window} = await openPackage('windows',verifiedAssets(bytes,model.packageID),(win,_valid,item)=>{
    if(online){
      win.setTitle('IA Player · Ask before connecting');
      item.prompt=async(op,url)=>{
        const result=await dialog.showMessageBox({title:'IA Player',type:'warning',
          message:op==='origin.code'?'Allow external code or a frame?':'Allow network requests?',
          detail:url+'\nThis site can receive artifact data and your IP address. Remote code may access saved data.',
          buttons:['Deny','Allow this session','Stay offline'],defaultId:0,cancelId:0});
        return result.response===2?'offline':result.response===1;
      };
    }
    supervise(win.webContents,()=>app.exit(1),undefined,item.waitingForAccess);
    win.webContents.on('before-input-event',(event,key)=>{
      if(key.type!=='keyDown'||!key.control) return;
      const view=win.webContents;
      const actions={o:()=>{app.relaunch({args:[]});app.quit();},r:()=>view.reload(),
        '0':()=>view.setZoomFactor(1),'=':()=>view.setZoomFactor(Math.min(3,view.getZoomFactor()+0.1)),
        '-':()=>view.setZoomFactor(Math.max(0.5,view.getZoomFactor()-0.1)),w:()=>win.destroy()};
      if(Object.hasOwn(actions,key.key)){event.preventDefault();actions[key.key]();}
    });
  },response===3?'reset':response===2?'private':'remember',online);
  window.show();
}
module.exports={start,review,snapshot};

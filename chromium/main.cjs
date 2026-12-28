'use strict';
const { app, BrowserWindow, Menu, protocol } = require('electron');
const storage = require('./storage.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { assets, reviewed, routes, verifiedAssets } = require('./package.cjs');

const embedded = require('./package.json').name === 'ia-playback';
const windowsPlayer = process.platform==='win32' && require('./package.json').name==='ia-windows';
const test = !windowsPlayer && !embedded && process.argv.includes('--self-test');
const stateTest = test && process.argv.find(arg=>arg.startsWith('--state-test='));
const capture = !windowsPlayer && !embedded && process.argv.includes('--ia-capture');
const probe = process.argv.find(arg=>arg.startsWith('--lab-probe='));
const busy = process.argv.includes('--lab-busy');
const memoryTest = process.argv.includes('--lab-memory');
if ((!windowsPlayer && !process.mas) || app.getAppPath() !== path.join(process.resourcesPath,'app') ||
    app.commandLine.hasSwitch('no-sandbox')) {
  console.error('Use the signed chromium-lab launcher');
  process.exit(1);
}
const scratch = fs.mkdtempSync(path.join(app.getPath('temp'), 'ia-session-'));
app.once('quit', () => {
  if (!windowsPlayer) return fs.rmSync(scratch, {recursive:true, force:true});
  // Chromium holds Windows profile locks beyond the quit event.
  const worker = require('node:child_process').spawn(process.execPath,
    [path.join(__dirname,'cleanup.cjs'),String(process.pid),scratch], {
      detached:true, windowsHide:true, stdio:'ignore',
      env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}
    });
  worker.on('error',error=>console.error('Session cleanup unavailable',error.code));
  worker.unref();
});
app.setPath('userData', scratch);
app.setPath('sessionData', scratch);
app.enableSandbox();
if (windowsPlayer) {
  app.commandLine.appendSwitch('force-webrtc-ip-handling-policy','disable_non_proxied_udp');
  app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
  app.commandLine.appendSwitch('disable-quic');
}

if (embedded) {
  app.on('render-process-gone', () => app.exit(1));
  process.on('unhandledRejection', () => app.exit(1));
}
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('js-flags','--max-old-space-size=96');
protocol.registerSchemesAsPrivileged([{ scheme:'ia-lab', privileges:{ standard:true, secure:true, supportFetchAPI:true, corsEnabled:true } }]);

app.on('window-all-closed', () => { if (!test && !embedded) app.quit(); });
const windows = new Map();

async function openPackage(key, fixture, attach, mode) {
  const existing = windows.get(key);
  if (existing) { existing.window.focus(); return existing; }
  const pkg = (stateTest || windowsPlayer || embedded || capture)
    ? fixture : (test && fixture ? verifiedAssets(fixture) : assets(key));
  const {files,entry} = pkg;
  const {id,partition,persistent}=storage.open(pkg,mode,test && key==='waves' ? 'storage-check' : undefined);
  const base = 'ia-lab://' + id + '/';
  const lookup = routes(base,files);

  partition.setPermissionRequestHandler((_contents,_permission,answer) => answer(false));
  partition.setPermissionCheckHandler(() => false);
  partition.setDevicePermissionHandler(()=>false);
  partition.setDisplayMediaRequestHandler((_request,callback)=>callback({}));
  const denyDownload=event=>event.preventDefault();
  partition.on('will-download',denyDownload);
  partition.webRequest.onBeforeRequest((request, done) => {
    done({cancel: !lookup(request)});
  });
  const policy = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  partition.protocol.handle('ia-lab', request => {
    const file = lookup({url:request.url,method:request.method,
      resourceType:request.mode==='navigate' ? 'mainFrame' : 'resource'});
    if (!file) return new Response(null, {status:403});
    const media = /^(audio|video)\//.test(file.type);
    const part = media ? require('./range.cjs')(file.bytes,request.headers.get('range')) : {body:file.bytes,status:200};
    return new Response(part.body, {status:part.status,headers:{
      ...part.headers,
      'Content-Type':file.type, 'Content-Security-Policy':policy,
      'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-store'
    }});
  });
  const window = new BrowserWindow({
    title:embedded ? 'IA Player • Offline' : 'IA Chromium Lab • '+(reviewed[key]?.title || 'Print run'), width:1024, height:820, minWidth:440, minHeight:560,
    ...(embedded ? {frame:false,focusable:false,skipTaskbar:true,minWidth:1,minHeight:1} : {}),
    ...(windowsPlayer ? {title:'IA Player · Offline',icon:path.join(app.getAppPath(),'mark.png')} : {}),
    ...(capture ? {width:1024,height:640,useContentSize:true,frame:false,skipTaskbar:true} : {}),
    show:false, backgroundColor:'#0a101d',
    webPreferences:{ preload:windowsPlayer || capture ? undefined : path.join(app.getAppPath(),'preload.cjs'), offscreen:embedded ? {useSharedTexture:true} : false, backgroundThrottling:!embedded && !capture, session:partition, sandbox:true, contextIsolation:true, nodeIntegration:false,
      webSecurity:true, webviewTag:false, devTools:false, disableDialogs:true, navigateOnDragDrop:false }
  });
  const contents = window.webContents;
  contents.on('will-prevent-unload',event=>event.preventDefault());
  contents.on('select-bluetooth-device',(event,_list,callback)=>{ event.preventDefault();callback(''); });
  contents.setWindowOpenHandler(() => ({action:'deny'}));
  for (const name of ['will-navigate','will-frame-navigate']) {
    contents.on(name, event=>{
      if (!event.isMainFrame || !lookup({url:event.url,method:'GET',resourceType:'mainFrame'}))
        event.preventDefault();
    });
  }
  for (const name of ['will-redirect','will-attach-webview'])
    contents.on(name, event => event.preventDefault());
  window.on('page-title-updated', event => event.preventDefault());
  const item = { window, base, partition };
  windows.set(key,item);
  window.once('closed',()=>{
    windows.delete(key);
    partition.protocol.unhandle('ia-lab');
    partition.webRequest.onBeforeRequest((_request,done)=>done({cancel:true}));
    files.clear();
    partition.removeListener('will-download',denyDownload);
    if(persistent) partition.flushStorageData();
    else partition.clearStorageData().catch(()=>{});
  });
  if (attach) attach(window,url=>!!lookup({url,method:'GET',resourceType:'mainFrame'}));
  try {
    if (mode) await storage.configure(contents,base,mode==='reset');
    if (!window.isDestroyed()) await window.loadURL(base+entry);
  } catch(error) {
    if (!window.isDestroyed()) throw error;
  }
  if (!test && !embedded && !capture && !windowsPlayer) {
    window.show();
    console.log(reviewed[key].title+' ready • Chromium '+process.versions.chrome);
  }
  return item;
}

async function launch() {
  if(stateTest) return require('./storage-test.cjs')(openPackage,stateTest.split('=')[1]);
  if (windowsPlayer) {
    try { await require('./windows.cjs').start(openPackage); }
    catch { require('electron').dialog.showErrorBox('IA Player','Unable to open this local offline artifact. Check its format and signature.'); app.quit(); }
    return;
  }
  if (capture) {
    app.dock?.hide();
    const length=fs.fstatSync(0).size;
    if (!length || length>16*1024*1024) throw Error('Invalid capture input');
    const data=Buffer.alloc(length);
    if(fs.readSync(0,data,0,length,0)!==length) throw Error('Truncated input');
    const {window}=await openPackage('capture',verifiedAssets(data),win=>{
      win.webContents.setAudioMuted(true);
      require('./limits.cjs').supervise(win.webContents,()=>app.exit(1));
    });
    await new Promise(resolve=>setTimeout(resolve,350));
    const page=await window.webContents.capturePage(undefined,{stayHidden:true});
    if(page.isEmpty()) throw Error('No preview frame');
    const image=page.resize({width:640,height:400,quality:'best'}).toPNG();
    fs.writeFileSync(1,image);
    window.destroy();
    app.quit();
    return;
  }
  if (embedded) {
    Menu.setApplicationMenu(null);
    require('./session.cjs')(openPackage);
    return;
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'IA Chromium Lab',submenu:[
    {label:'Reload', accelerator:'CmdOrCtrl+R', click:()=>BrowserWindow.getFocusedWindow()?.reload()},
    {label:'Stop and close all',accelerator:'CmdOrCtrl+.',click:()=>{ console.log('STOP'); app.quit(); }},
    {role:'close'}, {role:'quit'}
  ]},{label:'Artifacts',submenu:Object.keys(reviewed).map((key,i)=>({
    label:reviewed[key].title, accelerator:'CmdOrCtrl+'+(i+1),
    click:()=>openPackage(key).catch(fail)
  }))}]));
  const first = await openPackage('waves');
  const {window} = first;
  const contents = window.webContents;
  if (test) {
    if (probe) await require('./checks.cjs')(contents,Number(probe.split('=')[1]),scratch);
    await require('./test.cjs')(window,scratch);
    if (!busy && !memoryTest) {
      const second = await openPackage('shore');
      await require('./test.cjs').isolation(first,second);
      second.window.destroy();
      window.destroy();
      await require('./test.cjs').gallery(openPackage);
      await require('./test.cjs').qualification(openPackage);
      app.quit();
      return;
    }
    if (busy) {
      contents.on('page-title-updated',(_event,title)=>{
        if(title==='IA busy') console.log('BUSY '+contents.getOSProcessId());
      });
      await contents.executeJavaScript(`(() => {
        document.title = 'IA busy';
        const deadline = performance.now()+8000;
        while(performance.now()<deadline) Math.sqrt(performance.now());
      })()`);
      throw Error('Busy test survived Stop');
    }
    if (memoryTest) {
      console.log('MEMORY '+contents.getOSProcessId());
      await new Promise(resolve => process.stdin.once('data',resolve));
      await contents.executeJavaScript(`globalThis.labBytes = new Uint8Array(64*1024*1024);
        labBytes.fill(73); labBytes.length`);
      return;
    }
    window.destroy();
    app.quit();
  }
}
function fail(error) { console.error(error); app.exit(1); }
if (capture) setTimeout(()=>app.exit(1),10000).unref();
if (test) {
  const extra=stateTest==='--state-test=write' ? Number(process.env.IA_SOAK_SECONDS||0) : 0;
  setTimeout(()=>app.exit(1),35000+1000*Math.min(3600,Math.max(0,extra))).unref();
}
app.whenReady().then(launch).catch(fail);

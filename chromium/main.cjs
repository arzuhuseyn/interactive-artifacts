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
const onlineEngine=embedded && process.argv.includes('--ia-connected');
if (windowsPlayer || onlineEngine) {
  app.commandLine.appendSwitch('dns-prefetch-disable');
  app.commandLine.appendSwitch('disable-features','PreconnectToSearch,SpeculationRulesPrefetch,Prerender2');
  app.commandLine.appendSwitch('force-webrtc-ip-handling-policy','disable_non_proxied_udp');
  app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND, EXCLUDE 127.0.0.1');
  app.commandLine.appendSwitch('disable-quic');
}

if (embedded) {
  app.on('render-process-gone', () => app.exit(1));
  process.on('unhandledRejection', error => {console.error(error);app.exit(1);});
}
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('js-flags','--max-old-space-size=96');
protocol.registerSchemesAsPrivileged([{ scheme:'ia-lab', privileges:{ standard:true, secure:true, supportFetchAPI:true, corsEnabled:true } }]);

app.on('window-all-closed', () => { if (!test && !embedded) app.quit(); });
const windows = new Map();

async function openPackage(key, fixture, attach, mode, ask=false, youtubeSupport=false) {
  const existing = windows.get(key);
  if (existing) { existing.window.focus(); return existing; }
  const pkg = (stateTest || windowsPlayer || embedded || capture)
    ? fixture : (test && fixture ? verifiedAssets(fixture) : assets(key));
  const {files,entry} = pkg;
  if(onlineEngine && !pkg.web)throw Error('Connected engine requires IA web');
  const online=pkg.web && (onlineEngine || (windowsPlayer && ask));
  const network=require('./network.cjs');
  const access=online ? new network.Access((op,url)=>item.prompt(op,url),onlineEngine && youtubeSupport) : null;
  const {id,partition,persistent}=storage.open(pkg,mode,test && key==='waves' ? 'storage-check' : undefined);
  const base = 'ia-lab://' + id + '/';
  const lookup = routes(base,files,pkg.web);

  partition.setPermissionRequestHandler((_contents,_permission,answer) => answer(false));
  partition.setPermissionCheckHandler(() => false);
  partition.setDevicePermissionHandler(()=>false);
  partition.setDisplayMediaRequestHandler((_request,callback)=>callback({}));
  const denyDownload=event=>event.preventDefault();
  partition.on('will-download',denyDownload);
  const blank=embedded&&persistent ? base+require('node:crypto').randomUUID() : null;
  const filter=(request, done) => {
    if(request.url===blank)return done({});
    if(lookup(request) || (pkg.web && /^(blob:ia-lab:|data:)/.test(request.url) && !['mainFrame','subFrame'].includes(request.resourceType)))return done({});
    if(!access)return done({cancel:true});
    access.check(request).then(ok=>done({cancel:!ok}),()=>done({cancel:true}));
  };
  partition.webRequest.onBeforeRequest(filter);
  const policy = online
    ? "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob: https:; style-src 'self' 'unsafe-inline' https:; img-src 'self' data: blob: https:; media-src 'self' blob: data: https:; font-src 'self' data: https:; connect-src 'self' blob: https: wss:; worker-src 'self' blob:; frame-src 'self' https:; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; object-src 'none'"
    : pkg.web
    ? "default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data:; connect-src 'self' blob:; worker-src 'self' blob:; frame-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"
    : "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; media-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
  partition.protocol.handle('ia-lab', request => {
    if(request.url===blank)return new Response('<!doctype html><title>Restoring</title>',
      {headers:{'Content-Type':'text/html','Content-Security-Policy':"default-src 'none'"}});
    const file = lookup({url:request.url,method:request.method,
      resourceType:request.mode==='navigate' ? 'mainFrame' : 'resource'});
    if (!file) return new Response(null, {status:403});
    const media = /^(audio|video)\//.test(file.type);
    const part = media ? require('./range.cjs')(file.bytes,request.headers.get('range')) : {body:file.bytes,status:200};
    return new Response(part.body, {status:part.status,headers:{
      ...part.headers,
      'Content-Type':file.type, 'Content-Security-Policy':policy,
      'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff', 'Cache-Control':'no-store'
    }});
  });
  const window = new BrowserWindow({
    title:embedded ? 'IA Player • Offline' : 'IA Chromium Lab • '+(reviewed[key]?.title || 'Print run'), width:1024, height:820, minWidth:440, minHeight:560,
    ...(embedded ? {frame:false,focusable:false,skipTaskbar:true,minWidth:1,minHeight:1} : {}),
    ...(windowsPlayer ? {title:'IA Player · Offline',icon:path.join(app.getAppPath(),'mark.png')} : {}),
    ...(capture ? {width:1024,height:640,useContentSize:true,frame:false,skipTaskbar:true} : {}),
    show:false, backgroundColor:'#0a101d',
    webPreferences:{ additionalArguments:[...(online?['--ia-connected']:[]),...(pkg.web&&embedded?['--ia-forms']:[])], preload:windowsPlayer || capture ? undefined : path.join(app.getAppPath(),'preload.cjs'), offscreen:embedded ? {useSharedTexture:true} : false, backgroundThrottling:!embedded && !capture, session:partition, sandbox:true, contextIsolation:true, nodeIntegration:false,
      webSecurity:true, webviewTag:false, devTools:false, disableDialogs:true, navigateOnDragDrop:false }
  });
  const contents = window.webContents;
  if(onlineEngine && access)network.bindFeeds(contents,partition,access,base);
  contents.on('will-prevent-unload',event=>event.preventDefault());
  contents.on('select-bluetooth-device',(event,_list,callback)=>{ event.preventDefault();callback(''); });
  contents.setWindowOpenHandler(() => ({action:'deny'}));
  for (const name of ['will-navigate','will-frame-navigate']) {
    contents.on(name, event=>{
      if(!event.isMainFrame && online && network.destination(event.url))return;
      if ((!event.isMainFrame && !pkg.web) || !lookup({url:event.url,method:'GET',resourceType:'mainFrame'}))
        event.preventDefault();
    });
  }
  contents.on('will-redirect',event=>{
    if(!online || event.isMainFrame || !network.destination(event.url))event.preventDefault();
  });
  contents.on('will-attach-webview', event => event.preventDefault());
  window.on('page-title-updated', event => event.preventDefault());
  const item = { window, base, partition, web:pkg.web, waitingForAccess:()=>access?.waiting===true };
  windows.set(key,item);
  window.once('closed',()=>{
    access?.close();
    windows.delete(key);
    partition.protocol.unhandle('ia-lab');
    partition.webRequest.onBeforeRequest((_request,done)=>done({cancel:true}));
    files.clear();
    partition.removeListener('will-download',denyDownload);
    if(persistent) partition.flushStorageData();
    else partition.clearStorageData().catch(()=>{});
  });
  if (attach) attach(window,url=>!!lookup({url,method:'GET',resourceType:'mainFrame'}),item);
  try {
    if(access){
      await network.connect(partition,access,app);
      partition.webRequest.onBeforeRequest(filter);
      if(window.isDestroyed())return item;
    }
    if (mode) await storage.configure(contents,base,mode==='reset');
    if(blank&&!window.isDestroyed()){
      item.recovery=require('./recovery.cjs').manage({
        view:contents,partition,base,online,entry,blank,reply:item.backupReply,
        root:path.join(app.getPath('appData'),'IA Player','Recovery',id)
      });
      if(mode==='reset')item.recovery.clear();
    }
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
    catch { require('electron').dialog.showErrorBox('IA Player','Unable to open this artifact. Check its signature or update IA Player for newer formats.'); app.quit(); }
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

// Exercise the packaged Windows app in a disposable copy. This harness never ships.
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
if(process.platform!=='win32') throw Error('Run on Windows');
const dir=fs.mkdtempSync(path.resolve('.build','win-smoke-'));
try {
  fs.cpSync(path.resolve(process.env.IA_SMOKE_SOURCE||'.build/windows/IA Player'),dir,{recursive:true});
  const app=path.join(dir,'resources/app');
  const pkg=path.join(app,'package.json');
  fs.writeFileSync(pkg,JSON.stringify({...JSON.parse(fs.readFileSync(pkg)),main:'smoke.cjs'}));
  fs.writeFileSync(path.join(app,'smoke.cjs'),`
    const {app,dialog}=require('electron');
    const assert=require('node:assert/strict');
    let reviewed=false;
    // Windows GUI processes can lose stderr. Keep failures in the disposable app.
    const report=error=>require('node:fs').appendFileSync(
      require('node:path').join(__dirname,'failure.log'),(error.stack || String(error))+'\\n');
    const player=require('./windows.cjs');
    const start=player.start;
    player.start=async (...args)=>{
      try { return await start(...args); }
      catch(error) { report(error); throw error; }
    };
    dialog.showErrorBox=(_,message)=>{report(message);app.exit(2);};
    dialog.showMessageBox=async options=>{
      assert.equal(options.message,'Bloom');
      assert.equal(options.defaultId,0);
      reviewed=true;
      return {response:1};
    };
    app.once('browser-window-created',(_,win)=>{
      assert.ok(reviewed);
      win.webContents.once('did-finish-load',async()=>{
        try {
          const renderer=app.getAppMetrics().find(p=>p.pid===win.webContents.getOSProcessId());
          assert.ok(renderer && renderer.sandboxed);
          const safe=await win.webContents.executeJavaScript(
            "typeof require==='undefined' && typeof process==='undefined' && location.protocol==='ia-lab:' && document.body.innerText.includes('Bloom')");
          assert.ok(safe);
          const blocked=await win.webContents.executeJavaScript(
            "fetch('https://example.invalid/').then(()=>false,()=>true)");
          assert.ok(blocked);
          app.exit(0);
        } catch(error) { report(error); app.exit(3); }
      });
    });
    require('./main.cjs');
    require('node:fs').writeFileSync(require('node:path').join(__dirname,'session.txt'),app.getPath('userData'));
  `);
  const result=spawnSync(path.join(dir,'IA Player.exe'),[path.resolve('examples/bloom.ia')],{timeout:30000});
  const log=path.join(app,'failure.log');
  if(fs.existsSync(log)) console.error(fs.readFileSync(log,'utf8'));
  if(result.error) throw result.error;
  assert.equal(result.status,0,result.stderr?.toString());
  const scratch=fs.readFileSync(path.join(app,'session.txt'),'utf8');
  assert.match(path.basename(scratch),/^ia-session-[a-zA-Z0-9]{6}$/);
  const deadline=Date.now()+10000;
  const wait=new Int32Array(new SharedArrayBuffer(4));
  while(fs.existsSync(scratch) && Date.now()<deadline) Atomics.wait(wait,0,0,100);
  assert.ok(!fs.existsSync(scratch),'Temporary profile still present after exit');
  console.log('PASS Windows review, sandboxed playback, outbound denial and profile cleanup');
} finally {fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});}

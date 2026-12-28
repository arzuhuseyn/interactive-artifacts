// Exercise the packaged Windows app in a disposable copy. This harness never ships.
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
if(process.platform!=='win32') throw Error('Run on Windows');
const dir=fs.mkdtempSync(path.resolve('.build','win-smoke-'));
try {
  fs.cpSync(path.resolve('.build/windows/IA Player'),dir,{recursive:true});
  const app=path.join(dir,'resources/app');
  const pkg=path.join(app,'package.json');
  fs.writeFileSync(pkg,JSON.stringify({...JSON.parse(fs.readFileSync(pkg)),main:'smoke.cjs'}));
  fs.writeFileSync(path.join(app,'smoke.cjs'),`
    const {app,dialog}=require('electron');
    const assert=require('node:assert/strict');
    let reviewed=false;
    dialog.showErrorBox=()=>app.exit(2);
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
        } catch { app.exit(3); }
      });
    });
    require('./main.cjs');
  `);
  const result=spawnSync(path.join(dir,'IA Player.exe'),[path.resolve('examples/bloom.ia')],{timeout:30000});
  assert.equal(result.status,0,result.stderr?.toString());
  console.log('PASS Windows review before sandboxed playback and outbound denial');
} finally {fs.rmSync(dir,{recursive:true,force:true,maxRetries:5});}

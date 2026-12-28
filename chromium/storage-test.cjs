'use strict';
const assert=require('node:assert/strict');
const {app}=require('electron');
const {assets,verifiedAssets}=require('./package.cjs');
const fs=require('node:fs');
const path=require('node:path');

// Run write and read in separate instances of the signed lab.
module.exports=async function(open,phase){
  const check=async(mode,expected,write=false,name='orbit')=>{
    const pkg=assets(name);
    const {window,partition}=await open('state',pkg,null,mode);
    const view=window.webContents;
    assert.equal(partition.isPersistent(),mode!=='private');
    const result=await view.executeJavaScript(`(async()=>{
      const db=await new Promise((ok,no)=>{
        const req=indexedDB.open('ia-test',1);
        req.onupgradeneeded=()=>req.result.createObjectStore('kv');
        req.onerror=()=>no(req.error);
        req.onsuccess=()=>ok(req.result);
      });
      const value=await new Promise((ok,no)=>{
        const t=db.transaction('kv','readwrite');
        const s=t.objectStore('kv');
        const request=s.get('key');
        if(${write})s.put('stored','key');
        t.oncomplete=()=>ok(request.result??null);
        t.onabort=()=>no(t.error);
      });
      db.close();
      const before=[localStorage.getItem('k'),value,sessionStorage.getItem('k')];
      if(${write}){localStorage.setItem('k','stored');sessionStorage.setItem('k','temporary');}
      return before;
    })()`);
    assert.deepEqual(result,[expected,expected,null]);
    const stats=await view.debugger.sendCommand('Storage.getUsageAndQuota',{origin:view.getURL().split('/').slice(0,3).join('/')});
    assert.equal(stats.overrideActive,true);
    assert.equal(stats.quota,require('./storage.cjs').quota);
    window.destroy();
  };
  if(phase==='write'){
    await check('reset',null,true);
    await check('remember','stored');
    await check('private',null,true);
    await check('private',null);
    await check('remember',null,false,'gust');
  } else {
    await check('remember','stored');
    await check('reset',null);
    await check('remember',null);
  }
  const publicSite=verifiedAssets(fs.readFileSync(path.join(process.resourcesPath,'public-site.ia')));
  assert.deepEqual(publicSite.origins,['https://api.example.org','wss://updates.example.org:8443']);
  const plain=await open('plain',publicSite,null,'private');
  const wc=plain.window.webContents;
  const result=await wc.executeJavaScript(`(async()=>{
    for(let i=0;i<100 && document.querySelector('output').value==='loading';i++)await new Promise(r=>setTimeout(r,20));
    const output=document.querySelector('output');
    const before=output.value;
    document.querySelector('button').click();
    return [before,output.value,document.images[0].naturalWidth,getComputedStyle(document.body).color];
  })()`);
  assert.deepEqual(result,['42','clicked',32,'rgb(17, 26, 42)']);
  const features=await wc.executeJavaScript(`(async()=>{
    const local=await new Promise(resolve=>{
      const req=new XMLHttpRequest();
      req.open('GET','/_assets/math.js');
      req.onload=()=>resolve(req.responseText.length>0);
      req.onerror=()=>resolve(false);
      req.send();
    });
    const nested=await new Promise(resolve=>{
      const frame=document.createElement('iframe');
      frame.src='/details/';
      frame.onload=()=>resolve(frame.contentDocument?.querySelector('output')?.value);
      document.body.append(frame);
    });
    return [local,nested,!!document.createElement('canvas').getContext('2d'),typeof WebGLRenderingContext];
  })()`);
  assert.deepEqual(features,[true,'local',true,'function']);
  console.log('PASS local XHR, inline iframe, canvas and WebGL API');
  await plain.window.loadURL(plain.base+'details/');
  assert.equal(await wc.executeJavaScript("document.querySelector('output').value"),'local');
  plain.window.destroy();
  console.log('PASS ordinary website folder, module, Wasm, CSS, SVG and nested routing');
  const writing=phase==='write';
  const mode=writing?'reset':'remember';
  const gust=await open('state',assets('gust'),null,mode);
  const scores="[document.querySelector('#score').textContent,document.querySelector('#best').textContent]";
  if(writing) await gust.window.webContents.executeJavaScript(`(()=>{
    document.querySelector('#start').click();
    for(let i=0;i<300;i++){
      if(y>380 && vy>0) canvas.dispatchEvent(new PointerEvent('pointerdown'));
      step(.01);
    }
    document.querySelector('#pause').click();
  })()`);
  assert.deepEqual(await gust.window.webContents.executeJavaScript(scores),[writing?'1':'0','1']);
  gust.window.destroy();
  if(writing){
    const guest=await open('state',assets('gust'),null,'private');
    assert.deepEqual(await guest.window.webContents.executeJavaScript(scores),['0','0']);
    guest.window.destroy();
  }

  const garden=await open('state',assets('bloom'),null,mode);
  const bloom=code=>garden.window.webContents.executeJavaScript(code);
  if(writing) await bloom(`
    document.querySelectorAll('#garden button')[12].click();
    document.querySelector('#next').click();
    document.querySelectorAll('#garden button')[6].click();
  `);
  assert.deepEqual(await bloom("[document.querySelector('#level').textContent,document.querySelector('output').value]"),
    ['GARDEN 02 / 05','1 move']);
  if(!writing) assert.equal(await bloom(`
    document.querySelector('#hint').click();
    document.querySelector('.hint').click();
    document.querySelector('output').value
  `),'In bloom! · 2 moves');
  garden.window.destroy();

  const atlas=await open('state',assets('solar-system'),null,mode);
  const solar=code=>atlas.window.webContents.executeJavaScript(code);
  if(writing) await atlas.window.loadURL(atlas.base+'planets/mercury.html');
  assert.equal(await solar("document.querySelector('#visited').textContent"),'1 / 8 visited');
  await atlas.window.loadURL(atlas.base+'quiz.html');
  if(writing) await solar("document.querySelector('#choices button:nth-child(2)').click()");
  assert.equal(await solar("document.querySelector('small').textContent"),'1 correct / 4');
  atlas.window.destroy();
  console.log('PASS Gust, Bloom and Solar System '+phase);

  const example=name=>verifiedAssets(fs.readFileSync(path.join(process.resourcesPath,name+'.ia')));
  // Electron otherwise drops renderer exceptions from executeJavaScript.
  const interact=async (item,script)=>{
    const view=item.window.webContents;
    const result=await view.executeJavaScript(`(()=>{
      try { return {value:${script}}; }
      catch(error) { return {failure:String(error.stack || error)}; }
    })()`);
    if(result.failure) throw Error(view.getURL()+' '+result.failure);
    return result.value;
  };
  const island=await open('night-shift',example('night-shift'),null,mode);
  const cityState=await interact(island,`(()=>{
    if(${writing}){
      selected=40;
      build();
      document.querySelector('#rotate').click();
      document.querySelector('#sky').click();
      document.querySelector('#remix').click();
      document.querySelector('#undo').click();
    }
    return [city[40],angle,light];
  })()`);
  assert.deepEqual(cityState,[12,1,1]);
  island.window.destroy();
  const race=await open('slipstream',example('slipstream'),null,mode);
  const record=await interact(race,`(()=>{
    if(${writing}){
      document.querySelector('#go').click();
      for(let i=0;i<240;i++)advance(.01);
      if(chain!==1)throw Error('First arch missed');
      document.querySelector('#right').click();
      if(lane!==1)throw Error('Lane change failed');
      document.querySelector('#pause').click();
      if(mode!=='paused')throw Error('Pause failed');
      document.querySelector('#go').click();
      objects=[{z:.2,lane:1,gate:false}];x=1;
      advance(.02);
      if(mode!=='over')throw Error('Collision missed');
      document.querySelector('#go').click();
      if(points!==0||lane!==0)throw Error('Restart failed');
      document.querySelector('#pause').click();
    }
    return Number(document.querySelector('#best').textContent);
  })()`);
  assert(record>=160&&record<180);
  race.window.destroy();
  if(writing){
    const pond=await open('koi',example('koi'),null,'private');
    const eaten=await interact(pond,`(()=>{
      if(paused)document.querySelector('#pause').click();
      feed(W/2,H/2);
      for(let i=0;i<360;i++){
        t+=1/60;
        for(const f of fish)move(f,1/60);
      }
      document.querySelector('#swell').click();
      if(!fish.every(f=>f.fear>0))throw Error('Wave did not reach school');
      return score;
    })()`);
    assert(eaten>0);
    pond.window.destroy();
  }
  console.log('PASS Night Shift, Slipstream and pond interactions '+phase);
  const book=await open('daybook',example('daybook'),null,mode);
  const memo=code=>book.window.webContents.executeJavaScript(code);
  if(writing) await memo(`
    document.querySelector('#clean').click();
    document.querySelector('#actions button').click();
    function type(text){
      const editor=document.querySelector('textarea');
      editor.value=text;
      editor.dispatchEvent(new Event('input'));
    }
    type('One #test');
    document.querySelector('#post').click();
    document.querySelector('[title="Edit"]').click();
    type('Revised #test');
    document.querySelector('#post').click();
    document.querySelector('[title="Bookmark"]').click();
    type('Draft');
  `);
  assert.deepEqual(await memo(`
    document.querySelector('#tags button').click();
    document.querySelector('#saved').click();
    document.querySelector('[title="Share memo"]').click();
    [document.querySelector('textarea').value,document.querySelector('dialog[open] p').textContent,
     document.querySelectorAll('.memo').length,document.querySelector('#actions').childElementCount]
  `),['Draft','Revised #test',1,2]);
  if(!writing) assert.equal(await memo(`
    document.querySelector('#close').click();
    document.querySelector('[title="Delete"]').click();
    document.querySelector('#actions button').click();
    document.querySelector('#total').textContent
  `),'0');
  book.window.destroy();
  console.log('PASS Daybook '+phase);

  if(writing){
    const essay=await open('unfinished',example('unfinished'),null,'private');
    if(process.env.IA_SOAK_SECONDS){
      const seconds=Number(process.env.IA_SOAK_SECONDS);
      assert(Number.isInteger(seconds)&&seconds>=30&&seconds<=3600);
      const view=essay.window.webContents;
      view.setBackgroundThrottling(false);
      const pid=view.getOSProcessId();
      const samples=[];
      let previous=0;
      for(let elapsed=0;elapsed<seconds;elapsed+=10){
        await new Promise(resolve=>setTimeout(resolve,10000));
        const stamp=await view.executeJavaScript('clock');
        assert(stamp>previous,'Animation stalled');
        previous=stamp;
        const metrics=app.getAppMetrics().find(p=>p.pid===pid);
        assert(metrics,'Renderer exited');
        samples.push(Math.round(metrics.memory.workingSetSize/1024));
        essay.window.setContentSize(...[[740,640],[1280,800],[900,720]][samples.length%3]);
      }
      console.log('SOAK seconds',seconds,'renderer working set MiB',JSON.stringify(samples));
      assert(Math.max(...samples)<512&&samples.at(-1)-samples[0]<96,'Inspect renderer memory growth');
    }
    const result=await essay.window.webContents.executeJavaScript(`(async()=>{
      const click=s=>document.querySelector(s).click();
      const next=async()=>{click('#next');await new Promise(r=>requestAnimationFrame(r))};
      await next();
      click('#choices button');
      await next();
      document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove',{clientX:480,clientY:210}));
      const slider=document.querySelector('input');
      slider.value=700;slider.dispatchEvent(new Event('input'));
      await next();
      click('#choices button');
      click('#choices button:nth-child(2)');
      await next();
      const ending=document.querySelector('#copy').textContent;
      await next();
      return [ending,document.querySelector('#chapter').textContent];
    })()`);
    assert.match(result[0],/toward you.*700 ms.*two birds/s);
    assert.equal(result[1],'01 / 05');
    essay.window.destroy();
    console.log('PASS Unfinished Consciousness choices and replay');
  }

  const quilt=verifiedAssets(fs.readFileSync(path.join(process.resourcesPath,'patchwork.ia')));
  const {window}=await open('patchwork',quilt,null,phase==='write'?'reset':'remember');
  const paint=phase==='write';
  const restored=await window.webContents.executeJavaScript(`(()=>{
    const cell=document.querySelector('#board button');
    if(${paint})cell.click();
    return [cell.getAttribute('aria-label'),document.querySelector('output').textContent];
  })()`);
  assert.equal(restored[0],'Tile 1, Ink');
  if(!paint) assert.equal(restored[1],'Restored your quilt');
  window.destroy();
  console.log('PASS native storage and Patchwork '+phase);
  app.quit();
};

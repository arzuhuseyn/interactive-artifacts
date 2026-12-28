'use strict';
const assert = require('node:assert/strict');
const path = require('node:path');
const {assets} = require('./package.cjs');

module.exports = async function test(window,scratch) {
  const changed = require("node:fs").readFileSync(path.join(process.resourcesPath,"waves.ia"));
  changed[0] ^= 1;
  assert.throws(()=>assets('waves',changed),/Package changed/);
  const wc = window.webContents;
  assert.equal(wc.session.isPersistent(), false);
  const state = await wc.executeJavaScript(`(() => {
    const canvas = document.querySelector("canvas");
    const pixels = canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height).data;
    const metric = () => document.querySelector("#metric").textContent;
    const results = [metric()];
    for (const name of ["boost","cancel"]) {
      document.querySelector('[data-preset="'+name+'"]').click();
      results.push(metric());
    }
    const slider = document.querySelector("#fb");
    slider.value = 4;
    slider.dispatchEvent(new Event('input'));
    results.push(metric());
    document.querySelector("#reset").click();
    results.push(metric());
    return {results, node:[typeof require, typeof process, typeof Buffer],
      grid:getComputedStyle(document.querySelector(".controls")).gridTemplateColumns.split(" ").length,
      drawn:pixels.some((v,i)=>i%4===0 && v>180),popup:window.open('about:blank')===null};
  })()`);
  assert.deepEqual(state.results,['Beat rate 0.50 Hz','Amplitude 2.00','Amplitude 0.00','Beat rate 1.00 Hz','Beat rate 0.50 Hz']);
  assert.deepEqual(state.node,['undefined','undefined','undefined']);
  assert.equal(state.drawn,true);
  assert.equal(state.popup,true);
  assert.equal(state.grid,3);
  const preview = await wc.capturePage();
  assert.ok(!preview.isEmpty());
  require('node:fs').writeFileSync(path.join(scratch,'wave-preview.png'),preview.resize({width:840}).toPNG());
  window.setContentSize(560,700);
  await new Promise(resolve=>setTimeout(resolve,200));
  assert.equal(await wc.executeJavaScript('getComputedStyle(document.querySelector(".controls")).gridTemplateColumns.split(" ").length'),1);
  console.log('PASS Chromium',process.versions.chrome,'Electron',process.versions.electron,
    'pin, ephemeral session, DOM, Canvas, CSS grid, presets, input, reset, Node globals and popup denial');
};

module.exports.isolation = async function isolation(waves,shore) {
  assert.notEqual(waves.base,shore.base);
  assert.notEqual(waves.partition,shore.partition);
  assert.equal(shore.partition.isPersistent(),false);
  const a = waves.window.webContents, b = shore.window.webContents;
  const results = await b.executeJavaScript(`(async () => {
    const loaded = await document.fonts.load('700 48px Space');
    if(loaded.length!==1) throw Error('Missing local font');
    for(let i=0;i<80 && !document.querySelector('img').src;i++)
      await new Promise(resolve=>setTimeout(resolve,25));
    const names = [];
    for (let i=0;i<3;i++) {
      const image = document.querySelector('img');
      await image.decode();
      names.push([document.querySelector('h1').textContent,image.naturalWidth]);
      document.querySelector('#next').click();
    }
    const response = await fetch('../data/prints.json');
    const data = await response.json();
    return [names,document.fonts.check('700 48px Space'),data.length,
            document.querySelectorAll('#palette i').length,response.headers.get('content-type')];
  })()`);
  assert.deepEqual(results,[[['First light',720],['High tide',720],['Blue hour',720]],true,3,5,'application/json; charset=utf-8']);
  for (const [own,other,target] of [[a,b,shore.base],[b,a,waves.base]]) {
    await own.executeJavaScript("localStorage.setItem('test-private', 'local')");
    assert.equal(await other.executeJavaScript("localStorage.getItem('test-private')"),null);
    await own.executeJavaScript("localStorage.removeItem('test-private')");
    const checks = await own.executeJavaScript(`(async () => {
      async function readable(url,method='GET') {
        try { return (await fetch(url,{method})).ok; } catch { return false; }
      }
      return Promise.all([readable('/main.js'),readable('${target}main.js'),
        readable('/main.js?x=1'),readable('/manifest.json'),readable('/main.js','POST'),
        readable('/missing.png'),readable('/.ia.json')]);
    })()`);
    assert.deepEqual(checks,[true,false,false,false,false,false,false]);
  }
  console.log('PASS package isolation, local font, PNG, CSS, JSON, print controls and storage');
};

module.exports.gallery = async open => {
  const tests = {
    gust: [`(() => {
      document.querySelector('#start').click();
      for(let i=0;i<300;i++){
        if(y>380 && vy>0) canvas.dispatchEvent(new PointerEvent('pointerdown'));
        step(.01);
      }
      const first=document.getElementById('score').textContent;
      document.querySelector('#pause').click();
      const paused=mode;
      document.querySelector('#start').click();
      for(let i=0;i<200 && mode==='flying';i++) step(.01);
      const ended=mode;
      document.querySelector('#start').click();
      return [first,paused,ended,mode,points];
    })()`, ['1','paused','over','flying',0]],
    bloom: [`(() => {
      const results=[];
      for(let level=0;level<5;level++){
        document.querySelector('#garden button').click();
        document.querySelector('#reset').click();
        for(let i=0;i<25 && document.querySelector('#next').hidden;i++){
          document.querySelector('#hint').click();
          document.querySelector('.hint').click();
        }
        results.push(document.querySelectorAll('[aria-pressed=true]').length);
        document.querySelector('#next').click();
      }
      return results;
    })()`, [25,25,25,25,25]],
    orbit: [`(() => {
      const count=()=>document.querySelector('output').value;
      const before=count();
      document.querySelector('#pause').click();
      document.querySelector('#clear').click();
      const cleared=count();
      const input=document.querySelector('input');
      input.value=150; input.dispatchEvent(new Event('input'));
      const setting=document.querySelector('b').textContent;
      const surface=document.querySelector('canvas'), rect=surface.getBoundingClientRect();
      surface.setPointerCapture=()=>{};
      for(const type of ['pointerdown','pointerup']) surface.dispatchEvent(new PointerEvent(type,{
        clientX:rect.left+rect.width/2+100,clientY:rect.top+rect.height/2+(type==='pointerup'?70:0)}));
      const added=count();
      document.querySelector('#reset').click();
      return [before,cleared,setting,added,count()];
    })()`, ['5 comets','0 comets','150%','1 comet','5 comets']]
  };
  for (const [key,[script,expected]] of Object.entries(tests)) {
    const {window}=await open(key);
    assert.deepEqual(await window.webContents.executeJavaScript(script),expected,key);
    if (key==='gust' || key==='orbit') {
      const sharp = await window.webContents.executeJavaScript(`(() => {
        render(0);
        const c = document.querySelector('canvas');
        const ratio = c.width / c.height;
        const width = Math.min(c.clientWidth, c.clientHeight * ratio);
        return Math.abs(c.width - width*Math.min(2,devicePixelRatio)) < 23;
      })()`);
      assert.ok(sharp,key+' canvas resolution');
    }
    window.destroy();
  }
  const tide=await open('tide');
  const media=await tide.window.webContents.executeJavaScript(`(async()=>{
    const video=document.querySelector('video'), audio=document.querySelector('audio');
    const sleep=()=>new Promise(resolve=>setTimeout(resolve,30));
    audio.muted=true;
    for(let i=0;i<100 && (!video.videoWidth || !audio.duration);i++) await sleep();
    if(!video.videoWidth || !audio.duration) return ['decode error',video.error?.message,audio.error?.message];
    const part=await fetch('media/surf.wav',{headers:{Range:'bytes=0-3'}});
    document.querySelector('#play').click();
    for(let i=0;i<100 && (video.currentTime<.1 || audio.currentTime<.1);i++) await sleep();
    const advancing=video.currentTime>0 && audio.currentTime>0;
    video.pause();
    const seek=document.querySelector('#seek');
    seek.value=5;seek.dispatchEvent(new Event('input'));
    for(let i=0;i<100 && (video.seeking || Math.abs(audio.currentTime-5)>.1);i++) await sleep();
    return [video.videoWidth,Math.round(audio.duration),part.status,await part.text(),advancing,
      Math.round(video.currentTime),Math.round(audio.currentTime),video.paused,audio.paused];
  })()`,true);
  assert.deepEqual(media,[960,8,206,'RIFF',true,5,5,true,true]);
  tide.window.destroy();
  console.log('PASS local video, audio, range reads and seeking');
  const atlas=await open('solar-system');
  const wc=atlas.window.webContents;
  const js=code=>wc.executeJavaScript(code,true);
  async function visit(action,path) {
    if (wc.getURL()===atlas.base+path) {
      const loaded=new Promise(resolve=>wc.once('did-finish-load',resolve));
      action();
      await loaded;
    } else {
      action();
      for (let i=0;i<120 && (wc.getURL()!==atlas.base+path || wc.isLoadingMainFrame());i++)
        await new Promise(resolve=>setTimeout(resolve,25));
    }
    assert.equal(wc.getURL(),atlas.base+path);
  }
  await visit(()=>js("document.querySelector('#links a').click()"),'planets/mercury.html');
  for(const name of ['venus','earth','mars','jupiter','saturn','uranus','neptune']){
    await visit(()=>js("document.querySelector('aside a:last-child').click()"),'planets/'+name+'.html');
  }
  assert.equal(await js("document.querySelector('#visited').textContent"),'8 / 8 visited');
  await visit(()=>wc.navigationHistory.goBack(),'planets/uranus.html');
  await visit(()=>wc.navigationHistory.goForward(),'planets/neptune.html');
  await visit(()=>wc.reload(),'planets/neptune.html');
  await visit(()=>js("document.querySelector('nav a:nth-of-type(2)').click()"),'gravity.html');
  const fall=await js(`(async()=>{
    for(let i=0;i<80 && !document.querySelector('output').value;i++) await new Promise(r=>setTimeout(r,25));
    document.querySelector('button').click();
    return document.querySelector('output').value;
  })()`);
  assert.equal(fall,'3.29 s');
  await visit(()=>js("document.querySelector('nav a:last-child').click()"),'quiz.html');
  await js("document.querySelector('#choices button:nth-child(2)').click()");
  await visit(()=>wc.reload(),'quiz.html');
  assert.equal(await js("document.querySelector('small').textContent"),'1 correct / 4');
  for (const target of ['https://example.invalid/',atlas.base+'lib/art.js','data:text/html,test',atlas.base+'missing.html']) {
    await js('location.assign('+JSON.stringify(target)+')').catch(()=>{});
    await new Promise(resolve=>setTimeout(resolve,80));
    assert.equal(wc.getURL(),atlas.base+'quiz.html');
  }
  atlas.window.destroy();
  console.log("PASS solar pages, history, module imports, simulation, state and navigation policy");
  const sample = require('node:fs').readFileSync(path.join(process.resourcesPath,'print-run.ia'));
  const {window} = await open('print-run',sample);
  const values = await window.webContents.executeJavaScript(`(async () => {
    for(let i=0;i<80 && !document.querySelector("input");i++) await new Promise(resolve=>setTimeout(resolve,25));
    const input = document.querySelector("input");
    const result = document.querySelector("output");
    const before = result.value;
    input.value=5;
    input.dispatchEvent(new Event("input",{bubbles:true}));
    const changed = result.value;
    document.querySelector("#reset").click();
    return [before,changed,result.value];
  })()`);
  assert.deepEqual(values, ['40','50','40']);
  window.destroy();
  console.log("PASS gallery flight, puzzles, comet controls and MCP calculator");
};

module.exports.qualification=async open=>{
  for(const name of ['react','vue']){
    const {window}=await open(name,require('node:fs').readFileSync(path.join(process.resourcesPath,name+'.ia')));
    const wc=window.webContents;
    for(const [id,value] of [['add','1'],['reset','0']]){
      await wc.executeJavaScript("document.getElementById('"+id+"').click()",true);
      assert.equal(await wc.executeJavaScript("document.querySelector('output').textContent"),value);
    }
    window.destroy();
    console.log("PASS offline "+name);
  }
  const {supervise,limits,connectedLimits,exceeded}=require('./limits.cjs');
  assert.equal(exceeded({memoryKiB:800*1024},limits),'memory');
  assert.equal(exceeded({memoryKiB:800*1024},connectedLimits),undefined);
  assert.equal(exceeded({memoryKiB:1280*1024+1},connectedLimits),'memory');
  assert.deepEqual({...connectedLimits,memoryKiB:limits.memoryKiB},limits);
  const bytes=require('node:fs').readFileSync(path.join(process.resourcesPath,'counter.ia'));
  const load=()=>open('user-package',bytes);
  const videos=require('node:fs').readFileSync(path.join(process.resourcesPath,'videos.ia'));
  const requests=[];
  const videoTest=await open('video-check',videos,(window,valid)=>{
    const respond=require('./permissions.cjs')(window.webContents,valid,event=>{
      requests.push([event.operation,event.value]);
      respond({token:event.token,ok:false});
    });
  });
  const videoPage=videoTest.window.webContents;
  const point=await videoPage.executeJavaScript(`(()=>{
    const buttons=document.querySelectorAll('button');
    if(buttons.length!==2)throw Error('Missing local placeholders');
    buttons[0].click();
    const box=buttons[0].getBoundingClientRect();
    return {x:Math.round(box.x+10),y:Math.round(box.y+8)};
  })()`);
  assert.equal(requests.length,0);
  videoTest.window.show();
  videoTest.window.focus();
  for(const type of ['mouseDown','mouseUp'])videoPage.sendInputEvent({type,...point,button:'left',clickCount:1});
  for(let i=0;i<50&&!requests.length;i++)await new Promise(r=>setTimeout(r,40));
  assert.deepEqual(requests,[['video.embed','https://www.youtube-nocookie.com/embed/IA_test-001']]);
  videoTest.window.destroy();
  console.log('PASS isolated video placeholders, trusted clicks and denial');
  const calls=[];
  let answer;
  const first=await open('permission-check',bytes,(window,valid)=>{
    answer=require('./permissions.cjs')(window.webContents,valid,event=>{
      calls.push(event.operation);
      answer({token:'stale',ok:true,value:'wrong'});
      answer({token:event.token,ok:event.operation!=='clipboard.read',value:'simulated'});
    });
  });
  const page=first.window.webContents;
  const request=(operation,gesture=true)=>page.executeJavaScript(
    'ia.request('+JSON.stringify(operation)+').catch(()=>"denied")',gesture);
  assert.equal(await request('camera.photo',false),'denied');
  assert.equal(await request('unknown'),'denied');
  assert.equal(await request('clipboard.read'),'denied');
  for(const name of ['camera.photo','microphone.clip','network.get','file.open','file.save','storage.read','storage.write','clipboard.write'])
    assert.equal(await request(name),'simulated');
  assert.equal(calls.length,9);
  console.log('PASS isolated requests, gesture, denial, simulated media, stale tokens');
  const report=await page.executeJavaScript(`(async()=>{
    document.querySelector('#add').click();
    sessionStorage.setItem('prior','private');
    localStorage.setItem('prior','private');
    const denied=async url=>{try {await fetch(url);return false;}catch{return true;}};
    return [document.querySelector('output').value,typeof process,typeof require,typeof Buffer,
      await denied('https://example.invalid/'),await denied('file:///'),window.open('about:blank')===null];
  })()`);
  assert.deepEqual(report,['1','undefined','undefined','undefined',true,true,true]);
  assert.equal(page.getLastWebPreferences().sandbox,true);
  assert.equal(page.getLastWebPreferences().contextIsolation,true);
  assert.equal(page.getLastWebPreferences().nodeIntegration,false);
  const crash=new Promise(resolve=>page.once('render-process-gone',resolve));
  page.forcefullyCrashRenderer();
  await crash;
  first.window.destroy();
  const next=await load();
  assert.notEqual(first.base,next.base);
  assert.notEqual(first.partition,next.partition);
  assert.deepEqual(await next.window.webContents.executeJavaScript(
    "[localStorage.getItem('prior'),sessionStorage.getItem('prior'),document.querySelector('output').value]"),[null,null,'0']);
  for (const [field,reason] of [['cpuSeconds','cpu'],['memoryKiB','memory'],['elapsed','duration'],['stall','unresponsive']]) {
    assert.equal(exceeded({[field]:Number.MAX_SAFE_INTEGER}),reason);
  }
  const wc=next.window.webContents;
  const limited=new Promise(resolve=>supervise(wc,resolve,{...limits,stallMs:850}));
  wc.executeJavaScript('const end=performance.now()+2400;while(performance.now()<end){}').catch(()=>{});
  assert.equal(await limited,'unresponsive');
  next.window.destroy();
  const trial=await load();
  const cpu=new Promise(resolve=>supervise(trial.window.webContents,resolve,{...limits,cpuSeconds:0.03}));
  trial.window.webContents.executeJavaScript('const until=performance.now()+750;while(performance.now()<until){}').catch(()=>{});
  assert.equal(await cpu,'cpu');
  trial.window.destroy();
  console.log('PASS arbitrary package, sandbox policy, CPU, hang, renderer crash, recovery and fresh storage');
};

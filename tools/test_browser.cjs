// Run against the assembled static site with playwright-core and installed Chrome.
'use strict';
const {chromium}=require('playwright-core');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve('.build/site');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.wasm':'application/wasm','.png':'image/png'};
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name));
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){
    res.writeHead(404);res.end();return;
  }
  res.setHeader('Content-Type',mime[path.extname(file)]||'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});
async function run(){
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
  try{
    const page=await browser.newPage();
    page.setDefaultTimeout(4500);
    const errors=[];
    page.on('pageerror',err=>{errors.push(err.message);console.error(err.message)});
    page.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,200))});
    const requests=[];
    page.on('request',r=>requests.push([r.method(),r.url()]));
    for(const width of [375,820,1280]){
      await page.setViewportSize({width,height:800});
      for(const path of ['/','/developers.html','/player.html']){
        await page.goto(base+path);
        if(path!=='/developers.html'){
          const covers=page.locator('.showcase img, #examples img');
          assert.equal(await covers.count(),fs.readdirSync(root+'/gallery').filter(file=>file.endsWith('.png')).length);
          await covers.evaluateAll(images=>Promise.all(images.map(async image=>{
            await image.decode();
            const rect=image.getBoundingClientRect();
            if(!image.naturalWidth||!rect.width||!rect.height)throw Error('Missing gallery image '+image.src);
          })));
        }
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert(overflow<=1,path+' overflow '+overflow+' at '+width);
        if(width===1280||width===375)await page.screenshot({path:'.build/web-'+width+'-'+(path.slice(1)||'home')+'.png'});
      }
    }
    for(const offline of [false,true]){
      const creator=await browser.newPage({viewport:{width:375,height:800}});
      await creator.context().setOffline(offline);
      await creator.addInitScript(disabled=>Object.defineProperty(navigator,'clipboard',{value:{
        writeText:async text=>{if(disabled)throw Error();window.promptCopy=text}
      }}),offline);
      creator.setDefaultTimeout(5000);
      creator.on('console',msg=>{if(msg.type()==='error')console.error(msg.text().slice(0,200))});
      await creator.goto((offline?require('node:url').pathToFileURL(path.resolve('.build/IA-Creator.html')).href:base+'/')+'#package-html');
      await creator.fill('#idea','Make a café menu');
      for(const width of [320,375,820,1280]){
        await creator.setViewportSize({width,height:800});
        assert(await creator.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        assert(await creator.locator('label[for=idea]').evaluate(label=>
          getComputedStyle(label).color==='rgb(25, 25, 25)' && label.offsetHeight<50));
      }
      await creator.setViewportSize({width:375,height:800});
      await creator.getByRole('button',{name:'Solar system'}).click();
      assert.match(await creator.inputValue('#idea'),/solar system/);
      await creator.getByRole('button',{name:'Quiz',exact:true}).click();
      await creator.click('#restore-idea');
      assert.equal(await creator.inputValue('#idea'),'Make a café menu');
      await creator.click('#copy-idea');
      const prompt=await creator.evaluate(()=>window.promptCopy||document.querySelector('#prompt-text').value);
      assert(prompt.includes('café menu')&&prompt.includes('manifest.json')&&prompt.includes('SHA-256'));
      assert(await creator.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      const html='<!doctype html><title>Café</title><script>window.executed=true</script>';
      if(offline){
        await creator.setInputFiles('#html-file',{name:'Menu.html',mimeType:'text/html',buffer:Buffer.from(html)});
        await creator.waitForFunction(()=>document.querySelector('#html-source').value.length>0);
      }else{
        await creator.fill('#artifact-title','Menu');
        await creator.fill('#html-source','```html\n'+html+'\n```');
      }
      await creator.click('#make-file');
      await creator.waitForSelector('#download-ia');
      const [download]=await Promise.all([creator.waitForEvent('download'),creator.click('#download-ia')]);
      assert.equal(download.suggestedFilename(),'menu.ia');
      assert(!await creator.evaluate(()=>window.executed));
      await creator.fill('#html-source','bad');
      assert(await creator.isHidden('#download-ia'));
      await creator.click('#make-file');
      assert.match(await creator.textContent('#pack-status'),/HTML/);
      await creator.close();
    }
    console.log('PASS AI prompt, HTML conversion and verified download on site and offline');
    if(process.argv.includes('--author-only'))return;
    await page.locator('#file').setInputFiles({name:'invalid.ia',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
    await page.locator('#status').filter({hasText:'Cannot open'}).waitFor();
    assert.equal(page.frames().length,1);
    await page.locator('#file').setInputFiles('.build/pages-test.ia');
    await page.locator('#metadata').filter({hasText:'Key fingerprint'}).waitFor();
    await page.locator('#play').click();
    await page.frameLocator('iframe').locator('a').click();
    await page.frameLocator('iframe').locator('output').filter({hasText:'42'}).waitFor();
    await page.locator('#stop').click();
    console.log('PASS signed, nested pages with local module and temporary storage');
    for(const [name,target] of [['night-shift','#rotate'],['koi','#swell'],['slipstream','#go'],['daybook','#post'],['unfinished','#next'],['bloom','#garden button'],['gust','#start'],['print-run','output'],['shore','#number'],['tide','video']]){
      await page.locator('#file').setInputFiles('examples/'+name+'.ia');
      await page.locator('#play').waitFor();
      assert.equal(page.frames().length,1);
      await page.locator('#play').click();
      const f=page.frameLocator('iframe');
      await f.locator(target).first().waitFor();
      // The sandbox inserts markup before attaching the local scripts.
      // Let the frame finish layout and paint before sending pointer input.
      await f.locator('body').evaluate(()=>new Promise(done=>{
        requestAnimationFrame(()=>requestAnimationFrame(()=>done()));
      }));
      assert.equal(await f.locator('body').evaluate(()=>self.origin),'null');
      if(name==='night-shift'){
        const before=await f.locator('#pop').textContent();
        await f.locator('canvas').focus();
        await page.keyboard.press('Enter');
        assert.notEqual(await f.locator('#pop').textContent(),before);
        await f.locator('#undo').click();
        assert.equal(await f.locator('#pop').textContent(),before);
      }
      if(name==='koi'){
        await f.locator('canvas').click();
        await f.locator('output').filter({hasText:/[1-9]/}).waitFor();
        await f.locator('#dusk').click();
        assert.equal(await f.locator('#dusk').getAttribute('aria-pressed'),'true');
      }
      if(name==='slipstream'){
        await f.locator('#go').click();
        await f.locator('#bonus').filter({hasText:'+100'}).waitFor();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('p');
        assert.equal(await f.locator('h1').textContent(),'Paused');
      }
      if(name==='daybook'){
        await f.locator('textarea').fill('Browser only');
        await f.locator('#post').click();
        assert.equal(await f.locator('.memo p').first().textContent(),'Browser only');
      }
      if(name==='unfinished'){
        await f.locator('#next').click();
        await f.locator('#choices button').first().click();
        await f.locator('#response').waitFor();
      }
      if(name==='bloom'){
        await f.locator(target).nth(12).click();await f.locator('#next').waitFor();
      }
      if(name==='gust'){await f.locator('#start').click();await f.locator('#pause:enabled').waitFor()}
      if(name==='shore')await f.locator('img').evaluate(img=>img.decode());
      if(name==='tide')await f.locator('video').evaluate(video=>video.play());
      await page.locator('#expand').click();
      await page.locator('#stop').click();assert.equal(page.frames().length,1);
      console.log('PASS browser',name);
    }
    for(const file of fs.readdirSync(root+'/gallery').filter(name=>name.endsWith('.ia'))){
      await page.goto(base+'/'+path.basename(file,'.ia')+'.html');
      await page.locator('#play').waitFor();
      assert((await page.title()).startsWith(await page.locator('#title').innerText()));
      assert.equal(page.frames().length,1);
    }
    assert(requests.every(([,url])=>!url.startsWith('https:')));
    await page.locator('#file').setInputFiles('fixtures/public-site.ia');
    await page.locator('#metadata').filter({hasText:'https://api.example.org'}).waitFor();
    await page.locator('#play').click();
    const publicPage=page.frameLocator('#surface iframe');
    await publicPage.locator('output').filter({hasText:'42'}).waitFor();
    assert.equal(await publicPage.locator('body').evaluate(el=>getComputedStyle(el).color),'rgb(17, 26, 42)');
    await publicPage.locator('img').evaluate(img=>img.decode());
    assert.equal(await publicPage.locator('body').evaluate(()=>new Promise(resolve=>{
      const req=new XMLHttpRequest();
      req.open('GET','/_assets/math.js');
      req.onload=()=>resolve(req.responseText.length>0);
      req.onerror=()=>resolve(false);
      req.send();
    })),true);
    await publicPage.locator('button').click();
    assert.equal(await publicPage.locator('output').innerText(),'clicked');
    await publicPage.locator('a').click();
    await publicPage.locator('output').filter({hasText:'local'}).waitFor();
    await page.locator('#stop').click();
    console.log('PASS plain web folder, SVG, inline CSS/JS, modules, Wasm, nested page and state');
    if(process.env.IA_FRONTENDS){
      for(const framework of ['React','Vue','Svelte']){
        const archive=path.join(process.env.IA_FRONTENDS,framework.toLowerCase()+'.ia');
        if(framework==='Svelte'&&!fs.existsSync(archive))continue;
        await page.locator('#file').setInputFiles(archive);
        await page.locator('#play').click();
        const button=page.frameLocator('#surface iframe').locator('button');
        await button.filter({hasText:framework+' 0'}).click();
        await button.filter({hasText:framework+' 1'}).waitFor();
        await page.locator('#stop').click();
        console.log('PASS production build and interaction',framework);
      }
    }
    const providers=[];
    await page.route('https://**',async route=>{
      providers.push(route.request().url());
      await route.fulfill({contentType:'text/html',body:'<p>Simulated provider</p>'});
    });
    await page.locator('#file').setInputFiles('fixtures/forms.ia');
    await page.locator('#detected').filter({hasText:'Camera or microphone'}).waitFor();
    assert.match(await page.locator('#detected').innerText(),/File selection/);
    assert.equal(await page.locator('#surface iframe').count(),0);
    await page.locator('#cancel').click();
    const videos=async(ask=true)=>{
      await page.locator('#file').setInputFiles('fixtures/videos.ia');
      await page.locator('#videoPrompts').waitFor();
      assert.equal(await page.locator('#videoPrompts').isChecked(),false);
      if(ask)await page.locator('#videoPrompts').check();
      await page.locator('#play').click();
      const f=page.frameLocator('#surface iframe');
      await f.getByText('Watch on YouTube').waitFor();
      assert.equal(await f.locator('iframe').count(),0);
      return f;
    };
    let content=await videos(false);
    await content.getByText('Watch on YouTube').click();
    assert.equal(await page.locator('#video').isVisible(),false);
    assert.deepEqual(providers,[]);
    await page.locator('#stop').click();
    console.log('PASS upfront review, blocked videos and device hints before execution');
    content=await videos();
    await content.getByText('Watch on YouTube').click();
    await page.locator('#blockVideo').click();
    await content.getByText('Watch on Vimeo').click();
    assert.equal(await page.locator('#video').isVisible(),false);
    assert.deepEqual(providers,[]);
    await page.locator('#stop').click();
    content=await videos();
    for(const action of ['allowVideo','rememberVideo','remembered']){
      await content.getByText('Watch on YouTube').click();
      if(action!=='remembered')await page.locator('#'+action).click();
      await page.frameLocator('#stream iframe').frameLocator('iframe').getByText('Simulated provider').waitFor();
      assert.equal(providers.at(-1),'https://www.youtube-nocookie.com/embed/IA_test-001');
      await page.keyboard.press('Escape');
      await page.locator('#stream iframe').waitFor({state:'detached'});
    }
    await page.locator('#forgetVideo').click();
    await content.getByText('Watch on YouTube').click();
    await page.locator('#closeVideo').click();
    await content.getByText('Watch on Vimeo').click();
    await page.locator('#allowVideo').click();
    await page.frameLocator('#stream iframe').frameLocator('iframe').getByText('Simulated provider').waitFor();
    assert.equal(providers.length,4);
    assert.equal(providers.at(-1),'https://player.vimeo.com/video/123456789012?dnt=1');
    await page.locator('#closeVideo').click();
    await page.locator('#stop').click();
    console.log('PASS simulated video consent, block, remember, revoke and teardown');
    await page.goto(base+'/player.html?example=daybook');
    await page.locator('#play').click();
    assert.doesNotMatch(await page.frameLocator('iframe').locator('.memo p').first().textContent(),/Browser only/);
    assert.deepEqual(errors,[]);
    assert(requests.every(([method,url])=>method==='GET'&&(url.startsWith(base+'/')||url.startsWith('blob:')||url.startsWith('data:')||providers.includes(url))));
    console.log('PASS browser layout, review, isolation and reset');
    // Simulate the hosted site with the local build and no external network.
    const hosted=await browser.newPage();
    hosted.setDefaultTimeout(5000);
    const remote=[];
    await hosted.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://iafiles.com')return route.abort();
      const name=url.pathname.slice(1);
      const filename=path.join(root,name);
      if(!fs.existsSync(filename)||!fs.statSync(filename).isFile())return route.abort();
      if(['mark.png','site.js'].includes(name) && route.request().frame()!==hosted.mainFrame())remote.push(name);
      return route.fulfill({path:filename,contentType:mime[path.extname(filename)]||'application/octet-stream'});
    });
    await hosted.goto('https://iafiles.com/player.html');
    await hosted.locator('#file').setInputFiles('fixtures/connected.ia');
    const data=hosted.locator('#siteList input[name=data][value="https://iafiles.com"]');
    await data.waitFor();
    assert.equal(await data.isChecked(),false);
    await hosted.locator('#play').click();
    const image=hosted.frameLocator('#surface iframe').locator('img');
    await image.waitFor();
    assert.equal(await image.evaluate(el=>el.naturalWidth),0);
    assert.deepEqual(remote,[]);
    await hosted.locator('#connections').click();
    await data.check();
    await hosted.locator('#play').click();
    await image.evaluate(el=>el.decode());
    assert.deepEqual(remote,['mark.png']);
    const blocked=await image.evaluate(()=>new Promise(resolve=>{
      const script=document.createElement('script');
      script.onerror=()=>resolve(true);script.onload=()=>resolve(false);
      script.src='https://iafiles.com/site.js';document.head.append(script);
    }));
    assert.equal(blocked,true);
    assert.deepEqual(remote,['mark.png']);
    await hosted.locator('#stop').click();
    console.log('PASS hosted origin choices, credentialless preview, CSP denial, allowed image and teardown');
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());

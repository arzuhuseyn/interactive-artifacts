// Regenerate the static social cards with Node, playwright-core and Chrome.
const {chromium}=require('playwright-core');
const fs=require('node:fs');
const path=require('node:path');
const png=file=>'data:image/png;base64,'+fs.readFileSync(file).toString('base64');
const cards=[
  ['index','Interactive<br>Artifacts','One file. A working experience.','unfinished'],
  ['player','Web Player','Open a .ia file in your browser.','night-shift'],
  ['developers','Developer<br>guide','Build and share your first .ia file.','daybook'],
  ...Object.entries({'night-shift':'Night Shift',koi:'Koi',slipstream:'Slipstream',unfinished:'Unfinished<br>Consciousness',daybook:'Daybook',gust:'Gust',bloom:'Bloom'})
    .map(([id,title])=>[id,title,'Play this artifact in your browser.',id])
];
(async()=>{
const browser=await chromium.launch({channel:'chrome',chromiumSandbox:true});
try{
  const page=await browser.newPage({viewport:{width:1200,height:630}});
  fs.mkdirSync('site/social',{recursive:true});
  for(const [id,title,copy,shot] of cards){
    await page.setContent(`<!doctype html><style>
    *{box-sizing:border-box}body{margin:0;background:#fafaf8;color:#191919;font:500 27px Arial,sans-serif}
    header{display:flex;align-items:center;gap:12px;letter-spacing:-1px;font-weight:bold}
    main{padding:52px 0 0 56px}
    h1{font-size:${id==='unfinished'?68:86}px;letter-spacing:-.065em;line-height:.98;margin:0}
    h1:after{content:'.';color:#ff7359}p{margin:24px 0 0;font-size:26px;letter-spacing:-.7px;color:#535352}
    section{position:absolute;top:50%;transform:translateY(-50%)}
    aside{position:absolute;right:0;top:0;width:570px;height:630px;background:radial-gradient(#bcb1df 1px,transparent 1.5px) center/22px 22px,#e6dfff}
    aside img{width:552px;position:absolute;left:-32px;top:142px;border-radius:22px;box-shadow:0 28px 56px -16px #21134d66}
    footer{position:absolute;bottom:60px;font:24px monospace}
    </style><main><header><img width="66" src="${png('site/mark.png')}">Interactive Artifacts</header>
    <section><h1>${title}</h1><p>${copy}</p></section><footer>iafiles.com</footer>
    <aside><img src="${png('site/gallery/'+shot+'.png')}"></aside></main>`);
    await page.screenshot({path:path.join('site/social',id+'.png')});
  }
}finally{await browser.close()}
})();

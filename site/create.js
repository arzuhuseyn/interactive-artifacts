import {packHTML} from './pack.js';

const byId=id=>document.getElementById(id);
const idea=byId('idea'), promptText=byId('prompt-text');
function clearCopy(){
  promptText.hidden=true;
  byId('copy-status').textContent='';
}
idea.oninput=clearCopy;
const examples=[...document.querySelectorAll('[data-idea]')];
const restore=byId('restore-idea');
let draft='';
restore.onclick=()=>{
  clearCopy();
  idea.value=draft;
  restore.hidden=true;
  idea.focus();
};
for (const example of examples){
  example.onclick=()=>{
    clearCopy();
    if (idea.value.trim() && !examples.some(item=>item.dataset.idea===idea.value)){
      draft=idea.value;
      restore.hidden=false;
    }
    idea.value=example.dataset.idea;
    idea.focus();
  };
}
byId('copy-idea').onclick=async()=>{
  const request=idea.value.trim()||idea.placeholder;
  const prompt=`Build this interactive artifact: ${request}

Return a downloadable .ia file. Make a complete, responsive UTF-8 index.html with inline CSS and JavaScript. No server, CDN, installation, or API keys. Test the main interaction if possible.

Use this packaging recipe:
Create a standard ZIP named artifact.ia with exactly manifest.json and index.html at the root. Use Python zipfile.ZIP_STORED or equivalent, no directory entries or extras. Keep HTML under 8 MiB. Replace TITLE and DESCRIPTION with short plain text. Replace HASH with the lowercase SHA-256 hex of the exact index.html bytes. Write this UTF-8 JSON:
{"format":"0.4","profile":"web","title":"TITLE","description":"DESCRIPTION","version":"1.0.0","entry":"index.html","permissions":{"storage":false,"network":{"origins":[]}},"files":{"index.html":"HASH"}}
Check the ZIP and hash. Never just rename HTML. If you cannot create or attach files, return the complete HTML in one code block so I can paste it into IA Creator.`;
  promptText.hidden=true;
  try {
    await navigator.clipboard.writeText(prompt);
    byId('copy-status').textContent='Copied. Paste into your AI chat to create the file.';
  } catch {
    promptText.value=prompt;
    promptText.hidden=false;
    promptText.select();
    byId('copy-status').textContent='Copy the selected prompt, then paste it into your AI chat.';
  }
};

const title=byId('artifact-title'), source=byId('html-source'), file=byId('html-file');
const button=byId('make-file'), status=byId('pack-status'), link=byId('download-ia');
let revision=0;
function reset(){
  revision++;
  status.textContent='';
  if (!link.hidden) URL.revokeObjectURL(link.href);
  link.hidden=true;
  link.removeAttribute('href');
}
title.oninput=reset;
source.oninput=()=>{file.value='';reset();};
file.onchange=async()=>{
  reset();
  const chosen=file.files[0], current=revision;
  if (!chosen) return;
  source.value='';
  try {
    if (chosen.size>8*1024*1024) throw Error();
    const text=new TextDecoder('utf-8',{fatal:true}).decode(await chosen.arrayBuffer());
    if (current!==revision) return;
    source.value=text;
    if (!title.value.trim()) title.value=chosen.name.replace(/\.html?$/i,'');
  } catch {
    status.textContent='Choose a UTF-8 HTML file up to 8 MiB.';
  }
};

function verify(bytes){
  return new Promise((resolve,reject)=>{
    const worker=new Worker('verify.js');
    const timer=setTimeout(()=>finish(false),15000);
    function finish(ok){
      clearTimeout(timer);
      worker.terminate();
      if (ok) resolve();
      else reject(Error('IA verification failed. Check the title, file size and connection.'));
    }
    worker.onmessage=({data})=>finish(data.report?.manifest?.format==='0.4');
    worker.onerror=()=>finish(false);
    worker.postMessage(bytes,[bytes]);
  });
}
button.onclick=async()=>{
  reset();
  const current=revision;
  button.disabled=true;
  status.textContent='Checking package…';
  try {
    const html=source.value.replace(/^\s*```(?:html)?\s*\n([\s\S]*?)\n```\s*$/i,'$1');
    const blob=await packHTML(title.value,html);
    await verify(await blob.arrayBuffer());
    if (revision!==current) return;
    const slug=title.value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'artifact';
    link.download=slug+'.ia';
    link.href=URL.createObjectURL(blob);
    link.textContent='Download '+link.download+' ↓';
    link.hidden=false;
    status.textContent='Verified IA 0.4 package. Only play code you trust.';
    link.focus();
  } catch(error) {
    if (revision===current) status.textContent=error.message;
  } finally { button.disabled=false; }
};
function showPackager(){
  if (location.hash==='#package-html') byId('package-html').open=true;
}
showPackager();
window.addEventListener('hashchange',showPackager);

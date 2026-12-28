import {execFileSync} from 'node:child_process';
import {existsSync,mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync, linkSync} from 'node:fs';
import {join, dirname, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

const command=process.platform==='win32'?'iactl.exe':'iactl';
const bundled=fileURLToPath(new URL('../'+command,import.meta.url));
const cli = process.env.IACTL || (existsSync(bundled)?bundled:fileURLToPath(new URL('../target/debug/'+command,import.meta.url)));
function run(...args) {
  return execFileSync(cli,args,{encoding:'utf8',timeout:30000,stdio:['ignore','pipe','pipe']});
}
export function build(directory,{capture=false}={}) {
  const result=JSON.parse(run('build',...(capture?[]:['--static']),resolve(directory)));
  run('validate',result.path);
  return result;
}
export function verify(file,fingerprint) {
  if(fingerprint===undefined) return run('validate',resolve(file)).trim();
  if(!/^[a-f0-9]{64}$/.test(fingerprint)) throw Error('Expected a SHA-256 publisher fingerprint');
  return run('verify',resolve(file),fingerprint).trim();
}

function checkPath(name,web=false) {
  const pattern=web?/^[A-Za-z0-9_@-][A-Za-z0-9_@. +\-]*$/:/^[a-z0-9][a-z0-9_.-]*$/;
  if(typeof name!=='string'||name.length>160||name.split('/').length>8||
     name.split('/').some(s=>!pattern.test(s)||/[. ]$/.test(s)||
      /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/.test(s))) throw Error('Invalid portable path');
}

// Both validation and creation use the same inert staging path. No code from the project runs.
export function author({name,title,description,profile='offline-web',origins,entry='index.html',template='empty',files},output) {
  if(typeof name!=='string'||!/^[a-z][a-z0-9-]{0,47}$/.test(name)) throw Error('Invalid project name');
  checkPath(name);
  if(!['offline-web','web'].includes(profile)||profile!=='web'&&origins!==undefined)throw Error('Invalid profile');
  checkPath(entry,profile==='web');
  if(!['empty','vanilla','react','vue'].includes(template)||!Array.isArray(files)||files.length>64)
    throw Error('Invalid template or file count');
  const workspace=output===undefined?tmpdir():resolve(output);
  const temp=mkdtempSync(join(workspace,'.ia-'));
  try {
    const dir=join(temp,name),config=join(dir,'.ia.json');
    const names=new Set(),seen=new Set();
    if(template==='empty') mkdirSync(dir);
    else {
      run('init','--template',template,dir);
      for(const path of JSON.parse(readFileSync(config,'utf8')).files) names.add(path);
    }
    let size=0;
    for(const {path,content,encoding='utf8'} of files) {
      checkPath(path,profile==='web');
      if(seen.has(path)) throw Error('Duplicate file: '+path);
      if(!['base64','utf8'].includes(encoding)||typeof content!=='string'||content.length>11184812)
        throw Error('Invalid encoding or file size');
      const data=Buffer.from(content,encoding);
      size+=data.length;
      if(data.length>8*1024*1024||size>32*1024*1024||data.toString(encoding)!==content)
        throw Error('Invalid encoding or file size');
      names.add(path);
      seen.add(path);
      const target=join(dir,path);
      mkdirSync(dirname(target),{recursive:true});
      writeFileSync(target,data);
    }
    if(!names.has(entry)||!/\.html?$/i.test(entry)) throw Error('Entry must name an included HTML page');
    writeFileSync(config,JSON.stringify({profile,origins,title,description,version:'1.0.0',entry,files:[...names]}));
    const result=build(dir);
    const summary={packageID:result.packageID,validated:true,files:names.size,
      pages:[...names].filter(p=>/\.html?$/i.test(p)),cover:names.has('ia-preview.png')?'custom':'fallback'};
    if(output===undefined) return summary;
    const path=join(workspace,name+'.ia'),preview=join(workspace,name+(result.preview.endsWith('.png')?'.png':'.svg'));
    linkSync(result.preview,preview);
    try {linkSync(result.path,path);}
    catch(error){rmSync(preview);throw error;}
    return {...summary,path,preview};
  } finally {rmSync(temp,{recursive:true,force:true});}
}

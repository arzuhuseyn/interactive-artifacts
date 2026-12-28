import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {author,verify} from './index.js';
import {request} from './player.js';
const dir=mkdtempSync(join(tmpdir(),'ia-sdk-'));
try {
  const project={name:'test',title:'Studio',description:'Counter',template:'vanilla',files:[]};
  const dry=author(project);
  assert.deepEqual(readdirSync(dir),[]);
  const result=author(project,dir);
  assert.equal(result.packageID,dry.packageID);
  assert.match(verify(result.path),/Valid IA/);
  assert.throws(()=>author(project,dir));
  for (const path of ['../test.js','aux.js','bad\\path.js','/test.js','foo/../x']) {
    assert.throws(()=>author({...project,files:[{path,content:''}]}));
  }
  const web={name:'website',title:'Website',description:'Page',profile:'web',origins:['https://example.org'],
    files:[{path:'index.html',content:'<script src="_assets/App.js"></script>'},{path:'_assets/App.js',content:'document.title="Test"'}]};
  assert.match(verify(author(web,dir).path),/Valid IA 0\.4/);
  assert.throws(()=>author({...web,origins:['http://127.0.0.1']}));
  await assert.rejects(request('storage.read'));
  globalThis.ia={request:async (op,v)=>op+v};
  assert.equal(await request('storage.write','ok'),'storage.writeok');
  await assert.rejects(request('storage.write','a'.repeat(8193)));
  console.log('PASS SDK dry run, publication, paths, no overwrite and access');
} finally {rmSync(dir,{recursive:true,force:true});}

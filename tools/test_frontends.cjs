'use strict';
// Run after npm ci in authoring. Install Svelte in .build/web-frameworks
// to include it without shipping its compiler or runtime with IA.
const {execFileSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path');
const esbuild=require('../authoring/node_modules/esbuild');
const work=fs.mkdtempSync(path.resolve('.build/frontends-'));
const svelte=path.resolve('.build/web-frameworks/node_modules');
const apps={
  react:`import React from "react";import {createRoot} from "react-dom/client";
    function Test(){const [n,set]=React.useState(0);return React.createElement("button",{onClick:()=>set(n+1)},"React "+n)}
    createRoot(document.querySelector("main")).render(React.createElement(Test));`,
  vue:`import {createApp,ref,h} from "vue";
    createApp({setup(){const n=ref(0);return ()=>h('button',{onClick:()=>n.value++},'Vue '+n.value)}}).mount('main');`
};
if(fs.existsSync(path.join(svelte,'svelte'))){
  const compiler=require(path.join(svelte,'svelte/compiler'));
  const source='<script>let n=$state(0)</script><button onclick={()=>n++}>Svelte {n}</button>';
  fs.writeFileSync(path.join(work,'App.js'),compiler.compile(source,{filename:'App.svelte',generate:'client'}).js.code);
  apps.svelte=`import {mount} from "svelte"; import App from "./App.js"; mount(App,{target:document.querySelector('main')});`;
}
for(const [name,contents] of Object.entries(apps)){
  const dir=path.join(work,name);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir,'index.html'),'<!doctype html><main></main><script type="module" src="/assets/App-X3.js"></script>');
  esbuild.buildSync({stdin:{contents,resolveDir:work},nodePaths:[path.resolve('authoring/node_modules'),svelte],
    bundle:true,minify:true,format:'esm',conditions:['browser'],outfile:path.join(dir,'assets/App-X3.js')});
  execFileSync(path.resolve('target/debug/iactl'),['pack',dir]);
}
console.log(work);

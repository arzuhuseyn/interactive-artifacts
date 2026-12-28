import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
const recipes={
  react:["export {createElement as h,useState} from 'react';export {createRoot} from 'react-dom/client';",['react','react-dom','scheduler']],
  vue:["export {createApp,h,ref} from '@vue/runtime-dom';",['vue','@vue/runtime-dom','@vue/runtime-core','@vue/reactivity','@vue/shared']]
};
for(const [name,[contents,dependencies]] of Object.entries(recipes)){
  const licenses=[...new Set(dependencies.map(dep=>readFileSync('node_modules/'+dep+'/LICENSE','utf8')))];
  const result=await build({stdin:{contents,resolveDir:process.cwd()},bundle:true,format:'esm',target:'es2022',
    minify:true,write:false,legalComments:'inline',define:{'process.env.NODE_ENV':'"production"',
    __VUE_OPTIONS_API__:'false',__VUE_PROD_DEVTOOLS__:'false',__VUE_PROD_HYDRATION_MISMATCH_DETAILS__:'false'}});
  const header='/*! '+dependencies.join(', ')+'\n'+licenses.join('\n')+'*/\n';
  const file='../cli/templates/'+name+'/vendor.js';
  const output=header+result.outputFiles[0].text;
  if(process.argv.includes('--check')){
    if(output!==readFileSync(file,'utf8')) throw Error('Stale '+file);
  }else writeFileSync(file,output);
}

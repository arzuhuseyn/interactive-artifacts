export interface Project {
  name:string; title:string; description:string; entry?:string;
  profile?:'offline-web'|'web'; origins?:string[];
  template?:'empty'|'vanilla'|'react'|'vue';
  files:Array<{path:string;content:string;encoding?:'utf8'|'base64'}>;
}
export interface Summary {
  packageID:string; validated:true; pages:string[]; files:number; cover:'custom'|'fallback';
}
export interface Output {path:string; preview:string; packageID:string}
export function author(project:Project):Summary;
export function author(project:Project,output:string):Summary & Output;
export function build(directory:string,options?:{capture?:boolean}):Output;
export function verify(file:string,fingerprint?:string):string;

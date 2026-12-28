// Exercise the site's calculation without requiring a browser or external resources.
const { readFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const model = JSON.parse(execFileSync("unzip", ["-p","site/print-run.ia","values.json"]));
const html = readFileSync("site/index.html", "utf8");
const hero = html.split('<div class="showcase">')[0];
assert.match(hero, /<iframe [^>]*sandbox="allow-scripts" src="afterimage.html">/);
assert.match(hero, /href="gallery\/unfinished\.ia" download/);
assert.match(hero, /href="unfinished\.html"/);
const fields = [...html.matchAll(/<input [^>]+min="(\d+)" max="(\d+)" value="(\d+)"/g)];
assert.equal(fields.length, 2);
const inputs = fields.map(([, min, max, initial], index) => {
  const c = model.controls[index];
  assert.deepEqual([+min, +max, +initial], [c.min, c.max, c.initial]);
  return {value:initial, defaultValue:initial, nextElementSibling:{}, addEventListener(name, fn){this[name]=fn;}};
});
const ctx = new Proxy({}, {get: () => () => {}});
const nodes = {canvas:{getContext:()=>ctx}, "#reset":{}, output:{}, "#values":{}};
const document = {querySelectorAll:()=>inputs, querySelector:key=>nodes[key]};
vm.runInNewContext(readFileSync("site/site.js","utf8"), {document});
assert.deepEqual(JSON.parse(nodes["#values"].textContent), model);
assert.equal(nodes.output.value,40);
inputs[0].value=5;
inputs[0].input();
assert.equal(nodes.output.value,50);
inputs[1].value=12;
inputs[1].input();
assert.equal(nodes.output.value,60);
nodes["#reset"].onclick();
assert.equal(nodes.output.value,40);
console.log("PASS site controls, values, calculation and reset");
const target=vm.runInNewContext(readFileSync('site/video.js','utf8')+';videoTarget');
const src='https://www.youtube.com/embed/IA_test-001';
assert.equal(target(src).url,'https://www.youtube-nocookie.com/embed/IA_test-001');
assert.equal(target('https://player.vimeo.com/video/1').provider,'Vimeo');
for(const invalid of [src+'?x=1',src+'#t',src+'\n',src.replace('https','http'),src.replace('.com','.com.evil'),src.replace('www.','login@www.'),'https://player.vimeo.com/video/../1','https://127.0.0.1/',null,{}])
  assert.equal(target(invalid),null);

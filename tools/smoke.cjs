// Fixed trusted source only. This harness provides no sandbox.
const assert=require('node:assert/strict');
const fields={};
global.document={querySelector:q=>fields[q]??=( {
  value:q==='#radius'?'1':q==='#size'?'2':'10000',
  addEventListener:(_,fn)=>fields[q].change=fn,
  getContext:()=>({clearRect(){},beginPath(){},arc(){},stroke(){}})
})};
require('../fixtures/gravity/main.js');
assert.match(fields.output.textContent,/9\.82/);
fields['#radius'].value='2';
fields['#radius'].change();
assert.match(fields.output.textContent,/2\.45/);
require('../fixtures/capacity/main.js');
assert.equal(fields.output.textContent,'19.53 GiB/day');
fields['#size'].value='-1';
fields['#size'].change();
assert.match(fields.output.textContent,/Enter/);
console.log('Four sample behavior assertions passed');

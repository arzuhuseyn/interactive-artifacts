'use strict';
// Run separately after Player closes. Never enumerate or delete other sessions.
const fs = require('node:fs');
const path = require('node:path');
const [parent, scratch] = process.argv.slice(2);
if (!/^[1-9][0-9]*$/.test(parent) ||
    !/^ia-session-[a-zA-Z0-9]{6}$/.test(path.basename(scratch)) ||
    path.relative(fs.realpathSync.native(require('node:os').tmpdir()),fs.realpathSync.native(path.dirname(scratch))) !== '') process.exit(1);

const deadline = Date.now()+10000;
function cleanup() {
  try {
    process.kill(Number(parent),0); // Existence check only.
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    fs.rmSync(scratch,{recursive:true,force:true,maxRetries:10,retryDelay:100});
    return;
  }
  if (Date.now() >= deadline) process.exit(1);
  setTimeout(cleanup,100);
}
cleanup();

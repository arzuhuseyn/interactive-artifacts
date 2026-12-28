'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { downloadArtifact } = require('@electron/get');
const { version } = require('./node_modules/electron/package.json');
const checksums = require('./node_modules/electron/checksums.json');
const arch = process.arch;
const name = 'electron-v'+version+'-mas-'+arch+'.zip';
const target = path.resolve(__dirname,'../.build',name);
async function fetch() {
  const zip = fs.existsSync(target) ? target :
    await downloadArtifact({version,artifactName:'electron',platform:'mas',arch,checksums});
  if (crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex') !== checksums[name])
    throw Error('Electron archive checksum mismatch');
  if (zip !== target) fs.copyFileSync(zip,target);
  console.log(target);
}
fetch().catch(e=>{ console.error(e); process.exitCode=1; });

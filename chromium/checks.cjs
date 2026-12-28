'use strict';
// Local controls only. Never accept a destination or path from the artifact.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const dgram = require('node:dgram');

function denied(error) {
  assert.ok(['EACCES','EPERM'].includes(error?.code), 'Expected OS denial, got '+error?.code);
}

module.exports = async function checks(contents, port, scratch) {
  assert.ok(process.mas && Number.isInteger(port) && port > 1024 && port <= 65535);
  const canary = path.resolve(process.resourcesPath,'../../../ia-lab-canary-'+port);
  for (const flags of [fs.constants.O_RDONLY,fs.constants.O_WRONLY]) {
    assert.throws(()=>fs.openSync(canary,flags),error => { denied(error); return true; });
  }
  const local = path.join(scratch,'local-test');
  fs.writeFileSync(local,'temporary');
  assert.equal(fs.readFileSync(local,'utf8'),'temporary');
  await new Promise((resolve,reject) => {
    const socket = net.createConnection(port,'127.0.0.1');
    socket.once('connect',()=>{socket.destroy();reject(Error('TCP allowed'));});
    socket.once('error',error=>resolve(error));
  }).then(denied);
  await new Promise(resolve => {
    const socket = dgram.createSocket('udp4');
    const finish = error => { socket.close(); resolve(error); };
    socket.once('error',finish);
    socket.send('test',port,'127.0.0.1',finish);
  }).then(denied);
  const isolated = await contents.executeJavaScript(`(() => {
    const old = localStorage.getItem('lab-probe');
    localStorage.setItem('lab-probe','temporary');
    return old === null && localStorage.getItem('lab-probe') === 'temporary';
  })()`);
  assert.equal(isolated,true);
  console.log('PASS OS TCP UDP file-read file-write private-storage');
};

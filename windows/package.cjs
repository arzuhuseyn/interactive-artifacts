// Stage the locked Electron runtime and native Windows reader without relying on PATH at playback.
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const out=path.join(root,'.build','windows','IA Player');
const resources=path.join(out,'resources');
const app=path.join(resources,'app');
const bin=path.resolve(process.env.IA_BIN||path.join(root,'target/release'));
fs.mkdirSync(out,{recursive:true});
fs.cpSync(process.env.IA_WINDOWS_RUNTIME||path.join(root,'chromium/node_modules/electron/dist'),out,{recursive:true});
if(!fs.existsSync(path.join(out,'electron.exe'))) throw Error('Install the locked Windows runtime first');
fs.renameSync(path.join(out,'electron.exe'),path.join(out,'IA Player.exe'));
fs.rmSync(path.join(resources,'default_app.asar'),{force:true});
fs.mkdirSync(app,{recursive:true});
fs.mkdirSync(path.join(resources,'helpers'),{recursive:true});
for(const name of ['iactl.exe','ia-reader.exe'])
  fs.copyFileSync(path.join(bin,name),path.join(resources,'helpers',name));
for(const file of ['main.cjs','network.cjs','storage.cjs','package.cjs','limits.cjs','range.cjs','reviewed.json'])
  fs.copyFileSync(path.join(root,'chromium',file),path.join(app,file));
fs.copyFileSync(path.join(__dirname,'cleanup.cjs'),path.join(app,'cleanup.cjs'));
fs.copyFileSync(path.join(__dirname,'player.cjs'),path.join(app,'windows.cjs'));
fs.copyFileSync(path.join(root,'site/mark.png'),path.join(app,'mark.png'));
fs.copyFileSync(path.join(__dirname,'register.ps1'),path.join(out,'register.ps1'));
fs.writeFileSync(path.join(app,'package.json'),JSON.stringify({
  name:'ia-windows',productName:'IA Player',version:'0.4.0',main:'main.cjs'
}));
// Wrap the existing 256px PNG as an ICO for Setup and shell shortcuts.
const logo=fs.readFileSync(path.join(app,'mark.png'));
if(logo.readUInt32BE(16)!==256 || logo.readUInt32BE(20)!==256)throw Error('Expected 256px logo');
const ico=Buffer.alloc(22);
ico.writeUInt16LE(1,2);
ico.writeUInt16LE(1,4);
ico.writeUInt16LE(1,10);
ico.writeUInt16LE(32,12);
ico.writeUInt32LE(logo.length,14);
ico.writeUInt32LE(22,18);
fs.writeFileSync(path.join(out,'IA.ico'),Buffer.concat([ico,logo]));
for(const name of ['LICENSE','THIRD_PARTY_NOTICES.md'])
  fs.copyFileSync(path.join(root,name),path.join(resources,name));

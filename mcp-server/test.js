import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, rmSync, symlinkSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const dir = mkdtempSync(join(tmpdir(), "ia mcp-"));
const client = new Client({name:"ia-test", version:"1"});
try {
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("./server.js",import.meta.url))],
    env: { IA_WORKSPACE: dir },
  }));
  assert.equal((await client.listTools()).tools.length, 4);
  const example = JSON.parse((await client.callTool({name:"artifact_example",arguments:{}})).content[0].text);
  const create = args => client.callTool({name:"create_artifact", arguments:{...example, ...args}});
  const result = await create({});
  assert.ok(!result.isError, result.content[0].text);
  const {path} = JSON.parse(result.content[0].text);
  const original = readFileSync(path);
  const model = JSON.parse(execFileSync("../target/debug/ia-reader", [], {input:original}));
  assert.equal(model.title, example.title);
  assert.equal(model.profile, "offline-web");
  assert.equal(model.scene.output,"40");
  symlinkSync(path, join(dir,"alias.ia"));
  for (const bad of [{}, {name:"../escape"}, {name:"alias"}, {name:"invalid",controls:[example.controls[1]]}]) {
    assert.equal((await create(bad)).isError,true);
  }
  assert.deepEqual(readFileSync(path),original);
  assert.deepEqual(readdirSync(dir).sort(),["alias.ia","print-run.ia"]);
  const web=args=>client.callTool({name:"create_web_artifact",arguments:{
    name:"site",title:"A < B",description:"Offline",files:[],...args}});
  for(const args of [{},{files:[{path:"../file",content:"x"}]},{template:"react",name:"alias"}])
    assert.equal((await web(args)).isError,true);
  const files=[{path:"index.html",content:'<a href="docs/page.html">Next</a>'},
    {path:"docs/page.html",content:"<p>Done</p>"}];
  const before = readdirSync(dir);
  const proposed = await client.callTool({name:"validate_web_artifact",arguments:{
    name:"site",title:"A < B",description:"Offline",files}});
  assert.equal(JSON.parse(proposed.content[0].text).pages.length,2);
  assert.deepEqual(readdirSync(dir),before);
  for(const args of [{files},{name:"studio",template:"vue"}]){
    const result=JSON.parse((await web(args)).content[0].text);
    assert.ok(readFileSync(result.preview,"utf8").includes("A &lt; B"));
    execFileSync("../target/debug/iactl",["validate",result.path]);
    assert.equal((await web(args)).isError,true);
  }
  const connected=JSON.parse((await web({name:"connected",title:"Website",profile:"web",origins:["https://api.example.org"],files:[
    {path:"index.html",content:'<script type="module" src="_assets/App-A.mjs"></script>'},
    {path:"_assets/App-A.mjs",content:'document.body.textContent="ready"'}
  ]})).content[0].text);
  const review=execFileSync("../target/debug/iactl",["inspect",connected.path],{encoding:"utf8"});
  assert.match(review,/https:\/\/api\.example\.org/);
  console.log("PASS MCP 0.4 web project and declared origin");
  const audio=readFileSync("../examples/tide/media/surf.wav").toString("base64");
  const sound=JSON.parse((await web({name:"sound",files:[
    {path:"index.html",content:'<audio controls src="surf.wav"></audio>'},
    {path:"surf.wav",encoding:"base64",content:audio}
  ]})).content[0].text);
  assert.match(execFileSync("../target/debug/iactl",["validate",sound.path],{encoding:"utf8"}),/Valid IA 0\.2/);
  console.log("PASS MCP packaged WAV above the legacy limit");
  console.log("PASS MCP discovery, creation, native reader, invalid input and no overwrite");
} finally {
  await client.close();
  rmSync(dir,{recursive:true,force:true});
}

import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

console.log(JSON.stringify({mcpServers: {"ia-author": {
  command: process.execPath,
  args: [fileURLToPath(new URL("./server.js",import.meta.url))],
  env: { IA_WORKSPACE: join(homedir(),"IA Artifacts") }
}}},null,2));

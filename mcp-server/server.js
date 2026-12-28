import {author} from "../sdk/index.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { execFileSync } from "node:child_process";
import { copyFileSync, readFileSync, linkSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.env.IA_WORKSPACE;
if (!root || !isAbsolute(root)) throw Error("Set IA_WORKSPACE to an absolute output directory");
mkdirSync(root, { recursive: true, mode: 0o700 });
const workspace = realpathSync(root);
const cli = fileURLToPath(new URL("../target/debug/iactl", import.meta.url));
const run = (...args) => execFileSync(cli, args, {
  encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 10000,
});
const text = value => ({ content: [{ type: "text", text: value }] });
const control = z.object({
  label: z.string().min(1).max(32),
  kind: z.enum(["slider", "stepper"]),
  min: z.number().int().min(0).max(999),
  max: z.number().int().min(1).max(1000),
  initial: z.number().int().min(0).max(1000),
  op: z.enum(["start", "add", "subtract", "multiply"]),
}).strict();

const server = new McpServer({ name: "ia-author", version: "0.1.0" });
server.registerTool("artifact_example", {
  description: "Get a working IA Player calculator request to adapt for create_artifact.",
  inputSchema: {}, annotations: { readOnlyHint: true, openWorldHint: false },
}, async () => text(JSON.stringify({
  name: "print-run", title: "Print run", description: "Plan the number of prints in an edition.",
  display: "number", output: "Total prints",
  controls: [
    { label: "Editions", kind: "slider", min: 1, max: 12, initial: 4, op: "start" },
    { label: "Prints each", kind: "stepper", min: 1, max: 50, initial: 10, op: "multiply" },
  ],
})));

server.registerTool("create_artifact", {
  description: "Create a validated offline .ia calculator in the configured folder. Use start first, then apply operations left to right. Never overwrites. Uses fixed reviewed HTML, CSS and JavaScript.",
  annotations: { destructiveHint: false, openWorldHint: false },
  inputSchema: {
    name: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/).describe("New filename without extension"),
    title: z.string().min(1).max(100),
    description: z.string().min(1).max(500),
    display: z.enum(["number", "grid"]).describe("For grid use two sliders for columns and rows, then optional spares"),
    output: z.string().min(1).max(48),
    controls: z.array(control).min(1).max(4),
  },
}, async ({name, title, description, display, output, controls}) => {
  const temp = mkdtempSync(join(workspace, ".ia-"));
  try {
    const dir = join(temp, name);
    mkdirSync(dir);
    writeFileSync(join(dir, ".ia.json"), JSON.stringify({
      profile: "offline-web", title, description, version: "1.0.0",
      entry: "index.html", files: ["index.html","style.css","main.js","values.json"],
    }));
    for (const file of ["index.html","style.css","main.js"]) {
      copyFileSync(new URL("./template/"+file, import.meta.url), join(dir,file));
    }
    writeFileSync(join(dir, "values.json"), JSON.stringify({ title, description, display, output, controls }));
    run("pack", dir);
    const archive = dir + ".ia";
    run("validate", archive);
    try {
      const model=JSON.parse(execFileSync(fileURLToPath(new URL("../target/debug/ia-reader",import.meta.url)), [],
        {input:readFileSync(archive),timeout:5000,stdio:["pipe","pipe","pipe"]}));
      if(model.scene?.display!=="calculator") throw Error("Invalid calculator");
    } catch {
      return {...text("Player rejected the calculator. Check bounds, operations, labels and the installed template version."), isError:true};
    }
    const path = join(workspace, name + ".ia");
    linkSync(archive, path);
    return text(JSON.stringify({ path, profile: "offline-web", validated: true }));
  } catch (error) {
    const message = error.code === "EEXIST" ? "Choose an unused name." :
      error.code === "ENOENT" ? "Build iactl with make cli." :
      error.stderr?.trim() || "Could not write artifact. Check the output directory.";
    return { ...text(message), isError: true };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});
const assetPath=z.string().max(160).regex(/^(?:[A-Za-z0-9_@-][A-Za-z0-9_@. +\-]*\/)*[A-Za-z0-9_@-][A-Za-z0-9_@. +\-]*$/);
const webSchema={
    name:z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
    title:z.string().min(1).max(100),
    description:z.string().min(1).max(500),
    template:z.enum(["empty","vanilla","react","vue"]).default("empty"),
    profile:z.enum(["offline-web","web"]).default("offline-web"),
    origins:z.array(z.string().max(267)).max(64).optional(),
    entry:assetPath.default("index.html"),
    files:z.array(z.object({path:assetPath,content:z.string().max(11184812),
      encoding:z.enum(["utf8","base64"]).default("utf8")}).strict()).max(64)
};
for(const save of [false,true]) {
  server.registerTool(save?"create_web_artifact":"validate_web_artifact",{
    description:save?"Package a validated HTML project. Use profile web for IA 0.4 with inline scripts, modules or requested origins. Network access needs separate user consent. Optional ia-preview.png is a static 640×400 RGB/RGBA PNG up to 1 MiB. Never executes supplied code.":
      "Check a proposed IA web project, including pages, encodings, paths and custom cover. Returns diagnostics or a package ID without publishing files or executing code.",
    annotations:{destructiveHint:false,openWorldHint:false,readOnlyHint:!save},
    inputSchema:webSchema
  },async project=>{
    try {return text(JSON.stringify(author(project,save?workspace:undefined)));}
    catch(error) {
      const problem=error.code==="EEXIST"?"Choose an unused name.":
        error.stderr?.trim()?.slice(0,400)||(!error.code&&!error.status?error.message:"Check files, encodings and package limits.");
      return {...text(problem),isError:true};
    }
  });
}
await server.connect(new StdioServerTransport());

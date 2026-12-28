# IA Author · local MCP server

For a one-off file, [use an agent without local setup](../docs/agents.md). The optional server below adds repeatable local authoring tools.

From the repository root, install Rust, Cargo, Make and Node 22.12+ with npm. Then run

```sh
make mcp-setup
make test-mcp
node mcp-server/config.js
```

Merge the generated JSON entry into your client's mcpServers settings. For clients using another format, copy the command, args and environment fields into a stdio server definition. Restart the client. The command uses absolute paths and works from other directories. Reprint it if Node or the checkout moves. No network service is started.

The default generated setting creates a folder named IA Artifacts under your home directory. Change IA_WORKSPACE to another absolute private directory if desired. The filesystem must support hard links. Anyone with access to this server can create new files in that folder. Avoid shared or writable-by-others directories.

## First request

> Use artifact_example. Call create_artifact with the example renamed studio-print, six editions and twelve prints each. Return the file path.

Open the folder in IA Player. Choose studio-print.ia and choose Play. The total starts at 72. If a folder is already open, use Reload.

## Tool contract

- `artifact_example` takes no arguments and returns a ready-to-edit [calculator](../examples/print-run.ia) request as JSON text.
- `create_artifact` takes name, title, description, display, output and controls. Use a lowercase letter followed by up to 47 lowercase letters, digits or hyphens for name. Omit the extension. Use number or grid for display. Provide one to four controls with a label, kind (slider or stepper), integer min, max and initial in the range 0–1000, and op (start first, then add, subtract or multiply). Each minimum must be smaller than its maximum. Grid dimensions require two controls within 1–24, starting with start then multiply.
- `create_web_artifact` takes name, title, description and files. Each file has path, content and optional encoding (utf8 or base64). Choose template empty, vanilla, react or vue. The default entry is index.html. Returns path, preview, packageID and validated. Untrusted JavaScript is packaged without execution.
- Calculator success returns JSON text with an absolute path, profile and validated flag. A collision, invalid model or unsupported filesystem returns an error. Choose a new name to revise an artifact. To edit by hand use `iactl unpack FILE NEW_DIRECTORY`.

The server uses the official MCP SDK over stdin and stdout. It builds and validates with the local Rust CLI. The calculator uses a [fixed template](template) and values.json. The web tool accepts complete caller-supplied applications. Neither tool launches artifacts. Rebuild the Player and CLI together when updating the template.

Use `validate_web_artifact` with the same input as `create_web_artifact` to preview diagnostics, page paths and package identity without saving output. Both use the [author SDK](../sdk/index.js) and disable code execution. A listed `ia-preview.png` is checked and returned as the custom preview. See [publishing](../docs/publishing.md).

## Existing frontend builds

Set `profile` to `web` for IA 0.4 in a web authoring request. Provide the public HTML, CSS, JS and assets. The optional `origins` array lists canonical HTTPS or WSS origins for review. The tools do not grant access or contact those sites. Omit the profile for the legacy offline-web defaults.

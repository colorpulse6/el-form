# el-form-mcp

Connect a coding agent to El Form's bundled reference, React form generator and local schema checks over the Model Context Protocol.

## Run the server

Use `npx -y el-form-mcp` for the published version. To try this checkout, build the local package and use the absolute path to its executable:

```sh
pnpm install --frozen-lockfile
pnpm --filter el-form-mcp build
node packages/el-form-mcp/dist/index.js
```

A client with an `mcpServers` configuration can start it directly:

```json
{
  "mcpServers": {
    "el-form": {
      "command": "node",
      "args": ["/absolute/path/to/el-form/packages/el-form-mcp/dist/index.js"]
    }
  }
}
```

## Attach a reference

In a client with an MCP resource picker, choose **Schema transforms** to add the installed input/output guide to a conversation. SDK clients can use `listResources()` and `readResource({ uri: "el-form://reference/schema-transforms" })`. Each bundled topic has an address and returns the same Markdown as `el_form_get_topic`.

## Build and verify a form

List tools to discover the installed capabilities. Start with the prompt `el_form_build_and_verify`, passing `{"task":"Build and test a team invitation form"}`. The server also exposes these tools:

| Name | Purpose |
| --- | --- |
| `el_form_overview` | Find the packages and entry points. |
| `el_form_list_topics` | Discover bundled guides. |
| `el_form_get_topic` | Read one guide, such as `agent-workflow` or `schema-transforms`. |
| `el_form_search` | Search the local reference. |
| `el_form_scaffold_form` | Generate TSX and the input JSON Schema. |
| `el_form_validate_schema` | Check a JSON Schema and optionally one sample. |
| `el_form_explain_validation_error` | Convert a field error map or structured issues into repair suggestions. |

Call `el_form_scaffold_form` with:

```json
{
  "api": "autoform",
  "theme": "dark",
  "fields": [
    { "name": "email", "type": "email", "label": "Work email" },
    { "name": "role", "type": "select", "options": ["owner", "member"] }
  ]
}
```

Request `includeTest: true` for a runnable Vitest and Testing Library test. Save the returned `code` and `verification.testSource` side by side as `GeneratedForm.tsx` and `GeneratedForm.test.tsx`. Run the test in your React project with jsdom.

Render `<GeneratedForm onSubmit={invite} />`. Pass its sibling `schema` object to `el_form_validate_schema` with `sample: {"email":"sam@example.org","role":"viewer"}`. Read the role issue, then change the sample role to `"member"` and run the check again. Typecheck and submit the rendered form in the consumer to verify application behavior.

Choose `"api": "useform"` for custom markup. AutoForm accepts the named presets `default`, `minimal`, `dark`, `card`, `inline` and `dense`. Checks use in-memory JSON Schema and sample data. The server returns code as text and lets the client decide what to write and execute.

[Walkthrough](../../docs/docs/guides/ai-agents.md) · [Tool arguments and result shapes](../../docs/docs/tools/mcp-server.md) · [El Form documentation](https://elform.dev)

## Embed the generator

Import the browser-safe `el-form-mcp/scaffold` entry to use the same field descriptions and TSX as the server. It runs without starting an MCP process.

```ts
import { fieldsToJsonSchema, scaffoldForm, validateFields } from "el-form-mcp/scaffold";

const result = validateFields([{ name: "email", type: "email" }]);
if (result.ok) {
  const tsx = scaffoldForm(result.fields, "autoform", "dark");
  const schema = fieldsToJsonSchema(result.fields);
}
```

Call `checkSchema` to validate the same input in Node or in a browser. If a sample fails, each issue identifies its field and suggests a repair.

```ts
import { checkSchema } from "el-form-mcp/validate";

const result = checkSchema({ type: "number", exclusiveMinimum: 0 }, 0);
if (!result.valid) console.log(result.issues);
```

The [form generator playground](https://elform.dev/playground?example=agent-scaffold) uses this entry.

## Development

```sh
pnpm --filter el-form-mcp type-check
pnpm --filter el-form-mcp lint
pnpm --filter el-form-mcp test
```

## Publish to the MCP Registry

The official [MCP Registry](https://registry.modelcontextprotocol.io/) lists this server as `io.github.colorpulse6/el-form-mcp`. Metadata lives in `server.json` next to this package. Ownership of the npm package is proven with the `mcpName` field in `package.json`; that field must be present on the published npm version before the registry will accept it.

1. Ensure `package.json` includes `"mcpName": "io.github.colorpulse6/el-form-mcp"` and that `server.json` `name`, `version`, and `packages[0].version` match the package version you are releasing.
2. Release that version to npm (for example via the usual changesets flow). Confirm `mcpName` appears on the published package, e.g. `npm view el-form-mcp@<version> mcpName`.
3. Install the publisher CLI ([releases](https://github.com/modelcontextprotocol/registry/releases) or `brew install mcp-publisher`), then from this directory:

```sh
mcp-publisher validate
mcp-publisher login github
mcp-publisher publish
```

Later releases: bump the version in `package.json` and the matching fields in `server.json` together, publish the npm package first (still including `mcpName`), then run `mcp-publisher publish` again for the new version.

## License

MIT

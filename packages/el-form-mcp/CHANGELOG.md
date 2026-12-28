# el-form-mcp

## 0.3.0

### Minor Changes

- bb10cf1: Add bundled reference topics for form state, performance and subscriptions, validation modes, file uploads, multi-step forms, and migration from React Hook Form or Formik. Each has a complete example component that the test suite compiles and runs. Search now ranks with BM25 and leaves example code out of the index.

## 0.2.1

### Patch Changes

- bcb82a6: Stop a schema check that runs for more than five seconds, so a pattern with catastrophic backtracking can no longer block the server. The tool reports `check_timeout` and the server keeps answering other requests. Correct the bundled React Query and schema transform topics, lead the setup guide with `npx -y el-form-mcp`, and allow `ajv` releases that contain the fix for GHSA-2g4f-4pwh-qvx6.

## 0.2.0

### Minor Changes

- 3e671a6: Generate a typed form with an application-provided submit callback and matching input JSON Schema. Check example data and get structured field errors through the MCP server. The scaffold now supports AutoForm themes and emits labelled custom controls. If you saved a previous scaffold, it continues to run as written. New scaffolds take an `onSubmit` prop.

  Allow the native `tel` input type in AutoForm field configurations. Keep the numeric value zero visible in registered number controls. Add the optional native `noValidate` prop to AutoForm so a schema can supply field feedback on invalid email submissions. Ordinary validation failures appear in the form. Supply `onError` for application diagnostics.

- 65ec9b6: Add card, inline and dense AutoForm themes, a reusable AutoFormDesign type, and field-level styling and rendering for array items. The MCP generator supports each named theme.
- c534ef9: Expose the installed reference topics as Markdown resources so MCP clients can attach a specific guide to a conversation.
- 9243d7e: Expose the browser-safe `el-form-mcp/scaffold` entry and its TypeScript declarations. Applications can validate field descriptions, list themes, generate form source and produce the same input schema as the MCP server.
- 1c25bbc: Export `checkSchema` from `el-form-mcp/validate` for browser and Node ESM consumers. The form playground uses this same checker to validate editable JSON samples and show field-level repairs.
- 642df71: Request `includeTest: true` from the form scaffold to receive a runnable React submission test and sample values alongside the generated component.

### Patch Changes

- 4591619: Improve bundled reference guidance and natural-language discovery for first forms, layout choices, async checks, reusable AutoForm design, and query editing.
- 72b9b13: Keep parsed validation errors and touched state with the correct row during array edits. Resolve nested field paths consistently for validation, focus and error display. Add a bundled field-array guide and a runnable order editor.
- 9537cf9: Add an optional TanStack Query v5 integration for editing cached records with parsed El Form submissions. Forms can accept canonical values after a save and keep edits made while waiting. The MCP includes a reference topic for the integration.
- 2c634cb: Find bundled reference topics from plain-language questions and pasted API calls. Search ranks individual terms by relevance and returns excerpts from the matching reference.

## 0.1.1

### Patch Changes

- a81288f: docs: add a Buy Me a Coffee support badge to each package README (shown on the npm page).

## 0.1.0

### Minor Changes

- ed54757: feat: initial release of el-form-mcp, a Model Context Protocol server for El Form

  A stdio MCP server (`npx el-form-mcp`) that gives AI agents accurate, on-demand knowledge of El Form plus code generation.

  ### Tools

  - **el_form_overview** – what El Form is, the two APIs, packages, and install commands
  - **el_form_list_topics** / **el_form_get_topic** – fetch documentation by topic (installation, autoform, useform, validation, error-handling, reusability, field-types, faq)
  - **el_form_search** – keyword search across the docs
  - **el_form_scaffold_form** – generate AutoForm or useForm code plus a matching Zod schema from a list of fields

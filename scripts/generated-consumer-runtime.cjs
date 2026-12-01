// Run using the temporary consumer's dependencies, including its Zod version.
const assert = require("node:assert/strict");
const { readFileSync, writeFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join } = require("node:path");

const consumer = process.argv[2];
const fromConsumer = createRequire(join(consumer, "package.json"));
const ts = fromConsumer("typescript");
const React = fromConsumer("react");
const { renderToStaticMarkup } = fromConsumer("react-dom/server");

// A Node renderer has no stylesheet loader. Resolve the actual export and skip
// applying the CSS. The consumer typecheck separately checks its declaration.
require.extensions[".css"] = () => {};

for (const api of ["autoform", "useform"]) {
  const source = readFileSync(join(consumer, "generated", api, "GeneratedForm.tsx"), "utf8");
  const compiled = ts.transpileModule(source, {
    // Preserve ES iteration semantics for generated Unicode code-point checks.
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const entry = join(consumer, api + ".cjs");
  writeFileSync(entry, compiled.outputText);
  const { schema, GeneratedForm } = fromConsumer(entry);
  const sample = {
    email: "sam@example.org", password: "a-long-test-value",
    seats: 2, accept: false, role: "member", day: "2024-02-29",
  };
  assert.deepEqual(schema.parse(sample), sample);
  assert.equal(schema.safeParse({ ...sample, role: "visitor" }).success, false);
  assert.equal(schema.safeParse({ ...sample, day: "2023-02-29" }).success, false);
  const markup = renderToStaticMarkup(React.createElement(GeneratedForm, { onSubmit() {} }));
  assert.match(markup, /name="seats"/);
  assert.match(markup, /type="tel"/);
  assert.match(markup, /<option[^>]*value="owner"/);
}
console.log("Both generated components compiled, rendered and parsed the expected examples.");

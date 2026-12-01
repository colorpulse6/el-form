import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { setTimeout as pause } from "node:timers/promises";
import { checkSubscriptions } from "./subscriptions.mjs";

const require = createRequire(import.meta.url);
const [format, environment, version] = process.argv.slice(2);
let dom;

async function waitFor(predicate, description) {
  const deadline = Date.now() + 4000;
  while (!predicate() && Date.now() < deadline) await pause(10);
  assert.ok(predicate(), description);
}

function assertAssociatedFields(root, expectedPrefix) {
  for (const name of ["title", "role", "notes"]) {
    const label = root.querySelector(`label[for="${expectedPrefix}-${name}"]`);
    const control = root.querySelector(`#${expectedPrefix}-${name}`);
    assert.ok(label, `${expectedPrefix} needs a ${name} label`);
    assert.equal(label.htmlFor, control?.id, `${expectedPrefix} ${name} label association`);
  }
}

async function checkStandaloneFieldIds(React, hooks, fields, require) {
  const h = React.createElement;
  const { TextField, TextareaField, SelectField } = fields;
  const options = [{ value: "member", label: "Member" }];
  function Editor({ formId, marker }) {
    const form = hooks.useForm({
      defaultValues: { title: "", role: "member", notes: "" },
    });
    return h(hooks.FormProvider, { form, formId },
      h("form", { "data-editor": marker },
        h(TextField, { name: "title", label: "Title" }),
        h(SelectField, { name: "role", label: "Role", options }),
        h(TextareaField, { name: "notes", label: "Notes" }),
      )
    );
  }
  const named = h(React.Fragment, null,
    h(Editor, { formId: "first", marker: "first" }),
    h(Editor, { formId: "second", marker: "second" }),
  );

  // React 16 has no ESM server subpath, but all El Form imports continue to
  // use the requested module format above.
  const { renderToString } = require("react-dom/server");
  const ssr = new JSDOM(renderToString(named));
  try {
    assertAssociatedFields(ssr.window.document.querySelector('[data-editor="first"]'), "first");
    assertAssociatedFields(ssr.window.document.querySelector('[data-editor="second"]'), "second");
  } finally {
    ssr.window.close();
  }

  if (typeof document === "undefined") return;

  const ReactDOM = require("react-dom");
  const container = document.getElementById("root");
  const modern = Number(React.version.split(".")[0]) >= 18;
  const root = modern ? require("react-dom/client").createRoot(container) : undefined;
  const render = element => root
    ? ReactDOM.flushSync(() => root.render(element))
    : ReactDOM.render(element, container);
  try {
    render(h(React.Fragment, null,
      named,
      h(Editor, { marker: "default-one" }),
      h(Editor, { marker: "default-two" }),
    ));
    await waitFor(() => {
      const first = document.querySelector('[data-editor="first"]');
      const second = document.querySelector('[data-editor="second"]');
      if (!first || !second) return false;
      try {
        assertAssociatedFields(first, "first");
        assertAssociatedFields(second, "second");
      } catch {
        return false;
      }
      const defaultIds = [...document.querySelectorAll(
        '[data-editor="default-one"] input, [data-editor="default-one"] select, [data-editor="default-one"] textarea, ' +
        '[data-editor="default-two"] input, [data-editor="default-two"] select, [data-editor="default-two"] textarea'
      )].map(control => control.id);
      return defaultIds.length === 6 && defaultIds.every(Boolean) && new Set(defaultIds).size === defaultIds.length;
    }, "mounted standalone fields need unique default IDs and associated named-provider labels");
  } finally {
    if (root) root.unmount();
    else ReactDOM.unmountComponentAtNode(container);
  }
}

try {
  if (environment === "dom") {
    dom = new JSDOM('<main id="root"></main>', { url: "http://localhost", pretendToBeVisual: true });
    for (const key of ["window", "document", "navigator"]) {
      Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
    }
    globalThis.requestAnimationFrame = dom.window.requestAnimationFrame.bind(dom.window);
    globalThis.cancelAnimationFrame = dom.window.cancelAnimationFrame.bind(dom.window);
    // A Node MessagePort stays alive after unmount in the React 16 scheduler.
    // Use the same scheduling environment as the jsdom window.
    globalThis.MessageChannel = dom.window.MessageChannel;
  }

  // The legacy subscription shim chooses its client/server implementation on
  // first import. Load both the CJS and ESM consumer after jsdom is ready.
  const load = format === "esm" ? name => import(name) : name => require(name);
  const reactModule = await load("react");
  const React = reactModule.default ?? reactModule;
  const hooks = await load("el-form-react-hooks");
  const fields = await load("el-form-react-components");
  const { AutoForm } = fields;
  const umbrella = await load("el-form-react");
  const { z } = await load("zod");
  assert.equal(require("react/package.json").version, version);
  assert.equal(require("react-dom/package.json").version, version);
  assert.equal(React.version.split("-")[0], version);
  assert.equal(typeof umbrella.useForm, "function");
  assert.equal(typeof umbrella.AutoForm, "function");

  if (environment === "ssr") {
    // React 16 has no ESM subpath for this directory. All El Form imports
    // above still use the consumer's requested module format.
    const { renderToString } = require("react-dom/server");
    const h = React.createElement;
    function Title() { return h("output", null, hooks.useWatch("title")); }
    function Example() {
      const form = hooks.useForm({ defaultValues: { title: "Subscription subject" } });
      return h(hooks.FormProvider, { form }, h(Title));
    }
    assert.match(renderToString(h(Example)), /Subscription subject/);
    const html = renderToString(h(AutoForm, {
      id: "example", schema: z.object({ title: z.string() }),
      initialValues: { title: "Visible title" }, onSubmit() {},
    }));
    assert.match(html, /name="title"/);
    assert.match(html, /value="Visible title"/);
    assert.match(html, /for="example-title-input"/i);
  } else {
    await checkSubscriptions(React, hooks, require);
  }
  await checkStandaloneFieldIds(React, hooks, fields, require);
  console.log("PASS React " + version + " " + format.toUpperCase() + " " + environment);
} finally {
  dom?.window.close();
}

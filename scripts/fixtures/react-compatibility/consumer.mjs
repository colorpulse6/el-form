import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";
import { checkSubscriptions } from "./subscriptions.mjs";

const require = createRequire(import.meta.url);
const [format, environment, version] = process.argv.slice(2);
let dom;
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
  const { AutoForm } = await load("el-form-react-components");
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
  console.log("PASS React " + version + " " + format.toUpperCase() + " " + environment);
} finally {
  dom?.window.close();
}

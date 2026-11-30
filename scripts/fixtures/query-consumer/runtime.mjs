import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { JSDOM } from "jsdom";

// Exercise the installed CommonJS graph and its matching provider.
const require = createRequire(import.meta.url);
const cjs = require("@tanstack/react-query");
const react = require("react");
const schema = require("zod").z.object({ seats: require("zod").z.string().transform(Number) });
const key = ["row", "packed"];
const record = { id: "packed", seats: 3 };
const options = { queryKey: key, queryFn: async () => record, staleTime: Infinity };
const toValues = row => ({ seats: String(row.seats) });
const cjsClient = new cjs.QueryClient();
cjsClient.setQueryData(key, record);
const markup = require("react-dom/server").renderToStaticMarkup(
  react.createElement(cjs.QueryClientProvider, { client: cjsClient },
    react.createElement(require("el-form-react-query").QueryForm, {
      query: options, toValues, schema, save: async () => record,
      children: ({ form }) => react.createElement("input", form.register("seats")),
    }))
);
assert.match(markup, /value="3"/);
cjsClient.clear();

// Use the installed ESM graph in a DOM and submit through an actual form.
const dom = new JSDOM('<main id="root"></main>', { url: "http://localhost/" });
Object.defineProperty(globalThis, "navigator", { value: dom.window.navigator, configurable: true });
Object.assign(globalThis, {
  window: dom.window, document: dom.window.document,
  HTMLElement: dom.window.HTMLElement, HTMLInputElement: dom.window.HTMLInputElement,
  IS_REACT_ACT_ENVIRONMENT: true,
});
const { act, createElement: h } = await import("react");
const { createRoot } = await import("react-dom/client");
const { QueryClient, QueryClientProvider } = await import("@tanstack/react-query");
const { QueryForm } = await import("el-form-react-query");
const client = new QueryClient({
  defaultOptions: { queries: { gcTime: Infinity }, mutations: { gcTime: Infinity } },
});
client.setQueryData(key, record);
const saved = [];
const root = createRoot(document.getElementById("root"));
try {
  await act(async () => root.render(h(QueryClientProvider, { client },
    h(QueryForm, {
      query: options, schema, toValues,
      save: async output => {
        saved.push(output);
        return { ...record, seats: output.seats + 1 };
      },
      children: ({ form, handleSubmit }) => h("form", { onSubmit: handleSubmit },
        h("input", form.register("seats")), h("button", { type: "submit" }, "Save")),
    }))));
  assert.equal(document.querySelector("input").value, "3");
  await act(async () => {
    document.querySelector("button").click();
    await new Promise(resolve => setTimeout(resolve, 30));
  });
  assert.deepEqual(saved, [{ seats: 3 }]);
  assert.deepEqual(client.getQueryData(key), { ...record, seats: 4 });
  assert.equal(document.querySelector("input").value, "4");
  console.log("CommonJS server render and ESM parsed save passed");
} finally {
  await act(async () => root.unmount());
  client.clear();
  dom.window.close();
}

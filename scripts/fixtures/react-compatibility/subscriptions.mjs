import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";

async function waitFor(predicate, description) {
  const deadline = Date.now() + 4000;
  while (!predicate() && Date.now() < deadline) await pause(10);
  assert.ok(predicate(), description);
}

export async function checkSubscriptions(React, hooks, require) {
  const h = React.createElement;
  const ReactDOM = require("react-dom");
  const container = document.getElementById("root");
  const modern = Number(React.version.split(".")[0]) >= 18;
  const root = modern ? require("react-dom/client").createRoot(container) : undefined;
  const render = element => root
    ? ReactDOM.flushSync(() => root.render(element))
    : ReactDOM.render(element, container);
  let form;
  let append;
  let titleRenders = 0;
  let arrayRenders = 0;
  const Title = React.memo(function Title() {
    titleRenders++;
    return h("output", { id: "title" }, hooks.useWatch("title"));
  });
  const Items = React.memo(function Items() {
    arrayRenders++;
    const rows = hooks.useFieldArray({ name: "items" });
    append = rows.append;
    return h("output", { id: "items" }, rows.fields.length);
  });
  function Example({ tick }) {
    form = hooks.useForm({ defaultValues: { title: "Hello", items: [] } });
    return h(hooks.FormProvider, { form }, h("span", { id: "tick" }, tick), h(Title), h(Items));
  }
  const value = id => document.getElementById(id)?.textContent;
  try {
    render(h(Example, { tick: 0 }));
    await waitFor(() => value("title") === "Hello" && value("items") === "0", "initial DOM");
    const initialTitle = titleRenders;
    const initialArray = arrayRenders;
    form.setValue("title", "Changed");
    await waitFor(() => value("title") === "Changed", "memoized useWatch subscriber");
    assert.ok(titleRenders > initialTitle);
    assert.equal(arrayRenders, initialArray, "unrelated title change must preserve the array subscriber");
    const afterTitle = titleRenders;
    append({ name: "One" });
    await waitFor(() => value("items") === "1", "memoized array subscriber");
    assert.ok(arrayRenders > initialArray);
    assert.equal(titleRenders, afterTitle, "appending a row must preserve the title subscriber");
    const afterAppend = arrayRenders;
    render(h(Example, { tick: 1 }));
    assert.equal(value("tick"), "1");
    assert.equal(titleRenders, afterTitle);
    assert.equal(arrayRenders, afterAppend);
  } finally {
    if (root) root.unmount();
    else ReactDOM.unmountComponentAtNode(container);
  }
}

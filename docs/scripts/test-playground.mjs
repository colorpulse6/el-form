import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
import { checkOrderLines } from "./check-order-lines.mjs";
import { startDocsPreview } from "./preview-built-docs.mjs";

const name = process.argv[2] ?? "chromium";
const engine = { chromium, firefox, webkit }[name];
if (!engine) throw new Error("Choose chromium, firefox or webkit.");
const preview = await startDocsPreview();
let browser;
async function checkPlayground(width, height) {
  const context = await browser.newContext({ viewport: { width, height } });
  try {
    if (name === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: preview.origin });
    } else {
      // A clipboard prompt depends on native OS permissions. Exercise the documented
      // manual-copy fallback in the other two engines without opening that prompt.
      await context.addInitScript(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
    }
    const page = await context.newPage();
    page.setDefaultTimeout(7000);
    const pageErrors = [];
    const remoteRequests = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith(preview.origin + "/") || /^(data|blob):/.test(url)) return route.continue();
      remoteRequests.push(new URL(url).hostname);
      return route.abort();
    });
    const direct = await page.goto(preview.origin + "/playground?src=guide#schema-transforms");
    assert.equal(direct.status(), 200);
    const examples = page.getByRole("navigation", { name: "Playground examples" });
    const heading = page.locator("#example-heading");
    await examples.getByRole("link", { name: "Schema transforms" }).waitFor();

    // Hydration must attach the handlers before the first interaction.
    const quantity = page.getByLabel("Quantity to transform");
    await quantity.fill("2");
    await page.getByRole("button", { name: "Submit parsed number" }).click();
    await page.getByRole("alert").filter({ hasText: "Enter 3 or more" }).waitFor();
    assert.equal(await quantity.getAttribute("aria-invalid"), "true");
    assert.equal(JSON.parse(await page.getByLabel("Editable input JSON").innerText()).quantity, "2");
    await quantity.fill(" 12 ");
    await page.getByRole("button", { name: "Submit parsed number" }).click();
    await page.getByLabel("Parsed output JSON").filter({ hasText: '"quantity": 12' }).waitFor();
    assert.equal(await quantity.inputValue(), " 12 ");
    await page.getByLabel("Minimum accepted number").fill("20");
    await page.getByRole("button", { name: "Submit parsed number" }).click();
    await page.getByRole("alert").filter({ hasText: "Enter 20 or more" }).waitFor();
    await page.getByRole("button", { name: "Reset", exact: true }).click();
    assert.equal(await quantity.inputValue(), "");

    const generatorLink = examples.getByRole("link", { name: "Form generator" });
    await generatorLink.focus();
    await page.keyboard.press("Enter");
    await heading.filter({ hasText: "Form generator" }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("src"), "guide");
    assert.equal(new URL(page.url()).searchParams.get("example"), "agent-scaffold");
    assert.equal(new URL(page.url()).hash, "");
    const editor = page.getByLabel("Field description", { exact: true });
    const code = page.getByLabel("Generated TypeScript component");
    await editor.fill("{");
    await page.getByRole("alert").waitFor();
    assert.equal(await code.count(), 0);
    await editor.fill(JSON.stringify([{ name: "role", type: "select", options: [] }]));
    await page.getByRole("alert").filter({ hasText: "fields.0.options" }).waitFor();
    await editor.fill(JSON.stringify([{ name: "session", type: "select", options: ["morning", "evening"] }]));
    await code.filter({ hasText: "GeneratedForm" }).waitFor();
    await page.getByText("Input JSON Schema", { exact: true }).click();
    const schema = JSON.parse(await page.getByLabel("Generated input JSON Schema").innerText());
    assert.deepEqual(schema.properties.session.enum, ["morning", "evening"]);
    await page.getByText("Check sample data", { exact: true }).click();
    const sample = page.getByLabel("Sample JSON", { exact: true });
    const checkSample = page.getByRole("button", { name: "Check sample", exact: true });
    await sample.fill(JSON.stringify({ session: "afternoon" }));
    await checkSample.click();
    await page.getByRole("alert").filter({ hasText: "session" }).filter({ hasText: "morning" }).waitFor();
    await sample.fill(JSON.stringify({ session: "evening" }));
    await checkSample.click();
    await page.getByText("Sample passes the input JSON Schema.", { exact: true }).waitFor();
    await page.getByText("Check sample data", { exact: true }).click();


    await page.getByRole("combobox", { name: /^API/ }).selectOption("useform");
    assert.equal(await page.getByRole("combobox", { name: /^Theme/ }).isDisabled(), true);
    await code.filter({ hasText: 'from "el-form-react-hooks"' }).waitFor();
    await page.getByRole("button", { name: "Copy TSX" }).click();
    if (name === "chromium") {
      await page.getByRole("button", { name: "Copied", exact: true }).waitFor();
      assert.ok(await code.evaluate(async source => (await navigator.clipboard.readText()) === source.textContent));
    } else {
      await page.getByRole("status").filter({ hasText: "Select the code and copy it manually" }).waitFor();
      const selectedCode = await code.evaluate(source => {
        const range = document.createRange();
        range.selectNodeContents(source);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        return selection.toString() === source.textContent;
      });
      assert.equal(selectedCode, true, "the complete generated code must remain selectable");
    }

    await page.getByText("Submission test", { exact: true }).click();
    const verification = page.getByLabel("Generated submission test");
    await verification.filter({ hasText: 'from "./GeneratedForm"' }).waitFor();
    assert.match(await verification.innerText(), /session/);
    await page.getByRole("button", { name: "Copy test" }).click();
    if (name === "chromium") {
      await page.getByRole("button", { name: "Test copied", exact: true }).waitFor();
      assert.ok(await verification.evaluate(async source => (await navigator.clipboard.readText()) === source.textContent));
    } else {
      await page.getByRole("status").filter({ hasText: "Select the test and copy it manually" }).waitFor();
    }

    await page.goBack();
    await heading.filter({ hasText: "Schema transforms" }).waitFor();
    await page.goForward();
    await heading.filter({ hasText: "Form generator" }).waitFor();
    await page.reload();
    await heading.filter({ hasText: "Form generator" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "page overflows its viewport");

    await examples.getByRole("link", { name: "Order lines" }).click();
    await checkOrderLines(page);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "order editor overflows the viewport");
    await page.goto(preview.origin + "/docs/guides/array-fields");
    await page.getByRole("button", { name: "Submit order" }).click();
    await page.getByRole("status").filter({ hasText: '"totalUnits": 2' }).waitFor();

    // The docs embed uses the same locally built components and real handlers.
    await page.goto(preview.origin + "/docs/guides/use-form");
    await page.getByText("Try the schema transform", { exact: true }).click();
    await page.getByLabel("Quantity to transform").fill("9");
    await page.getByRole("button", { name: "Submit parsed number" }).click();
    await page.getByLabel("Parsed output JSON").filter({ hasText: '"quantity": 9' }).waitFor();
    await page.goto(preview.origin + "/docs/guides/ai-agents");
    await page.getByText("Try the form generator", { exact: true }).click();
    await page.getByLabel("Generated TypeScript component").waitFor();
    assert.deepEqual(pageErrors, [], "browser runtime errors");
    assert.deepEqual([...new Set(remoteRequests.filter(host => /sandpack|codesandbox/.test(host)))], [], "local examples started an external sandbox");
    console.log(`PASS ${name} ${width}×${height} • parsed and invalid submits, generator errors, schema, clipboard, history, parsed order lines and all three inline guides`);
  } finally {
    await context.close();
  }
}

try {
  browser = await engine.launch();
  const staticPage = await browser.newPage({ javaScriptEnabled: false });
  try {
    for (const [route, summary, label] of [
      ["/docs/guides/use-form", "Try the schema transform", "Quantity to transform"],
      ["/docs/guides/ai-agents", "Try the form generator", "Field description"],
    ]) {
      await staticPage.goto(preview.origin + route);
      await staticPage.getByText(summary, { exact: true }).click();
      assert.ok(await staticPage.getByLabel(label, { exact: true }).isDisabled(), "static form should wait for hydration");
    }
  } finally {
    await staticPage.close();
  }
  await checkPlayground(1280, 900);
  await checkPlayground(390, 844);
} finally {
  try {
    await browser?.close();
  } finally {
    await preview.close();
  }
}

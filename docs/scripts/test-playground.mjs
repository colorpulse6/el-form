import assert from "node:assert/strict";
import { chromium } from "playwright";
import { startDocsPreview } from "./preview-built-docs.mjs";

const preview = await startDocsPreview();
let browser;
async function checkPlayground(width, height) {
  const context = await browser.newContext({ viewport: { width, height } });
  try {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: preview.origin });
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

    await page.getByRole("combobox", { name: /^API/ }).selectOption("useform");
    assert.equal(await page.getByRole("combobox", { name: /^Theme/ }).isDisabled(), true);
    await code.filter({ hasText: 'from "el-form-react-hooks"' }).waitFor();
    await page.getByRole("button", { name: "Copy TSX" }).click();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), await code.innerText());

    await page.goBack();
    await heading.filter({ hasText: "Schema transforms" }).waitFor();
    await page.goForward();
    await heading.filter({ hasText: "Form generator" }).waitFor();
    await page.reload();
    await heading.filter({ hasText: "Form generator" }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, "page overflows its viewport");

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
    console.log(`PASS ${width}×${height} • parsed and invalid submits, generator errors, schema, clipboard, history and both inline guides`);
  } finally {
    await context.close();
  }
}

try {
  browser = await chromium.launch();
  await checkPlayground(1280, 900);
  await checkPlayground(390, 844);
} finally {
  try {
    await browser?.close();
  } finally {
    await preview.close();
  }
}

import assert from "node:assert/strict";
import { readFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { chromium, firefox, webkit } from "playwright";
import { startDocsPreview } from "./preview-built-docs.mjs";

const root = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const requireFromHere = createRequire(import.meta.url);
const ts = requireFromHere("typescript");
const engines = { chromium, firefox, webkit };
const requested = process.argv[2] ?? "all";
if (!Object.hasOwn(engines, requested) && requested !== "all") {
  throw new Error("Choose chromium, firefox, webkit, or all.");
}

const starters = [
  ["useform", "docs/src/sandboxes/useFormQuickStart.ts", "useFormQuickStartFiles"],
  ["validation", "docs/src/sandboxes/validation.ts", "validationFiles"],
  ["fieldarray", "docs/src/sandboxes/fieldArray.ts", "fieldArrayFiles"],
  ["autoform", "docs/src/sandboxes/autoFormBasic.ts", "autoFormBasicFiles"],
  ["autoform-themed", "docs/src/sandboxes/autoFormThemed.ts", "autoFormThemedFiles"],
];

function loadModule(path, imports = {}) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  });
  const module = { exports: {} };
  new Function("require", "exports", "module", compiled.outputText)(
    (specifier) => imports[specifier] ?? requireFromHere(specifier), module.exports, module
  );
  return module.exports;
}

function sourceFiles() {
  const styles = loadModule(join(root, "docs/src/sandboxes/exampleStyles.ts"));
  return starters.map(([name, path, exportName]) => ({
    name,
    files: loadModule(join(root, path), { "./exampleStyles": styles })[exportName],
  }));
}

function textFile(file) {
  return typeof file === "string" ? file : file?.code;
}

function buildExamples(scratch) {
  const source = join(scratch, "source");
  const site = join(scratch, "site");
  mkdirSync(source, { recursive: true });
  mkdirSync(site, { recursive: true });
  symlinkSync(join(root, "node_modules"), join(source, "node_modules"), "dir");
  for (const { name, files } of sourceFiles()) {
    for (const [path, file] of Object.entries(files)) {
      const code = textFile(file);
      if (typeof code !== "string") throw new Error(`${name} has a non-text ${path} source.`);
      const target = join(source, name, path.replace(/^\//, ""));
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, code);
    }
  }
  for (const { name } of sourceFiles()) {
    const exampleRoot = join(source, name);
    writeFileSync(join(exampleRoot, "index.html"), '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>');
    writeFileSync(join(exampleRoot, "main.tsx"), `import { createRoot } from "react-dom/client";
import App from "./App";
createRoot(document.getElementById("root")).render(<App />);
`);
  }
  return { source, site };
}

async function waitForDialog(page, dialogs, action) {
  const dialogPromise = page.waitForEvent("dialog");
  const actionPromise = action();
  const dialog = await dialogPromise;
  dialogs.push(dialog.message());
  await dialog.dismiss();
  await actionPromise;
  return JSON.parse(dialog.message());
}

async function expectMobileLayout(page, name) {
  assert.equal(await page.evaluate(() => innerWidth), 390, `${name} should use the requested 390px viewport`);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, `${name} overflows the mobile viewport`);
}

async function expectErrorLink(page, control, message) {
  await control.locator("xpath=.").waitFor();
  await control.waitFor({ state: "visible" });
  await control.evaluate(async input => {
    await new Promise((resolve, reject) => {
      const deadline = window.setTimeout(() => reject(new Error("input did not become invalid")), 5_000);
      const observer = new MutationObserver(() => {
        if (input.getAttribute("aria-invalid") === "true" && input.getAttribute("aria-describedby")) {
          window.clearTimeout(deadline);
          observer.disconnect();
          resolve();
        }
      });
      observer.observe(input, { attributes: true, attributeFilter: ["aria-invalid", "aria-describedby"] });
      if (input.getAttribute("aria-invalid") === "true" && input.getAttribute("aria-describedby")) {
        window.clearTimeout(deadline);
        observer.disconnect();
        resolve();
      }
    });
  });
  const descriptionId = (await control.getAttribute("aria-describedby"))?.split(/\s+/)[0];
  assert.ok(descriptionId, "the invalid control should describe a visible error");
  const error = page.locator(`[id="${descriptionId}"]`);
  await error.waitFor();
  assert.match(await error.textContent() ?? "", new RegExp(message), "the linked error should explain the invalid value");
}

async function runUseForm(page, dialogs) {
  const email = page.getByLabel("Email");
  await email.fill("invalid");
  await expectErrorLink(page, email, "Please enter a valid email");
  await email.fill("ada@example.test");
  await page.getByLabel("Message").fill("Hello from a starter");
  const payload = await waitForDialog(page, dialogs, () => page.getByRole("button", { name: "Submit" }).click());
  assert.deepEqual(payload, { email: "ada@example.test", message: "Hello from a starter" });
}

async function runValidation(page, dialogs) {
  const email = page.getByLabel("Email");
  await email.fill("invalid");
  await expectErrorLink(page, email, "Please enter a valid email");
  await email.fill("ada@example.test");
  await page.getByLabel("Password").fill("long-enough");
  await page.getByLabel("Age").fill("18");
  const payload = await waitForDialog(page, dialogs, () => page.getByRole("button", { name: "Submit" }).click());
  assert.deepEqual(payload, { email: "ada@example.test", password: "long-enough", age: 18 });
}

async function runFieldArray(page, dialogs) {
  const firstName = page.getByLabel("Item 1 name");
  const firstQuantity = page.getByLabel("Item 1 quantity");
  await firstName.fill("Remove me");
  await firstQuantity.fill("4");
  await page.getByRole("button", { name: "Add item" }).click();
  await page.getByLabel("Item 2 name").fill("Survivor");
  await page.getByLabel("Item 2 quantity").fill("0");
  await page.getByRole("button", { name: "Remove" }).nth(0).click();
  assert.equal(await page.getByLabel("Item 1 name").inputValue(), "Survivor", "the remaining row label should target the surviving name input");
  assert.equal(await page.getByLabel("Item 1 quantity").inputValue(), "0", "the remaining row label should target the surviving numeric input");
  const payload = await waitForDialog(page, dialogs, () => page.getByRole("button", { name: "Submit" }).click());
  assert.deepEqual(payload, { items: [{ name: "Survivor", quantity: 0 }] });
}

async function runAutoForm(page, dialogs, themed) {
  const name = page.getByLabel(themed ? "Full Name" : "First Name");
  await page.getByRole("button", { name: "Submit" }).click();
  await expectErrorLink(page, name, "Required");
  await name.fill("Ada");
  await page.getByLabel("Email").fill("ada@example.test");
  if (themed) await page.getByLabel("Role").selectOption("designer");
  else await page.getByLabel("Age").fill("21");
  const payload = await waitForDialog(page, dialogs, () => page.getByRole("button", { name: "Submit" }).click());
  assert.deepEqual(payload, themed
    ? { fullName: "Ada", email: "ada@example.test", role: "designer" }
    : { firstName: "Ada", email: "ada@example.test", age: 21 });
}

async function exercise(page, dialogs, origin, name) {
  const response = await page.goto(`${origin}/${name}/`);
  assert.equal(response?.status(), 200, `${name} starter should load from the loopback preview`);
  await page.locator("form").waitFor();
  if (name === "useform") await runUseForm(page, dialogs);
  else if (name === "validation") await runValidation(page, dialogs);
  else if (name === "fieldarray") await runFieldArray(page, dialogs);
  else await runAutoForm(page, dialogs, name === "autoform-themed");
  await expectMobileLayout(page, name);
}

const scratch = mkdtempSync(join(tmpdir(), "el-form-sandbox-browser-"));
let preview;
try {
  const { source, site } = buildExamples(scratch);
  for (const { name } of sourceFiles()) {
    const exampleRoot = join(source, name);
    process.chdir(exampleRoot);
    await build({
      root: ".",
      configFile: false,
      base: "./",
      esbuild: { jsx: "automatic" },
      build: { outDir: "dist", emptyOutDir: true },
    });
    renameSync(join(exampleRoot, "dist"), join(site, name));
  }
  preview = await startDocsPreview({ buildDirectory: site });
  for (const name of requested === "all" ? Object.keys(engines) : [requested]) {
    const browser = await engines[name].launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
      try {
        const page = await context.newPage();
        page.setDefaultTimeout(10_000);
        const dialogs = [];
        const errors = [];
        const remotes = [];
        page.on("pageerror", error => {
          errors.push(error.message);
          console.error(`${name} starter page error: ${error.message}`);
        });
        await page.route("**/*", route => {
          const url = route.request().url();
          if (url.startsWith(preview.origin + "/") || /^(data|blob):/.test(url)) return route.continue();
          remotes.push(url);
          return route.abort();
        });
        for (const { name: starter } of sourceFiles()) await exercise(page, dialogs, preview.origin, starter);
        assert.deepEqual(errors, [], `${name} browser errors`);
        assert.deepEqual(remotes, [], `${name} requested a remote resource`);
        console.log(`PASS ${name} sandbox starters: five payloads, invalid repair, row removal with zero, mobile layout`);
      } finally { await context.close(); }
    } finally { await browser.close(); }
  }
} finally {
  try { await preview?.close(); } finally { rmSync(scratch, { recursive: true, force: true }); }
}

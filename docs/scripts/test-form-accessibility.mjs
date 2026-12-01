import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { chromium } from "playwright";
import { startDocsPreview } from "./preview-built-docs.mjs";

// The audit is deliberately against the static build. axe-core is a pinned
// docs dev dependency, so this check works offline after the workspace install.
const require = createRequire(import.meta.url);
const tags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

function formatViolation(name, state, violation) {
  return violation.nodes.map(node => ({
    view: name,
    state,
    rule: violation.id,
    impact: violation.impact ?? "unknown",
    help: violation.help,
    target: node.target.join(" "),
    html: node.html,
    failure: node.failureSummary,
  }));
}

const axeOptions = { runOnly: { type: "tag", values: tags } };
const preview = await startDocsPreview(
  process.env.EL_FORM_DOCS_BUILD ? { buildDirectory: resolve(process.env.EL_FORM_DOCS_BUILD) } : undefined
);
const axeSource = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
const remoteRequests = [];
const runtimeErrors = [];
const findings = [];
let auditedStates = 0;

page.setDefaultTimeout(10_000);
page.on("pageerror", error => runtimeErrors.push(error.message));
await page.route("**/*", route => {
  const url = route.request().url();
  if (url.startsWith(preview.origin + "/") || /^(data|blob):/.test(url)) return route.continue();
  remoteRequests.push(url);
  return route.abort();
});

function themedPath(path, theme) {
  const url = new URL(path, preview.origin);
  url.searchParams.set("docusaurus-theme", theme);
  return url.pathname + url.search;
}

async function visit(path, theme) {
  const response = await page.goto(preview.origin + themedPath(path, theme));
  assert.equal(response?.status(), 200, path + " should load from the local static preview");
  assert.equal(await page.locator("html").getAttribute("data-theme"), theme, "site theme should be " + theme);
  await page.addScriptTag({ content: axeSource });
}

async function audit(name, state, scope) {
  // Theme transitions can briefly blend foreground and surface colors. axe must
  // inspect the settled UI that a keyboard user receives, not an animation frame.
  await scope.evaluate(async element => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await Promise.allSettled(element.getAnimations({ subtree: true })
      .filter(animation => animation.effect?.getComputedTiming().endTime < Infinity)
      .map(animation => animation.finished));
  });
  const selector = await scope.evaluate(element => {
    element.setAttribute("data-el-form-a11y-scope", "");
    return "[data-el-form-a11y-scope]";
  });
  const results = await page.evaluate(async ({ selector, options }) => {
    return window.axe.run(selector, options);
  }, { selector, options: axeOptions });
  auditedStates += 1;
  for (const violation of results.violations) findings.push(...formatViolation(name, state, violation));
  await scope.evaluate(element => element.removeAttribute("data-el-form-a11y-scope"));
}

async function assertVisibleKeyboardFocus(start, locator, description) {
  await start.focus();
  await page.keyboard.press("Tab");
  const focus = await locator.evaluate(element => {
    const style = getComputedStyle(element);
    return {
      active: element === document.activeElement,
      focusVisible: element.matches(":focus-visible"),
      outline: style.outlineWidth,
    };
  });
  assert.ok(focus.active && focus.focusVisible && parseFloat(focus.outline) >= 2,
    description + " needs a visible keyboard focus indicator: " + JSON.stringify(focus));
}

try {
  for (const siteTheme of ["light", "dark"]) {
    await visit("/playground?example=schema-transforms", siteTheme);
    const transform = page.locator("section").filter({ has: page.getByRole("heading", { name: "Schema transforms" }) });
    await page.getByLabel("Quantity to transform").waitFor();
    await audit("native transform (" + siteTheme + ")", "initial", transform);
    await page.getByLabel("Quantity to transform").fill("2");
    await page.getByRole("button", { name: "Submit parsed number" }).click();
    await page.getByRole("alert").waitFor();
    await audit("native transform (" + siteTheme + ")", "invalid", transform);

    await visit("/playground?example=agent-scaffold", siteTheme);
    const generator = page.locator("section").filter({ has: page.getByRole("heading", { name: "Form generator" }) });
    const fieldDescription = page.getByLabel("Field description", { exact: true });
    await fieldDescription.waitFor();
    await audit("generator (" + siteTheme + ")", "initial", generator);
    await fieldDescription.fill("{");
    await page.getByRole("alert").waitFor();
    await audit("generator (" + siteTheme + ")", "invalid JSON", generator);
    await fieldDescription.fill(JSON.stringify(Array.from({ length: 30 }, (_, index) => ({ name: "field" + index, type: "text" }))));
    const generatedCode = page.getByLabel("Generated TypeScript component");
    await generatedCode.waitFor();
    await assertVisibleKeyboardFocus(page.getByRole("button", { name: "Copy TSX" }), generatedCode, "generated code");
    await page.getByText("Input JSON Schema", { exact: true }).click();
    const schemaOutput = page.getByLabel("Generated input JSON Schema");
    await schemaOutput.waitFor();
    assert.equal(await schemaOutput.evaluate(element => element.scrollHeight > element.clientHeight), true,
      "expanded input schema must exceed its viewport for the scrollability check");
    await assertVisibleKeyboardFocus(page.getByText("Input JSON Schema", { exact: true }), schemaOutput, "input JSON Schema");
    await audit("generator (" + siteTheme + ")", "expanded input schema", generator);
    await page.getByText("Submission test", { exact: true }).click();
    const generatedTest = page.getByLabel("Generated submission test");
    await generatedTest.waitFor();
    await assertVisibleKeyboardFocus(page.getByRole("button", { name: "Copy test" }), generatedTest, "generated submission test");
    await audit("generator (" + siteTheme + ")", "test preview", generator);

    const sampleSummary = page.getByText("Check sample data", { exact: true });
    await sampleSummary.focus();
    await page.keyboard.press("Enter");
    const sample = page.getByLabel("Sample JSON", { exact: true });
    await sample.waitFor();
    await sample.fill("{");
    const checkSample = page.getByRole("button", { name: "Check sample", exact: true });
    await checkSample.click();
    await generator.getByRole("alert").filter({ hasText: "Enter valid JSON" }).waitFor();
    await audit("sample checker (" + siteTheme + ")", "invalid JSON", generator);
    await sample.fill("null");
    await checkSample.click();
    await generator.getByRole("alert").filter({ hasText: "Sample failed validation" }).waitFor();
    await audit("sample checker (" + siteTheme + ")", "schema rejection", generator);
    await page.getByRole("button", { name: "Use valid example" }).click();
    await checkSample.click();
    await generator.getByRole("status").filter({ hasText: "Sample passes the input JSON Schema." }).waitFor();
    await audit("sample checker (" + siteTheme + ")", "accepted", generator);

    await visit("/playground?example=order-lines", siteTheme);
    const order = page.getByRole("form", { name: "Order editor" });
    const quantity = order.getByRole("textbox", { name: "Quantity" });
    await quantity.waitFor();
    await audit("order lines (" + siteTheme + ")", "initial", order);
    await quantity.fill("bad");
    await order.getByRole("button", { name: "Submit order" }).click();
    await order.getByRole("alert").waitFor();
    await audit("order lines (" + siteTheme + ")", "invalid quantity", order);

    await visit("/docs/guides/react-query", siteTheme);
    const reservation = page.locator("section").filter({ has: page.getByRole("heading", { name: "Reservation editor" }) });
    const seats = reservation.getByRole("textbox", { name: "Seats" });
    await seats.waitFor();
    await audit("reservation Query form (" + siteTheme + ")", "initial", reservation);
    await seats.fill("not-a-number");
    await reservation.getByRole("button", { name: "Save reservation" }).click();
    await reservation.getByRole("alert").filter({ hasText: "Enter a positive whole number" }).waitFor();
    await audit("reservation Query form (" + siteTheme + ")", "invalid", reservation);

    await visit("/docs/guides/styling-and-themes", siteTheme);
    const showcase = page.getByTestId("theme-showcase");
    const themeSelect = showcase.getByLabel("Form style");
    await themeSelect.waitFor();
    for (const theme of ["default", "minimal", "dark", "card", "inline", "dense"]) {
      await themeSelect.selectOption(theme);
      await audit("theme showcase: " + theme + " (" + siteTheme + ")", "initial", showcase);
    }
    await showcase.getByRole("button", { name: "Submit", exact: true }).click();
    await showcase.getByRole("alert").first().waitFor();
    for (const theme of ["default", "minimal", "dark", "card", "inline", "dense"]) {
      await themeSelect.selectOption(theme);
      await audit("theme showcase: " + theme + " (" + siteTheme + ")", "invalid", showcase);
    }
  }

  assert.deepEqual(runtimeErrors, [], "browser runtime errors");
  if (findings.length) {
    console.log(JSON.stringify({
      status: "violations", tags, findings,
      // The route handler aborts every non-local request before it can leave
      // the browser. Keep attempted hosts visible rather than treating a
      // third-party navbar image as a completed network request.
      blockedExternalRequests: remoteRequests,
    }, null, 2));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify({ status: "passed", tags, auditedStates, blockedExternalRequests: remoteRequests }, null, 2));
  }
} finally {
  await context.close();
  await browser.close();
  await preview.close();
}

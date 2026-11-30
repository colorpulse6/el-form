import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
import { startDocsPreview } from "./preview-built-docs.mjs";

const name = process.argv[2] ?? "chromium";
const engine = { chromium, firefox, webkit }[name];
if (!engine) throw new Error("Choose chromium, firefox or webkit.");
const themes = ["default", "minimal", "dark", "card", "inline", "dense"];
const preview = await startDocsPreview();
let browser;

async function visit(width, colorScheme) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", route => route.request().url().startsWith(preview.origin + "/")
      ? route.continue() : route.abort());
    await page.goto(preview.origin + "/docs/guides/styling-and-themes");
    const demo = page.getByTestId("theme-showcase");
    const select = demo.getByLabel("Form style");
    const form = demo.locator(".el-form-container");
    const person = form.getByRole("textbox", { name: /^Name/ });
    const email = form.getByRole("textbox", { name: /^Email/ });
    await person.fill("Nora");
    for (const theme of themes) {
      await select.selectOption(theme);
      assert.equal(await form.getAttribute("data-el-form-theme"), theme === "default" ? null : theme);
      assert.equal(await person.inputValue(), "Nora");
      // Measure the actual text/input surface and the two ends of the primary
      // button gradient. Canvas converts CSS color spaces to sRGB consistently.
      await form.evaluate(async element => {
        await new Promise(resolve => requestAnimationFrame(resolve));
        await Promise.allSettled(element.getAnimations({ subtree: true })
          .filter(animation => animation.effect?.getComputedTiming().endTime < Infinity)
          .map(animation => animation.finished));
      });
      const readings = await form.evaluate(element => {
        const input = element.querySelector("input");
        const button = element.querySelector("button[type=submit]");
        const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
        function luminance(color) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = color;
          ctx.fillRect(0, 0, 1, 1);
          const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
          if (a !== 255) throw new Error("Expected an opaque color, received " + color);
          const linear = [r, g, b].map(value => {
            const v = value / 255;
            return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
          });
          return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
        }
        function contrast(a, b) {
          const x = luminance(a), y = luminance(b);
          return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        }
        const control = getComputedStyle(input);
        const action = getComputedStyle(button);
        const bg = action.getPropertyValue("--el-form-button-bg").trim();
        const gradient = [bg, "color-mix(in srgb, " + bg + ", black 24%)"];
        return {
          input: contrast(control.color, control.backgroundColor),
          button: Math.min(...gradient.map(color => contrast(action.color, color))),
          gradient: action.backgroundImage, buttonText: action.color, buttonSurface: bg,
          columns: getComputedStyle(element.querySelector(".el-form-layout")).gridTemplateColumns,
          fits: element.scrollWidth <= element.clientWidth + 1,
        };
      });
      assert.ok(readings.fits, theme + " overflows at " + width);
      assert.ok(readings.input >= 4.5, theme + " input contrast " + readings.input);
      assert.match(readings.gradient, /gradient/);
      assert.ok(readings.button >= 4.5, theme + " primary button colors: " + JSON.stringify(readings));
      if (theme === "inline") {
        const columns = readings.columns.split(/\s+/).length;
        assert.ok(width > 600 ? columns >= 2 : columns === 1, "inline columns: " + readings.columns);
      }
    }
    await select.focus();
    const readFocus = () => person.evaluate(async el => {
      await new Promise(resolve => requestAnimationFrame(resolve));
      await Promise.allSettled(el.getAnimations().map(animation => animation.finished));
      const style = getComputedStyle(el);
      return { outline: style.outlineWidth, shadow: style.boxShadow, active: el.matches(":focus-visible") };
    });
    const resting = await readFocus();
    await page.keyboard.press("Tab");
    assert.equal(await person.evaluate(el => el === document.activeElement), true);
    const focused = await readFocus();
    assert.ok(focused.active && (parseFloat(focused.outline) >= 2 ||
      (focused.shadow !== "none" && focused.shadow !== resting.shadow)),
      "keyboard focus has a distinct outline or ring: " + JSON.stringify({ resting, focused }));
    await form.getByRole("button", { name: "Submit", exact: true }).click();
    await form.getByRole("alert").filter({ hasText: "Enter a valid email address" }).waitFor();
    await email.fill("nora@example.com");
    await form.getByRole("button", { name: "Submit", exact: true }).click();
    await demo.getByTestId("theme-showcase-submission").filter({ hasText: "Nora · nora@example.com · user" }).waitFor();
    // A consumer's unlayered class can override an official preset.
    await page.addStyleTag({ content: ".theme-showcase-form .el-form-input { min-height: 52px; }" });
    assert.equal(await person.evaluate(el => getComputedStyle(el).minHeight), "52px");
    assert.deepEqual(errors, []);
    console.log("PASS " + name + " " + width + " " + colorScheme + ": six themes, contrast, layout, focus, draft preservation and submit");
  } finally { await context.close(); }
}

try {
  browser = await engine.launch();
  const beforeHydration = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await beforeHydration.newPage();
    await page.route("**/*", route => route.request().url().startsWith(preview.origin + "/") ? route.continue() : route.abort());
    await page.goto(preview.origin + "/docs/guides/styling-and-themes");
    assert.equal(await page.getByTestId("theme-showcase").getByLabel("Form style").isDisabled(), true);
  } finally { await beforeHydration.close(); }
  await visit(1280, "light");
  await visit(390, "dark");
} finally {
  try { await browser?.close(); } finally { await preview.close(); }
}

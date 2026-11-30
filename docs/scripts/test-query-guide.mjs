import assert from "node:assert/strict";
import { chromium, firefox, webkit } from "playwright";
import { startDocsPreview } from "./preview-built-docs.mjs";

const name = process.argv[2] ?? "chromium";
const engine = { chromium, firefox, webkit }[name];
if (!engine) throw new Error("Choose chromium, firefox or webkit.");
const preview = await startDocsPreview();
let browser;
try {
  browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route =>
    route.request().url().startsWith(preview.origin + "/") ? route.continue() : route.abort()
  );
  const response = await page.goto(preview.origin + "/docs/guides/react-query");
  assert.equal(response.status(), 200);
  const guest = page.getByRole("textbox", { name: /^Guest/ });
  const seats = page.getByRole("textbox", { name: /^Seats/ });
  const note = page.getByRole("textbox", { name: /^Note/ });
  const submit = page.getByRole("button", { name: "Save reservation", exact: true });
  const alert = page.getByRole("alert");
  const cache = page.getByTestId("query-form-cache-receipt");
  const receipt = page.getByTestId("query-form-parsed-payload");

  await guest.waitFor();
  assert.equal(await seats.inputValue(), "2");
  await guest.fill("  Elena  ");
  await page.getByRole("button", { name: "Refresh record" }).click();
  await cache.filter({ hasText: "Refetched from the server" }).waitFor();
  assert.equal(await guest.inputValue(), "  Elena  ");
  assert.match(await note.inputValue(), /refreshed/);
  await seats.fill("invalid");
  await submit.click();
  await alert.filter({ hasText: "Enter a positive whole number" }).waitFor();
  assert.match(await receipt.innerText(), /No save yet/);

  await seats.fill("5");
  await page.getByRole("button", { name: "Make next save fail" }).click();
  await submit.click();
  await alert.filter({ hasText: "Save failed" }).waitFor();
  assert.equal(await guest.inputValue(), "  Elena  ");
  assert.match(await cache.innerText(), /Ada Lovelace, 2 seats/);

  await submit.click();
  await cache.filter({ hasText: "Elena, 5 seats" }).waitFor();
  const payload = JSON.parse((await receipt.innerText()).replace(/^Parsed save payload\.\s*/, ""));
  assert.deepEqual(payload, { guest: "Elena", seats: 5, note: await note.inputValue() });
  assert.equal(await guest.inputValue(), "Elena");
  assert.equal(await alert.filter({ hasText: "Save failed" }).count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
  assert.deepEqual(errors, []);
  console.log("PASS " + name + " built Query guide: live refetch preserves draft, invalid save blocked, failed save retried, parsed payload and canonical cache verified");
} finally {
  try { await browser?.close(); } finally { await preview.close(); }
}

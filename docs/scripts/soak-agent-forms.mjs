import assert from "node:assert/strict";
import { setTimeout as pause } from "node:timers/promises";
import { rename, writeFile } from "node:fs/promises";
import { chromium, firefox, webkit } from "playwright";
import {
  SCAFFOLD_THEMES,
  fieldsToJsonSchema,
  scaffoldForm,
  validateFields,
} from "el-form-mcp/scaffold";
import { checkOrderLines } from "./check-order-lines.mjs";
import { startDocsPreview } from "./preview-built-docs.mjs";

const args = new Map();
for (let index = 2; index < process.argv.length; index += 2) {
  const key = process.argv[index];
  const value = process.argv[index + 1];
  if (!key?.startsWith("--") || value === undefined) {
    throw new Error("Use --duration-minutes N, --cycles N, --interval-seconds N, --remount-every N, --seed N, --report path, and --build-dir path.");
  }
  const option = key.slice(2);
  if (!["duration-minutes", "cycles", "interval-seconds", "remount-every", "seed", "build-dir", "report", "browser", "viewport"].includes(option)) {
    throw new Error("Unknown option " + key);
  }
  args.set(option, value);
}

function positiveNumber(name, fallback) {
  const value = Number(args.get(name) ?? fallback);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`--${name} must be a positive number.`);
  return value;
}

function optionalPositiveInteger(name) {
  if (!args.has(name)) return undefined;
  const value = Number(args.get(name));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(`--${name} must be a positive integer.`);
  return value;
}

const durationMinutes = args.has("duration-minutes") ? positiveNumber("duration-minutes", 1) : undefined;
const cycleLimit = optionalPositiveInteger("cycles") ?? (durationMinutes ? Number.POSITIVE_INFINITY : 2);
const remountEvery = optionalPositiveInteger("remount-every") ?? 5;
const intervalMs = positiveNumber("interval-seconds", 0.05) * 1000;
const initialSeed = Number(args.get("seed") ?? 20261201);
if (!Number.isSafeInteger(initialSeed)) throw new Error("--seed must be a safe integer.");
const reportPath = args.get("report");
const buildDirectory = args.get("build-dir");

const browserName = args.get("browser") ?? "chromium";
const engine = { chromium, firefox, webkit }[browserName];
if (!engine?.launch) throw new Error("--browser must be chromium, firefox or webkit.");
const viewportName = args.get("viewport") ?? "desktop";
const viewport = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } }[viewportName];
if (!viewport?.width) throw new Error("--viewport must be desktop or mobile.");

const fieldTypes = ["text", "email", "password", "number", "textarea", "checkbox", "date", "url", "tel", "select"];
const startedAt = Date.now();
const deadline = durationMinutes ? startedAt + durationMinutes * 60_000 : Number.POSITIVE_INFINITY;
const report = {
  version: 1,
  startedAt: new Date(startedAt).toISOString(),
  seed: initialSeed,
  requested: {
    browser: browserName, viewportName, viewport,
    durationMinutes: durationMinutes ?? null,
    cycles: Number.isFinite(cycleLimit) ? cycleLimit : null,
    intervalSeconds: intervalMs / 1000,
    buildDirectory: buildDirectory ?? "docs/build", remountEvery,
  },
  cycles: 0,
  elapsedSamples: { first: null, latest: null, largestBetweenChecksMs: 0 },
  scenarios: { agent: 0, portableSample: 0, transform: 0, orderLines: 0, query: 0, reload: 0 },
  generatedApis: { autoform: 0, useform: 0 },
  autoFormThemes: Object.fromEntries(SCAFFOLD_THEMES.map(theme => [theme, 0])),
  samples: [],
  browserErrors: [],
  blockedExternalHosts: {},
  blockedExternalUrls: [],
  nodeError: null,
  firstFailure: null,
  stoppedBySignal: false,
  closed: { context: false, browser: false, preview: false },
  status: "running",
};

async function writeReport() {
  if (!reportPath) return;
  const snapshot = { ...report, elapsedMs: Date.now() - startedAt, updatedAt: new Date().toISOString() };
  const temporaryPath = `${reportPath}.tmp`;
  await writeFile(temporaryPath, JSON.stringify(snapshot, null, 2) + "\n");
  await rename(temporaryPath, reportPath);
}

function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function agentFields(seed) {
  const random = seeded(seed);
  const shuffled = [...fieldTypes];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  const count = 3 + Math.floor(random() * (fieldTypes.length - 2));
  return shuffled.slice(0, count).map((type, index) => {
    const suffix = `${seed.toString(36)}_${index}`;
    const field = { name: `${type}_${suffix}`, type, label: `${type} field ${index + 1}`, optional: index % 3 === 2 };
    return type === "select" ? { ...field, options: ["draft", "review", "approved"] } : field;
  });
}

async function assertAgentCycle(page, cycleSeed) {
  const fields = agentFields(cycleSeed);
  const validation = validateFields(fields);
  assert.equal(validation.ok, true, "the seeded field list must satisfy the MCP contract");
  const api = cycleSeed % 2 === 0 ? "autoform" : "useform";
  const theme = SCAFFOLD_THEMES[Math.floor((cycleSeed >>> 0) / 2) % SCAFFOLD_THEMES.length];
  const expectedCode = scaffoldForm(validation.fields, api, theme);
  const expectedSchema = fieldsToJsonSchema(validation.fields);

  const editor = page.getByLabel("Field description", { exact: true });
  await editor.fill(JSON.stringify(fields));
  await page.getByRole("status").filter({ hasText: `${fields.length}` }).waitFor();
  await page.getByRole("combobox", { name: /^API/ }).selectOption(api);
  if (api === "autoform") {
    await page.getByRole("combobox", { name: /^Theme/ }).selectOption(theme);
  }
  const code = page.getByLabel("Generated TypeScript component");
  await code.waitFor();
  assert.equal(await code.innerText(), expectedCode, "playground TSX must match the MCP scaffold exactly");
  const generatedText = await code.innerText();
  assert.match(generatedText, api === "autoform" ? /<AutoForm/ : /useForm\(/, "generated TSX must use the selected public API");
  for (const field of fields) {
    assert.match(generatedText, new RegExp(JSON.stringify(field.name).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")), `generated TSX must include ${field.name}`);
  }
  await page.getByText("Input JSON Schema", { exact: true }).click();
  const renderedSchema = JSON.parse(await page.getByLabel("Generated input JSON Schema").innerText());
  assert.deepEqual(renderedSchema, expectedSchema, "playground JSON schema must match the MCP contract exactly");

  // Keep invalid input in every cycle so the browser route also exercises the
  // repair state that an agent sees before it receives usable TSX.
  const sampleToggle = page.getByText("Check sample data", { exact: true });
  await sampleToggle.click();
  const checkSample = page.getByRole("button", { name: "Check sample", exact: true });
  await page.getByLabel("Sample JSON", { exact: true }).fill("null");
  await checkSample.click();
  await page.getByRole("alert").filter({ hasText: "Sample failed validation" }).waitFor();
  await page.getByRole("button", { name: "Use valid example" }).click();
  await checkSample.click();
  await page.getByText("Sample passes the input JSON Schema.", { exact: true }).waitFor();
  await sampleToggle.click();
  report.scenarios.portableSample += 1;

  await editor.fill(JSON.stringify([{ name: `bad_${cycleSeed}`, type: "select", options: [] }]));
  await page.getByRole("alert").filter({ hasText: "options" }).waitFor();
  await editor.fill(JSON.stringify(fields));
  await code.waitFor();
  report.scenarios.agent += 1;
  report.generatedApis[api] += 1;
  if (api === "autoform") report.autoFormThemes[theme] += 1;
}

async function assertTransformCycle(page, cycle) {
  const quantity = page.getByLabel("Quantity to transform");
  const minimum = page.getByLabel("Minimum accepted number");
  const valid = 10 + (cycle % 80);
  await minimum.fill(String(valid));
  await quantity.fill(String(valid - 1));
  await page.getByRole("button", { name: "Submit parsed number" }).click();
  await page.getByRole("alert").filter({ hasText: `Enter ${valid} or more` }).waitFor();
  await quantity.fill(` ${valid} `);
  await page.getByRole("button", { name: "Submit parsed number" }).click();
  const parsed = page.getByLabel("Parsed output JSON");
  await parsed.filter({ hasText: `"quantity": ${valid}` }).waitFor();
  assert.equal(await quantity.inputValue(), ` ${valid} `);
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  assert.equal(await quantity.inputValue(), "");
  report.scenarios.transform += 1;
}

async function assertQueryCycle(page, cycle) {
  const guest = page.getByRole("textbox", { name: /^Guest/ });
  const seats = page.getByRole("textbox", { name: /^Seats/ });
  const note = page.getByRole("textbox", { name: /^Note/ });
  const save = page.getByRole("button", { name: "Save reservation", exact: true });
  const alert = page.getByRole("alert");
  const cache = page.getByTestId("query-form-cache-receipt");
  const receipt = page.getByTestId("query-form-parsed-payload");
  const draft = `Guest ${cycle}`;

  await guest.waitFor();
  await guest.fill(`  ${draft}  `);
  await page.getByRole("button", { name: "Refresh record" }).click();
  await cache.filter({ hasText: "Refetched from the server" }).waitFor();
  assert.equal(await guest.inputValue(), `  ${draft}  `, "refresh must keep the dirty draft");
  await seats.fill("bad");
  const receiptBeforeInvalid = await receipt.innerText();
  await save.click();
  await alert.filter({ hasText: "Enter a positive whole number" }).waitFor();
  assert.equal(await receipt.innerText(), receiptBeforeInvalid, "invalid input must not replace the last successful payload");
  await seats.fill(String(2 + (cycle % 7)));
  await page.getByRole("button", { name: "Make next save fail" }).click();
  await save.click();
  await alert.filter({ hasText: "Save failed" }).waitFor();
  assert.equal(await guest.inputValue(), `  ${draft}  `, "failed save must keep its draft");
  await save.click();
  await cache.filter({ hasText: `${draft}, ${2 + (cycle % 7)} seats` }).waitFor();
  const payload = JSON.parse((await receipt.innerText()).replace(/^Parsed save payload\.\s*/, ""));
  assert.deepEqual(payload, { guest: draft, seats: 2 + (cycle % 7), note: await note.inputValue() });
  assert.equal(await guest.inputValue(), draft, "canonical response must normalize the successful value");
  report.scenarios.query += 1;
}

const preview = await startDocsPreview(buildDirectory ? { buildDirectory } : undefined);
let browser;
let context;
let agentPage;
let transformPage;
let queryPage;
let activePage;
let stopped = false;
const stopping = new AbortController();
const stop = () => {
  stopped = true;
  report.stoppedBySignal = true;
  stopping.abort();
};
process.once("SIGTERM", stop);
process.once("SIGINT", stop);

try {
  // This runner handles these signals and closes the context before the browser.
  browser = await engine.launch({ handleSIGTERM: false, handleSIGINT: false });
  report.browserVersion = browser.version();
  context = await browser.newContext({ viewport });
  await context.route("**/*", route => {
    const url = route.request().url();
    if (url.startsWith(preview.origin + "/") || /^(data|blob):/.test(url)) return route.continue();
    const host = new URL(url).host;
    report.blockedExternalHosts[host] = (report.blockedExternalHosts[host] ?? 0) + 1;
    if (report.blockedExternalUrls.length < 20) report.blockedExternalUrls.push(url);
    return route.abort();
  });
  const configurePage = async () => {
    const page = await context.newPage();
    page.setDefaultTimeout(8_000);
    page.on("pageerror", error => report.browserErrors.push({ url: page.url(), message: error.message }));
    return page;
  };
  agentPage = await configurePage();
  transformPage = await configurePage();
  queryPage = await configurePage();
  const agentResponse = await agentPage.goto(`${preview.origin}/playground?example=agent-scaffold`);
  assert.equal(agentResponse?.status(), 200, "agent playground route must exist in the built docs");
  await agentPage.getByLabel("Field description", { exact: true }).waitFor();
  const transformResponse = await transformPage.goto(`${preview.origin}/playground?example=schema-transforms`);
  assert.equal(transformResponse?.status(), 200, "transform playground route must exist in the built docs");
  await transformPage.getByLabel("Quantity to transform").waitFor();
  const queryResponse = await queryPage.goto(`${preview.origin}/docs/guides/react-query`);
  assert.equal(queryResponse?.status(), 200, "React Query guide must exist in the built docs");
  await queryPage.getByRole("textbox", { name: /^Guest/ }).waitFor();

  let lastCheck = Date.now();
  while (!stopped && report.cycles < cycleLimit && Date.now() < deadline) {
    const cycle = report.cycles + 1;
    const cycleSeed = initialSeed + cycle - 1;
    try {
      activePage = agentPage;
      await assertAgentCycle(agentPage, cycleSeed);
      activePage = transformPage;
      await assertTransformCycle(transformPage, cycle);
      activePage = queryPage;
      await assertQueryCycle(queryPage, cycle);
      if (cycle === 1 || cycle % remountEvery === 0) {
        activePage = transformPage;
        await transformPage.goto(preview.origin + "/playground?example=order-lines");
        await checkOrderLines(transformPage, cycle);
        report.scenarios.orderLines += 1;
        await transformPage.goto(preview.origin + "/playground?example=schema-transforms");
      }
      if (cycle % remountEvery === 0) {
        activePage = agentPage;
        await agentPage.reload();
        await agentPage.getByLabel("Field description", { exact: true }).waitFor();
        activePage = transformPage;
        await transformPage.reload();
        await transformPage.getByLabel("Quantity to transform").waitFor();
        activePage = queryPage;
        await queryPage.reload();
        await queryPage.getByRole("textbox", { name: /^Guest/ }).waitFor();
        report.scenarios.reload += 1;
      }
      assert.deepEqual(report.browserErrors, [], "browser page errors");
      const unexpectedFormTooling = Object.keys(report.blockedExternalHosts)
        .filter(host => /sandpack|codesandbox/i.test(host));
      assert.deepEqual(unexpectedFormTooling, [], "native form views unexpectedly requested an external sandbox");
      const now = Date.now();
      const sample = { cycle, at: new Date(now).toISOString(), nodeRssBytes: process.memoryUsage().rss };
      report.elapsedSamples.first ??= sample;
      report.elapsedSamples.latest = sample;
      report.elapsedSamples.largestBetweenChecksMs = Math.max(report.elapsedSamples.largestBetweenChecksMs, now - lastCheck);
      lastCheck = now;
      report.cycles = cycle;
      if (report.samples.length < 20) report.samples.push({ cycle, seed: cycleSeed, fields: agentFields(cycleSeed).map(field => field.type) });
      await writeReport();
    } catch (error) {
      report.firstFailure = {
        cycle,
        seed: cycleSeed,
        url: activePage?.url() ?? null,
        message: error instanceof Error ? error.message : String(error),
      };
      report.status = "failed";
      await writeReport();
      throw error;
    }
    if (!stopped && report.cycles < cycleLimit && intervalMs > 0 && Date.now() < deadline) {
      try {
        await pause(Math.min(intervalMs, deadline - Date.now()), undefined, { signal: stopping.signal });
      } catch (error) {
        if (!stopping.signal.aborted) throw error;
      }
    }
  }
  report.status = stopped ? "stopped" : "passed";
  await writeReport();

} catch (error) {
  report.nodeError = error instanceof Error ? error.message : String(error);
  if (!report.firstFailure) {
    report.firstFailure = { cycle: report.cycles + 1, seed: initialSeed + report.cycles, url: null, message: report.nodeError };
  }
  report.status = "failed";
  await writeReport();
  throw error;
} finally {
  process.removeListener("SIGTERM", stop);
  process.removeListener("SIGINT", stop);
  const cleanupErrors = [];
  for (const [name, resource] of [["context", context], ["browser", browser], ["preview", preview]]) {
    if (!resource) continue;
    try {
      await resource.close();
      report.closed[name] = true;
    } catch (error) {
      cleanupErrors.push(name + ": " + String(error));
    }
  }
  if (cleanupErrors.length) {
    report.status = "failed";
    report.cleanupErrors = cleanupErrors;
  }
  await writeReport();
  if (cleanupErrors.length) throw new Error(cleanupErrors.join("\n"));
}
console.log(`${stopped ? "STOPPED" : "PASS"} ${browserName} ${viewportName} agent-form endurance: ${report.cycles} cycles, ${Date.now() - startedAt}ms, seed ${initialSeed}`);

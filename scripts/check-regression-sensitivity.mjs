#!/usr/bin/env node
/**
 * Local regression-sensitivity probe. It never edits tracked package files:
 * every mutation is applied to an ignored, disposable package copy.
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = fileURLToPath(new URL("..", import.meta.url));
const vitestArgs = ["run", "--environment", "jsdom", "--pool", "forks", "--maxWorkers", "1", "--minWorkers", "1"];

const cases = [
  {
    name: "QueryForm sends schema-parsed output",
    title: "hydrates the editable input, submits parsed output",
    packageDir: "packages/el-form-react-query",
    test: "test/QueryForm.runtime.test.tsx",
    source: "src/QueryForm.tsx",
    anchor: "await mutation.mutateAsync(output);",
    replacement: "await mutation.mutateAsync(latestValues.current as Output);",
  },
  {
    name: "QueryForm keeps the newest overlapping save",
    title: "keeps the newer acknowledgement",
    packageDir: "packages/el-form-react-query",
    test: "test/overlap.runtime.test.tsx",
    source: "src/QueryForm.tsx",
    anchor: "if (!order || saveOrder < order.latestSuccessful) return false;",
    replacement: "if (!order) return false;",
  },
  {
    name: "useForm preserves parsed zero output",
    title: "preserves a zero parsed output",
    packageDir: "packages/el-form-react-hooks",
    test: "src/__tests__/schemaSubmitOutput.runtime.test.tsx",
    source: "src/utils/submitOperations.ts",
    anchor: "return { success: true, data: checked.parsed ? checked.parsed.data : values as Output };",
    replacement: "return { success: true, data: checked.parsed?.data || values as Output };",
  },
  {
    name: "AutoForm honors nested component-map renderer",
    title: "uses custom components and slot classes for primitive and object array leaves",
    expectedFailure: /Unable to find an element by: \[data-testid="custom-tags\.0"\]/,
    packageDir: "packages/el-form-react-components",
    test: "src/__tests__/autoform-design-fields.test.tsx",
    source: "src/AutoForm.tsx",
    anchor: "const FieldComponent =\n      nestedFieldConfig.component ||\n      (nestedFieldConfig.type && componentMap?.[nestedFieldConfig.type]) ||\n      DefaultField;",
    replacement: "const FieldComponent = DefaultField;",
  },
];
const selectedCases = process.env.PROBE_CASE
  ? cases.filter((_, index) => index + 1 === Number(process.env.PROBE_CASE))
  : cases;
if (selectedCases.length === 0) throw new Error(`Unknown PROBE_CASE: ${process.env.PROBE_CASE}`);

function run(cwd, probe, phase) {
  const file = join(cwd, phase + ".json");
  const bin = join(cwd, "node_modules/.bin/vitest");
  const result = spawnSync(bin, [
    ...vitestArgs, probe.test, "--testNamePattern", probe.title, "--reporter=json", "--outputFile", file,
  ], { cwd, encoding: "utf8" });
  if (result.error || result.signal || !existsSync(file)) {
    throw new Error(`${probe.name}: runner failed: ${result.error || result.signal || result.stderr}`);
  }
  const report = JSON.parse(readFileSync(file, "utf8"));
  const ran = report.testResults.flatMap(suite => suite.assertionResults)
    .filter(assertion => ["passed", "failed"].includes(assertion.status));
  if (ran.length !== 1 || !ran[0].fullName.includes(probe.title)) {
    throw new Error(`${probe.name}: the selected behavior test did not run exactly once.`);
  }
  return { status: result.status, assertion: ran[0] };
}

const scratchParent = join(root, ".sweep-results");
mkdirSync(scratchParent, { recursive: true });
const scratch = mkdtempSync(join(scratchParent, "regression-sensitivity-"));
const results = [];
try {
  for (const [index, probe] of selectedCases.entries()) {
    const original = join(root, probe.packageDir);
    const copy = join(scratch, `${index + 1}-${basename(probe.packageDir)}`);
    // Copy only the source and the selected package test surface, never a
    // workspace or installed dependencies.
    mkdirSync(copy, { recursive: true });
    cpSync(join(original, "src"), join(copy, "src"), { recursive: true });
    if (probe.test.startsWith("test/")) cpSync(join(original, "test"), join(copy, "test"), { recursive: true });
    symlinkSync(join(original, "node_modules"), join(copy, "node_modules"));

    const baseline = run(copy, probe, "baseline");
    if (baseline.status !== 0 || baseline.assertion.status !== "passed") {
      throw new Error(`${probe.name}: baseline failed. ${baseline.assertion.failureMessages.join("\n")}`);
    }

    const sourcePath = join(copy, probe.source);
    const source = readFileSync(sourcePath, "utf8");
    if (source.split(probe.anchor).length !== 2) throw new Error(`${probe.name}: expected one unique source anchor.`);
    writeFileSync(sourcePath, source.replace(probe.anchor, probe.replacement));

    const mutated = run(copy, probe, "mutation");
    const reason = mutated.assertion.failureMessages.join("\n");
    const expectedFailure = probe.expectedFailure ?? /AssertionError/;
    if (mutated.status !== 1 || mutated.assertion.status !== "failed" || !expectedFailure.test(reason)) {
      throw new Error(`${probe.name}: expected a regression assertion failure. ${reason}`);
    }
    results.push(`${probe.name}: baseline PASS; mutant ASSERTION FAIL`);
  }
  console.log("Regression sensitivity verified:");
  for (const result of results) console.log(`- ${result}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

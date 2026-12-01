// @vitest-environment jsdom

import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { FieldSpec } from "../fields.js";
import { scaffoldForm } from "../scaffold.js";
import { scaffoldVerification } from "../scaffold-verification.js";

const repositoryRoot = resolve(import.meta.dirname, "../../../..");
const packageDirectory = resolve(import.meta.dirname, "../..");
const tsc = join(repositoryRoot, "node_modules", ".bin", "tsc");
const vitest = join(packageDirectory, "node_modules", ".bin", "vitest");

function runEmittedConsumer(moduleSource: string, testSource: string) {
  const directory = mkdtempSync(join(tmpdir(), "el-form-mcp-verification-"));
  try {
    symlinkSync(join(packageDirectory, "node_modules"), join(directory, "node_modules"), "dir");
    writeFileSync(join(directory, "GeneratedForm.tsx"), moduleSource);
    writeFileSync(join(directory, "GeneratedForm.test.tsx"), testSource);
    writeFileSync(join(directory, "tsconfig.json"), JSON.stringify({
      compilerOptions: {
        strict: true,
        noEmit: true,
        jsx: "react-jsx",
        target: "ES2020",
        module: "ESNext",
        moduleResolution: "Bundler",
        skipLibCheck: true,
        baseUrl: repositoryRoot,
        paths: {
          "el-form-react": ["packages/el-form-react/src/index.ts"],
          "el-form-react-hooks": ["packages/el-form-react-hooks/src/index.ts"],
          "el-form-react-components": ["packages/el-form-react-components/src/index.ts"],
          "el-form-react-components/styles.css": ["packages/el-form-react-components/src/styles.d.ts"],
        },
      },
      include: ["*.tsx"],
    }, null, 2));
    writeFileSync(join(directory, "vitest.config.mts"), `import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
export default defineConfig({
  resolve: { alias: [
    { find: "el-form-react-components/styles.css", replacement: ${JSON.stringify(join(repositoryRoot, "packages/el-form-react-components/src/styles.css"))} },
    { find: "el-form-react", replacement: ${JSON.stringify(join(repositoryRoot, "packages/el-form-react/src/index.ts"))} },
    { find: "el-form-react-hooks", replacement: ${JSON.stringify(join(repositoryRoot, "packages/el-form-react-hooks/src/index.ts"))} },
    { find: "el-form-react-components", replacement: ${JSON.stringify(join(repositoryRoot, "packages/el-form-react-components/src/index.ts"))} },
  ] },
  test: { environment: "jsdom", pool: "forks", maxWorkers: 1, minWorkers: 1 },
});`);
    try {
      execFileSync(tsc, ["--project", "tsconfig.json"], { cwd: directory, encoding: "utf8", stdio: "pipe" });
    } catch (error) {
      const result = error as { stdout?: string; stderr?: string };
      throw new Error(`Emitted consumer typecheck failed:\n${result.stdout ?? ""}${result.stderr ?? ""}`);
    }
    execFileSync(vitest, ["run", "GeneratedForm.test.tsx", "--config", "vitest.config.mts"], {
      cwd: directory,
      stdio: "pipe",
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const allTypes: FieldSpec[] = [
  { name: "$amount", type: "number" },
  { name: "name", type: "text" },
  { name: "email", label: "Contact", type: "email" },
  { name: "password", type: "password" },
  { name: "notes", type: "textarea" },
  { name: "agree", type: "checkbox" },
  { name: "role", type: "select", options: ["owner", "member"] },
  { name: "date", type: "date" },
  { name: "website", label: "Contact", type: "url" },
  { name: "telephone", type: "tel" },
];

describe("scaffoldVerification", () => {
  it.each(["autoform", "useform"] as const)("emits a runnable strict consumer verification for %s", (api) => {
    const moduleSource = scaffoldForm(allTypes, api, "card");
    const result = scaffoldVerification(allTypes, api);
    expect(result.moduleFileName).toBe("GeneratedForm.tsx");
    expect(result.testFileName).toBe("GeneratedForm.test.tsx");
    expect(result.testSource).toContain("// @vitest-environment jsdom");
    expect(result.testSource).toContain("submits the scaffolded valid sample");
    expect(result.invalidSample?.$amount).toBe("");
    expect(result.testSource).toContain('control("$amount") as HTMLInputElement).value).toBe("")');
    expect(result.validSample).toMatchObject({ email: "ada@example.test", $amount: 3, role: "member" });
    runEmittedConsumer(moduleSource, result.testSource);
  }, 60_000);

  it("does not invent an invalid path for optional unconstrained controls", () => {
    const result = scaffoldVerification([
      { name: "nickname", type: "text", optional: true },
      { name: "notes", type: "textarea", optional: true },
      { name: "telephone", type: "tel", optional: true },
      { name: "count", type: "number", optional: true },
      { name: "date", type: "date", optional: true },
      { name: "role", type: "select", optional: true, options: ["owner", "member"] },
      { name: "subscribed", type: "checkbox", optional: true },
    ], "autoform");
    expect(result.invalidSample).toBeUndefined();
    expect(result.testSource).not.toContain("blocks an invalid");
  });

  it("emits and runs a reachable non-empty failure for optional constrained controls", () => {
    const fields: FieldSpec[] = [
      { name: "email", type: "email", optional: true },
      { name: "website", type: "url", optional: true },
      { name: "password", type: "password", optional: true },
    ];
    const result = scaffoldVerification(fields, "useform");
    expect(result.invalidSample).toMatchObject({ email: "not-an-email" });
    expect(result.testSource).toContain('control("email")');
    runEmittedConsumer(scaffoldForm(fields, "useform"), result.testSource);
  }, 60_000);
});

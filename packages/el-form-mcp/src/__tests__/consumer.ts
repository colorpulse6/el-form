import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import ts from "typescript";
import { expect } from "vitest";

const requireFromHere = createRequire(import.meta.url);
const repositoryRoot = resolve(import.meta.dirname, "../../../..");
const tsc = join(repositoryRoot, "node_modules", ".bin", "tsc");

/** Run the output through the same JSX compiler consumers use, then evaluate it
 * with the workspace's actual public package entry points. */
export function loadGeneratedModule(source: string, target = ts.ScriptTarget.ES2020): Record<string, unknown> {
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target,
    },
    reportDiagnostics: true,
  });
  expect(compiled.diagnostics?.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)).toEqual([]);

  const generatedModule: { exports: Record<string, unknown> } = { exports: {} };
  const generatedRequire = (moduleName: string) =>
    moduleName.endsWith("/styles.css") ? {} : requireFromHere(moduleName);
  new Function("require", "exports", "module", compiled.outputText)(
    generatedRequire,
    generatedModule.exports,
    generatedModule
  );

  return generatedModule.exports;
}

export function checkGeneratedProgram(sources: Record<string, string>) {
  const tempDirectory = mkdtempSync(join(tmpdir(), "el-form-mcp-generated-"));
  try {
    symlinkSync(join(repositoryRoot, "node_modules"), join(tempDirectory, "node_modules"), "dir");
    for (const [name, source] of Object.entries(sources)) {
      writeFileSync(join(tempDirectory, name), source);
    }
    writeFileSync(
      join(tempDirectory, "tsconfig.json"),
      JSON.stringify(
        {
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
              "el-form-react/styles.css": ["packages/el-form-react/src/styles.d.ts"],
            },
          },
          include: ["*.tsx"],
        },
        null,
        2
      )
    );
    try {
      execFileSync(tsc, ["--project", "tsconfig.json"], {
        cwd: tempDirectory,
        encoding: "utf8",
        stdio: "pipe",
      });
    } catch (error) {
      const result = error as { stdout?: string; stderr?: string };
      throw new Error(`Generated consumer typecheck failed:\n${result.stdout ?? ""}${result.stderr ?? ""}`);
    }
  } finally {
    rmSync(tempDirectory, { recursive: true, force: true });
  }
}

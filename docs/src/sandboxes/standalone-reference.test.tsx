// @vitest-environment jsdom

import { readFileSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const requireFromHere = createRequire(import.meta.url);
const guide = readFileSync(join(repositoryRoot, "docs/docs/api/field-components.md"), "utf8");
const exampleMatch = guide.match(
  /<!-- standalone-example:start -->\s*```tsx\s*([\s\S]*?)\s*```\s*<!-- standalone-example:end -->/
);

if (!exampleMatch) {
  throw new Error("The standalone field guide needs its marked worked example.");
}

const source = exampleMatch[1];

afterEach(cleanup);

/** Type-check the exact guide source against the workspace's public declarations. */
function strictDiagnostics() {
  const directory = mkdtempSync(join(tmpdir(), "el-form-standalone-reference-"));
  try {
    symlinkSync(join(repositoryRoot, "node_modules"), join(directory, "node_modules"), "dir");
    const app = join(directory, "StandaloneProfileForm.tsx");
    writeFileSync(app, source);
    return ts.getPreEmitDiagnostics(ts.createProgram([app], {
      strict: true,
      noEmit: true,
      jsx: ts.JsxEmit.ReactJSX,
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      skipLibCheck: true,
    })).map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function loadGuideExample(): React.ComponentType {
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
    },
    reportDiagnostics: true,
  });
  expect(compiled.diagnostics?.filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error)).toEqual([]);
  const generatedModule: { exports: Record<string, unknown> } = { exports: {} };
  new Function("require", "exports", "module", compiled.outputText)(requireFromHere, generatedModule.exports, generatedModule);
  return generatedModule.exports.default as React.ComponentType;
}

describe("standalone field guide", () => {
  it("strictly compiles its extracted nested-field example against public declarations", () => {
    expect(strictDiagnostics()).toEqual([]);
  });

  it("shows nested validation errors and submits the corrected nested values", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    try {
      render(React.createElement(loadGuideExample()));
      fireEvent.click(screen.getByRole("button", { name: "Save profile" }));
      await screen.findByText("Enter a valid email");
      expect(screen.getByText("Enter a short bio")).toBeTruthy();
      expect(log).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.test" } });
      fireEvent.change(screen.getByLabelText("Bio"), { target: { value: "Writes forms." } });
      fireEvent.change(screen.getByLabelText("Role"), { target: { value: "editor" } });
      fireEvent.click(screen.getByRole("button", { name: "Save profile" }));

      await waitFor(() => expect(log).toHaveBeenCalledWith("Saved", {
        profile: { email: "ada@example.test", bio: "Writes forms.", role: "editor" },
      }));
    } finally {
      log.mockRestore();
    }
  });
});

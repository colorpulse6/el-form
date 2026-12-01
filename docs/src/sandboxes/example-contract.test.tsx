// @vitest-environment jsdom

import { createRequire } from "node:module";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SandpackFiles } from "@codesandbox/sandpack-react";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { autoFormBasicFiles } from "./autoFormBasic";
import { autoFormThemedFiles } from "./autoFormThemed";
import { fieldArrayFiles } from "./fieldArray";
import { useFormQuickStartFiles } from "./useFormQuickStart";
import { validationFiles } from "./validation";

const requireFromHere = createRequire(import.meta.url);
const repositoryRoot = resolve(import.meta.dirname, "../../..");

type Example = {
  name: string;
  files: SandpackFiles;
};

const examples: Example[] = [
  { name: "useForm quick start", files: useFormQuickStartFiles },
  { name: "live validation", files: validationFiles },
  { name: "field array", files: fieldArrayFiles },
  { name: "AutoForm", files: autoFormBasicFiles },
  { name: "themed AutoForm", files: autoFormThemedFiles },
];

afterEach(cleanup);

function sourceOf(example: Example): string {
  const source = example.files["/App.tsx"];
  if (typeof source === "string") return source;
  if (source && typeof source === "object" && "code" in source && typeof source.code === "string") {
    return source.code;
  }
  throw new Error(`${example.name} needs a string /App.tsx Sandpack file.`);
}

/** Type-check the exact source sent to Sandpack with local public packages. */
function checkProgram(example: Example) {
  const directory = mkdtempSync(join(tmpdir(), "el-form-sandbox-contract-"));
  try {
    symlinkSync(join(repositoryRoot, "node_modules"), join(directory, "node_modules"), "dir");
    writeFileSync(join(directory, "App.tsx"), sourceOf(example));
    writeFileSync(join(directory, "styles.d.ts"), 'declare module "*.css";\n');
    writeFileSync(
      join(directory, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          strict: true,
          noEmit: true,
          jsx: "react-jsx",
          target: "ES2020",
          module: "ESNext",
          moduleResolution: "Bundler",
          skipLibCheck: true,
        },
        include: ["App.tsx", "styles.d.ts"],
      })
    );
    const result = ts.getPreEmitDiagnostics(
      ts.createProgram([join(directory, "App.tsx"), join(directory, "styles.d.ts")], {
        strict: true,
        noEmit: true,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2020,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
        skipLibCheck: true,
      })
    );
    expect(result.map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))).toEqual([]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Execute only the repository-owned App.tsx strings after TypeScript compiles them. */
function loadApp(example: Example): React.ComponentType {
  const compiled = ts.transpileModule(sourceOf(example), {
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
  const sandboxRequire = (moduleName: string) => moduleName.endsWith(".css") ? {} : requireFromHere(moduleName);
  new Function("require", "exports", "module", compiled.outputText)(sandboxRequire, generatedModule.exports, generatedModule);
  return generatedModule.exports.default as React.ComponentType;
}

describe("Sandpack example contracts", () => {
  it.each(examples)("type-checks the published $name source against public package declarations", example => {
    checkProgram(example);
  }, 30_000);

  it("runs useForm quick start and its submission callback", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    try {
      render(React.createElement(loadApp(examples[0])));
      fireEvent.change(screen.getByLabelText("Email"), { target: { value: "ada@example.test" } });
      fireEvent.change(screen.getByLabelText("Message"), { target: { value: "Hello" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("ada@example.test")));
    } finally {
      alert.mockRestore();
    }
  });

  it("runs live validation with both an error and corrected submission", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    try {
      render(React.createElement(loadApp(examples[1])));
      const email = screen.getByLabelText("Email");
      fireEvent.change(email, { target: { value: "invalid" } });
      await screen.findByText("Please enter a valid email");
      fireEvent.change(email, { target: { value: "ada@example.test" } });
      fireEvent.change(screen.getByLabelText("Password"), { target: { value: "long-enough" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("ada@example.test")));
    } finally {
      alert.mockRestore();
    }
  });

  it("runs field array insertion and preserves both rows for submission", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    try {
      render(React.createElement(loadApp(examples[2])));
      fireEvent.click(screen.getByRole("button", { name: "Add item" }));
      const names = screen.getAllByPlaceholderText("Name");
      fireEvent.change(names[0], { target: { value: "Paper" } });
      fireEvent.change(names[1], { target: { value: "Pens" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit" }));
      await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("Pens")));
    } finally {
      alert.mockRestore();
    }
  });

  it("runs both AutoForm samples through controls and the submit callback", async () => {
    const alert = vi.spyOn(window, "alert").mockImplementation(() => undefined);
    try {
      for (const example of examples.slice(3)) {
        const { unmount } = render(React.createElement(loadApp(example)));
        const labels = example.name === "AutoForm"
          ? { name: "First Name", email: "Email", extra: "Age" }
          : { name: "Full Name", email: "Email", extra: "Role" };
        fireEvent.change(screen.getByLabelText(labels.name), { target: { value: "Ada" } });
        fireEvent.change(screen.getByLabelText(labels.email), { target: { value: "ada@example.test" } });
        if (labels.extra === "Age") {
          fireEvent.change(screen.getByLabelText(labels.extra), { target: { value: "21", valueAsNumber: 21 } });
        } else {
          fireEvent.change(screen.getByLabelText(labels.extra), { target: { value: "designer" } });
        }
        fireEvent.click(screen.getByRole("button", { name: /submit/i }));
        await waitFor(() => expect(alert).toHaveBeenCalledWith(expect.stringContaining("ada@example.test")));
        unmount();
        alert.mockClear();
      }
    } finally {
      alert.mockRestore();
    }
  });
});

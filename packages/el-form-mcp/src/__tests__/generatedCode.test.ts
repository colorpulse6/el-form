// @vitest-environment jsdom

import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldsToJsonSchema, validateFields } from "../fields.js";
import { SCAFFOLD_THEMES, scaffoldForm, type FieldSpec } from "../scaffold.js";
import { checkSchema } from "../schema-check.js";

const requireFromHere = createRequire(import.meta.url);
const repositoryRoot = resolve(import.meta.dirname, "../../../..");
const tsc = join(repositoryRoot, "node_modules", ".bin", "tsc");

afterEach(cleanup);

/** Run the output through the same JSX compiler consumers use, then evaluate it
 * with the workspace's actual public package entry points. */
function loadGeneratedModule(source: string, target = ts.ScriptTarget.ES2020): Record<string, unknown> {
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

function loadGeneratedForm(source: string): React.ComponentType<{ onSubmit: (data: unknown) => void }> {
  return loadGeneratedModule(source).GeneratedForm as React.ComponentType<{ onSubmit: (data: unknown) => void }>;
}

function checkGeneratedProgram(sources: Record<string, string>) {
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

const representativeFields: FieldSpec[] = [
  { name: "fullName", label: "Full name", type: "text" },
  { name: "seats", label: "Seats", type: "number" },
  { name: "plan", label: "Plan", type: "select", options: ["starter", 'Pro {plus}, "quoted"!'] },
  { name: "agree", label: "Accept terms", type: "checkbox" },
];

describe("generated form quality gates", () => {
  it("keeps the representative AutoForm scaffold as an intentional golden output", () => {
    expect(scaffoldForm(representativeFields, "autoform", "dark")).toMatchSnapshot();
  });

  it.each(["autoform", "useform"] as const)("exports a callable schema with %s output", (api) => {
    const generated = loadGeneratedModule(scaffoldForm(representativeFields, api));
    expect(generated.schema).toBe(generated.generatedFormSchema);
    expect((generated.schema as { safeParse: (value: unknown) => { success: boolean } }).safeParse({
      fullName: "Ada Lovelace",
      seats: 4,
      plan: 'Pro {plus}, "quoted"!',
      agree: true,
    }).success).toBe(true);
  });

  it("type-checks AutoForm and useForm output through public source entry points", () => {
    checkGeneratedProgram({
      "generated-autoform.tsx": scaffoldForm(representativeFields, "autoform", "dark"),
      "generated-useform.tsx": scaffoldForm(representativeFields, "useform", "minimal"),
    });
  }, 30_000);

  it.each(["autoform", "useform"] as const)(
    "submits an interacted %s form to the caller without leaking console logging",
    async (api) => {
      const GeneratedForm = loadGeneratedForm(scaffoldForm(representativeFields, api, "minimal"));
      const onSubmit = vi.fn();
      const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
      try {
        render(React.createElement(GeneratedForm, { onSubmit }));

        fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Ada Lovelace" } });
        fireEvent.change(screen.getByLabelText("Seats"), { target: { value: "4", valueAsNumber: 4 } });
        const plan = screen.getByLabelText("Plan");
        expect(plan.textContent).toContain('Pro {plus}, "quoted"!');
        fireEvent.change(plan, { target: { value: 'Pro {plus}, "quoted"!' } });
        fireEvent.click(screen.getByLabelText("Accept terms"));
        fireEvent.click(screen.getByRole("button", { name: /submit/i }));

        await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
        expect(onSubmit).toHaveBeenCalledWith({
          fullName: "Ada Lovelace",
          seats: 4,
          plan: 'Pro {plus}, "quoted"!',
          agree: true,
        });
        expect(errorSpy).not.toHaveBeenCalled();
      } finally {
        errorSpy.mockRestore();
      }
    }
  );

  it.each(["autoform", "useform"] as const)("blocks an invalid %s submission", async (api) => {
    const GeneratedForm = loadGeneratedForm(scaffoldForm(representativeFields, api));
    const onSubmit = vi.fn();
    render(React.createElement(GeneratedForm, { onSubmit }));

    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(screen.getAllByRole("alert").length).toBeGreaterThan(0));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("is deterministic and syntax-safe across reproducible generated field properties", () => {
    let state = 0x5eedc0de;
    const random = () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x1_0000_0000;
    };
    const types: NonNullable<FieldSpec["type"]>[] = [
      "text", "email", "password", "number", "textarea", "checkbox", "select", "date", "url", "tel",
    ];
    const labels = ["Contact", 'Home "phone"', "Plan {alpha}", "Ship-to address", "Ready? yes/no!"];
    const generatedConsumerSources: Record<string, string> = {};

    for (let caseIndex = 0; caseIndex < 48; caseIndex += 1) {
      const fields: FieldSpec[] = Array.from({ length: 1 + Math.floor(random() * 5) }, (_, fieldIndex) => {
        const type = types[Math.floor(random() * types.length)];
        const field: FieldSpec = {
          name: `field${caseIndex}_${fieldIndex}_${type}`,
          label: labels[Math.floor(random() * labels.length)],
          type,
          optional: random() < 0.4,
        };
        if (type === "select") {
          field.options = [
            `choice-${caseIndex}-${fieldIndex}`,
            `Choice {${fieldIndex}}, "odd"!`,
          ];
        }
        return field;
      });
      const validated = validateFields(fields);
      expect(validated.ok, `seed 0x5eedc0de case ${caseIndex}`).toBe(true);
      if (!validated.ok) continue;

      for (const api of ["autoform", "useform"] as const) {
        const theme = SCAFFOLD_THEMES[caseIndex % SCAFFOLD_THEMES.length];
        const first = scaffoldForm(fields, api, theme);
        const second = scaffoldForm(structuredClone(fields), api, theme);
        expect(second).toBe(first);
        if (api === "autoform" && theme !== "default") {
          expect(first).toContain(`theme=${JSON.stringify(theme)}`);
        }
        for (const field of validated.fields) {
          expect(first).toContain(JSON.stringify(field.name));
          expect(first).toContain(JSON.stringify(field.label!));
          for (const option of field.options ?? []) expect(first).toContain(JSON.stringify(option));
        }
        const transpiled = ts.transpileModule(first, {
          compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
          reportDiagnostics: true,
        });
        expect(transpiled.diagnostics?.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error)).toEqual([]);
        generatedConsumerSources[`seed-0x5eedc0de-case-${caseIndex}-${api}.tsx`] = first;
      }
    }

    // One strict compiler invocation keeps the seeded matrix resource-bounded
    // while checking the actual public TypeScript contract of every emitted
    // form, rather than only checking that TSX syntax can transpile.
    expect(Object.keys(generatedConsumerSources)).toHaveLength(96);
    const choices = Array.from({ length: 100 }, (_, index) => `Choice ${index + 1}`);
    const atLimit: FieldSpec[] = Array.from({ length: 99 }, (_, index) => ({
      name: `field${index + 1}`, type: "text",
    }));
    atLimit.push({ name: "choice", type: "select", options: choices });
    const sample = Object.fromEntries(atLimit.map(field => [field.name, field.name === "choice" ? choices[99] : "Filled"]));
    expect(validateFields(atLimit).ok).toBe(true);
    expect(validateFields([...atLimit, { name: "oneTooMany" }]).ok).toBe(false);
    expect(validateFields([{ name: "choice", type: "select", options: [...choices, "One too many"] }]).ok).toBe(false);
    for (const api of ["autoform", "useform"] as const) {
      const code = scaffoldForm(atLimit, api);
      const { schema } = loadGeneratedModule(code) as { schema: { parse(value: unknown): unknown } };
      expect(schema.parse(sample)).toEqual(sample);
      generatedConsumerSources[`100-fields-100-choices-${api}.tsx`] = code;
    }
    checkGeneratedProgram(generatedConsumerSources);
  }, 60_000);

  it.each(["autoform", "useform"] as const)("repairs %s email errors and submits the corrected payload", async (api) => {
    const GeneratedForm = loadGeneratedForm(scaffoldForm([
      { name: "workEmail", label: "Work email", type: "email" },
      { name: "role", label: "Role", type: "select", options: ['Editor {alpha}, "quoted"!', "Reader"] },
    ], api));
    const onSubmit = vi.fn();
    render(React.createElement(GeneratedForm, { onSubmit }));

    const email = screen.getByLabelText("Work email");
    const role = screen.getByLabelText("Role");
    expect(role.textContent).toContain('Editor {alpha}, "quoted"!');
    fireEvent.change(email, { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("true"));
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(email, { target: { value: "ada@example.test" } });
    fireEvent.change(role, { target: { value: "Reader" } });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ workEmail: "ada@example.test", role: "Reader" }));
  });

  it.each(["autoform", "useform"] as const)("counts generated %s passwords by Unicode code point", (api) => {
    const generated = loadGeneratedModule(scaffoldForm([
      { name: "password", label: "Password", type: "password", optional: true },
    ], api));
    const schema = generated.schema as { safeParse: (value: unknown) => { success: boolean } };

    expect(schema.safeParse({ password: "" }).success).toBe(true);
    expect(schema.safeParse({ password: "seven77" }).success).toBe(false);
    expect(schema.safeParse({ password: "eightChars" }).success).toBe(true);
    expect(schema.safeParse({ password: "😀😀😀😀" }).success).toBe(false);
    expect(schema.safeParse({ password: "😀😀😀😀😀😀😀😀" }).success).toBe(true);
  });

  it("keeps Unicode password validation usable when TypeScript downlevels the generated JS", () => {
    const code = scaffoldForm([{ name: "password", type: "password" }], "autoform");
    const { schema } = loadGeneratedModule(code, ts.ScriptTarget.ES5) as {
      schema: { safeParse: (sample: unknown) => { success: boolean } };
    };
    expect(schema.safeParse({ password: "eight123" }).success).toBe(true);
    expect(schema.safeParse({ password: "😀".repeat(4) }).success).toBe(false);
    expect(schema.safeParse({ password: "😀".repeat(8) }).success).toBe(true);
  });

  it("keeps generated Zod and exported JSON Schema decisions aligned for both APIs", () => {
    const fields: FieldSpec[] = [
      { name: "password", label: "Passcode", type: "password" },
      { name: "calendarDate", label: "Calendar date", type: "date" },
      { name: "nickname", label: "Nickname", type: "text", optional: true },
      { name: "seatCount", label: "Seat count", type: "number", optional: true },
      { name: "phone", label: "Phone", type: "tel" },
      { name: "role", label: "Role", type: "select", options: ["reader", "editor"] },
      { name: "email", label: "Email", type: "email" },
      { name: "website", label: "Website", type: "url" },
    ];
    const valid = {
      password: "eightChars",
      calendarDate: "2026-02-28",
      nickname: "",
      phone: "+34 600 123 456",
      role: "editor",
      email: "ada@example.test",
      website: "https://example.test/forms?ready=yes",
    };
    const cases: Array<{ name: string; sample: Record<string, unknown>; expected: boolean }> = [
      { name: "valid values and optional blank text", sample: valid, expected: true },
      { name: "password of seven characters", sample: { ...valid, password: "seven77" }, expected: false },
      { name: "password of four supplementary characters", sample: { ...valid, password: "😀😀😀😀" }, expected: false },
      { name: "password of eight supplementary characters", sample: { ...valid, password: "😀😀😀😀😀😀😀😀" }, expected: true },
      { name: "impossible calendar date", sample: { ...valid, calendarDate: "2026-02-30" }, expected: false },
      { name: "optional numeric value", sample: { ...valid, seatCount: 3 }, expected: true },
      { name: "optional numeric blank normalizes to absence", sample: { ...valid, seatCount: "" }, expected: true },
      { name: "empty telephone", sample: { ...valid, phone: "" }, expected: false },
      { name: "non-enum role", sample: { ...valid, role: "owner" }, expected: false },
      { name: "invalid email", sample: { ...valid, email: "not-an-email" }, expected: false },
      { name: "invalid URL", sample: { ...valid, website: "not a url" }, expected: false },
    ];

    for (const api of ["autoform", "useform"] as const) {
      const generated = loadGeneratedModule(scaffoldForm(fields, api, "card"));
      const schema = generated.schema as { safeParse: (value: unknown) => { success: boolean } };
      for (const matrixCase of cases) {
        const zodAccepted = schema.safeParse(matrixCase.sample).success;
        const jsonAccepted = checkSchema(fieldsToJsonSchema(fields), matrixCase.sample).valid;
        expect({ api, case: matrixCase.name, zodAccepted, jsonAccepted }).toEqual({
          api,
          case: matrixCase.name,
          zodAccepted: matrixCase.expected,
          jsonAccepted: matrixCase.expected,
        });
      }
    }
  });
});

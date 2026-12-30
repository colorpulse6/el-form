// @vitest-environment jsdom

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldsToJsonSchema, validateFields, type FieldSpec } from "../fields.js";
import { scaffoldForm } from "../scaffold.js";
import { scaffoldVerification } from "../scaffold-verification.js";
import { checkSchema } from "../schema-check.js";
import { checkGeneratedProgram, loadGeneratedModule, runEmittedConsumers } from "./consumer.js";

const apis = ["autoform", "useform"] as const;

type Schema = { safeParse(value: unknown): { success: boolean; error?: { issues: Array<{ message: string }> } } };
const zodSchema = (fields: FieldSpec[], zodModule: string) =>
  loadGeneratedModule(scaffoldForm(fields, "useform"), undefined, zodModule).schema as Schema;

const order: FieldSpec[] = [
  { name: "reference", type: "text", maxLength: 12 },
  { name: "billing", type: "object", label: "Billing address", fields: [
    { name: "city" },
    { name: "zip", type: "number", integer: true, min: 1000, max: 99999 },
    { name: "contact", type: "object", fields: [{ name: "email", type: "email" }, { name: "phone", type: "tel", optional: true }] },
  ] },
  { name: "lines", type: "array", minItems: 2, maxItems: 5, fields: [
    { name: "id", type: "number", integer: true, min: 1 },
    { name: "sku", minLength: 3 },
    { name: "size", type: "select", options: ["S", "M"] },
    { name: "gift", type: "checkbox" },
    { name: "box", type: "object", fields: [{ name: "width", type: "number", min: 0.5 }, { name: "packed", type: "date", optional: true }] },
  ] },
];

// Same label twice, colliding variable names, and "$" next to a template path.
const awkward: FieldSpec[] = [
  { name: "a", type: "object", label: "Submit", fields: [{ name: "b", type: "array", label: "Rows", fields: [{ name: "$cost$", type: "number", optional: true, max: 2 }] }] },
  { name: "aB", type: "array", label: "Rows", fields: [{ name: "note", type: "textarea" }, { name: "rowKey" }, { name: "id" }] },
  { name: "aC", type: "array", label: "Rows", maxItems: 1, fields: [{ name: "note", type: "text", optional: true, maxLength: 4 }] },
];

afterEach(cleanup);

describe("nested and constrained forms", () => {
  it("emits components and tests that compile and pass for a consumer", () => {
    runEmittedConsumers([order, awkward].flatMap(fields => apis.map(api => ({
      moduleSource: scaffoldForm(fields, api),
      testSource: scaffoldVerification(fields, api).testSource,
    }))));
  }, 90_000);

  it("samples nested values, one row per required row, and the first broken rule", () => {
    const { validSample, invalidSample } = scaffoldVerification(order, "useform");
    expect(validSample).toMatchObject({
      reference: "Ada Lovelace",
      billing: { zip: 1000, contact: { email: "ada@example.test" } },
      lines: [{ id: 3, sku: "Ada Lovelace", box: { width: 3 } }, { id: 3 }],
    });
    expect((validSample.lines as unknown[]).length).toBe(2);
    expect(invalidSample).toEqual({ ...validSample, reference: "longaaaaaaaaa" });
  });

  it.each(["zod/v3", "zod/v4"])("applies each rule at the same boundary in %s and JSON Schema", (zodModule) => {
    const row = (name: string) => ({ name });
    const cases: Array<{ field: FieldSpec; accept: unknown[]; reject: unknown[] }> = [
      { field: { name: "x", type: "number", min: 2, max: 4 }, accept: [2, 2.5, 4], reject: [1.99, 4.01, "3"] },
      { field: { name: "x", type: "number", integer: true }, accept: [-1, 0, 7], reject: [0.5] },
      { field: { name: "x", type: "number", min: 1, optional: true }, accept: [undefined, "", 1], reject: [0] },
      { field: { name: "x", minLength: 2, maxLength: 3 }, accept: ["ab", "😀😀😀"], reject: ["", "a", "😀", "abcd"] },
      { field: { name: "x", minLength: 2, optional: true }, accept: [undefined, "", "ab"], reject: ["a"] },
      { field: { name: "x", type: "password", maxLength: 10 }, accept: ["eightchr", "tenletters"], reject: ["seven77", "elevenchars"] },
      { field: { name: "x", type: "password", minLength: 1 }, accept: ["a"], reject: [""] },
      { field: { name: "x", type: "array", minItems: 1, maxItems: 2, fields: [row("a")] }, accept: [[{ a: "1" }], [{ a: "1" }, { a: "2" }]], reject: [[], [{ a: "" }], [{}], [{ a: "1" }, { a: "2" }, { a: "3" }], undefined] },
      { field: { name: "x", type: "array", fields: [row("a")] }, accept: [[]], reject: [{}] },
      { field: { name: "x", type: "object", fields: [row("a")] }, accept: [{ a: "1" }], reject: [{}, { a: "" }, undefined] },
    ];
    for (const { field, accept, reject } of cases) {
      const zod = zodSchema([field], zodModule);
      const json = fieldsToJsonSchema([field]);
      for (const [values, expected] of [[accept, true], [reject, false]] as const) {
        for (const value of values) {
          const sample = value === undefined ? {} : { x: value };
          expect({ field, value, zod: zod.safeParse(sample).success, json: checkSchema(json, sample).valid })
            .toEqual({ field, value, zod: expected, json: expected });
        }
      }
    }
  });

  it("adds, removes and limits rows in the useForm output", async () => {
    const { GeneratedForm } = loadGeneratedModule(scaffoldForm([
      { name: "lines", label: "Line", type: "array", minItems: 1, maxItems: 2, fields: [{ name: "sku" }] },
    ], "useform")) as { GeneratedForm: React.ComponentType<{ onSubmit: (value: unknown) => void }> };
    const onSubmit = vi.fn();
    render(React.createElement(GeneratedForm, { onSubmit }));
    const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
    const skus = () => screen.queryAllByLabelText<HTMLInputElement>("Sku");

    fireEvent.change(skus()[0], { target: { value: "first" } });
    fireEvent.click(button("Add Line"));
    fireEvent.change(skus()[1], { target: { value: "second" } });
    expect(button("Add Line").disabled).toBe(true);
    fireEvent.click(button("Remove Line 1"));
    expect(skus().map(input => input.value)).toEqual(["second"]);

    fireEvent.click(button("Remove Line 1"));
    fireEvent.click(button("Submit"));
    const alert = await screen.findByText("Line needs at least 1 row");
    expect(screen.getByRole("group", { name: "Line" }).getAttribute("aria-describedby")).toBe(alert.id);
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(button("Add Line"));
    fireEvent.change(skus()[0], { target: { value: "third" } });
    fireEvent.click(button("Submit"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ lines: [{ sku: "third" }] }));
  });

  it.each(["zod/v3", "zod/v4"])("names the field and the limit in %s rule messages", (zodModule) => {
    const messages = (field: FieldSpec, value: unknown) =>
      zodSchema([field], zodModule).safeParse({ [field.name]: value }).error?.issues.map(issue => issue.message);
    expect(messages({ name: "seats", type: "number", min: 1 }, 0)).toEqual(["Seats must be at least 1"]);
    expect(messages({ name: "seats", type: "number", integer: true }, 1.5)).toEqual(["Seats must be a whole number"]);
    expect(messages({ name: "code", minLength: 3, optional: true }, "ab")).toEqual(["Code must be at least 3 characters"]);
    expect(messages({ name: "seats", type: "number", max: 2, optional: true }, 3)).toEqual(["Seats must be at most 2"]);
    expect(messages({ name: "work", type: "email", optional: true }, "ada")).toEqual(["Enter a valid email"]);
    expect(messages({ name: "site", type: "url", optional: true }, "ada")).toEqual(["Enter a valid URL"]);
    expect(messages({ name: "due", type: "date", optional: true }, "2026-02-30")).toEqual(["Enter a valid calendar date"]);
    expect(messages({ name: "lines", type: "array", minItems: 1, fields: [{ name: "sku" }] }, [])).toEqual(["Lines needs at least 1 row"]);
  });

  it("type-checks seeded nested forms and keeps both schemas agreed on their samples", () => {
    let state = 0x0badcafe;
    const random = () => (state = (state * 1664525 + 1013904223) >>> 0) / 0x1_0000_0000;
    const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
    const scalar = (name: string): FieldSpec => {
      const type = pick(["text", "email", "password", "number", "textarea", "checkbox", "select", "date", "url", "tel"] as const);
      const field: FieldSpec = { name, type, ...(random() < 0.3 && { optional: true }) };
      if (type === "select") field.options = ["one", 'Two "quoted" {x}'];
      if (type === "number" && random() < 0.7) Object.assign(field, { min: Math.floor(random() * 20) - 10, integer: random() < 0.5 });
      if (type === "number" && random() < 0.5) field.max = (field.min ?? 0) + Math.floor(random() * 5);
      if (["text", "textarea", "tel", "password"].includes(type) && random() < 0.6) {
        field.minLength = 1 + Math.floor(random() * 20);
        if (random() < 0.5) field.maxLength = field.minLength + Math.floor(random() * 5);
      }
      return field;
    };
    const list = (prefix: string, depth: number, inRow: boolean): FieldSpec[] =>
      Array.from({ length: 1 + Math.floor(random() * 3) }, (_, index) => {
        const name = `${prefix}${index}`;
        const kind = random();
        if (depth < 3 && kind < 0.25) return { name, type: "object", fields: list(name + "o", depth + 1, inRow) };
        if (depth < 3 && !inRow && kind < 0.5) {
          const minItems = Math.floor(random() * 3);
          return { name, type: "array", ...(minItems && { minItems }), fields: list(name + "r", depth + 1, true) };
        }
        return scalar(name);
      });

    const sources: Record<string, string> = {};
    for (let index = 0; index < 30; index += 1) {
      const fields = list("f", 0, false);
      const checked = validateFields(fields);
      expect(checked, JSON.stringify(fields)).toMatchObject({ ok: true });
      const json = fieldsToJsonSchema(fields);
      for (const api of apis) {
        const code = scaffoldForm(fields, api);
        expect(scaffoldForm(structuredClone(fields), api)).toBe(code);
        sources[`nested-${index}-${api}.tsx`] = code;
        const zod = loadGeneratedModule(code).schema as Schema;
        const { validSample, invalidSample } = scaffoldVerification(fields, api);
        expect(zod.safeParse(validSample).success, JSON.stringify({ fields, validSample })).toBe(true);
        expect(checkSchema(json, validSample).issues, JSON.stringify(fields)).toEqual([]);
        // An empty optional-looking control ("") is a UI state for a required number or date.
        if (invalidSample) {
          expect(zod.safeParse(invalidSample).success, JSON.stringify({ fields, invalidSample })).toBe(false);
          expect(checkSchema(json, invalidSample).valid, JSON.stringify({ fields, invalidSample })).toBe(false);
        }
      }
    }
    checkGeneratedProgram(sources);
  }, 90_000);
});

describe("nested field descriptions", () => {
  const child: FieldSpec[] = [{ name: "sku" }];
  const wrap = (levels: number): FieldSpec => levels === 0 ? { name: "leaf" } : { name: "group", type: "object", fields: [wrap(levels - 1)] };

  it.each<[string, unknown[], Array<string | number>, string]>([
    ["min on text", [{ name: "a", min: 2 }], [0, "min"], "Use minLength to limit the text."],
    ["min on an array", [{ name: "a", type: "array", fields: child, min: 1 }], [0, "min"], "Use minItems to limit the rows."],
    ["length on a number", [{ name: "a", type: "number", minLength: 1 }], [0, "minLength"], "minLength applies to: text, textarea, password, tel."],
    ["a non-finite limit", [{ name: "a", type: "number", min: Infinity }], [0, "min"], "Use a plain number such as 1 or 99.5."],
    ["min above max", [{ name: "a", type: "number", min: 3, max: 2 }], [0, "max"], "Make max equal to or greater than min, with a whole number between them when integer is true."],
    ["no whole number in range", [{ name: "a", type: "number", min: 1.2, max: 1.8, integer: true }], [0, "max"], "Make max equal to or greater than min, with a whole number between them when integer is true."],
    ["a password shorter than its default", [{ name: "a", type: "password", maxLength: 6 }], [0, "maxLength"], "A password needs 8 characters by default. Raise maxLength or set minLength."],
    ["fewer rows than required", [{ name: "a", type: "array", fields: child, minItems: 3, maxItems: 2 }], [0, "maxItems"], "Raise maxItems or lower minItems."],
    ["an array without fields", [{ name: "a", type: "array" }], [0, "fields"], 'Pass the fields of one row, for example fields: [{ name: "sku" }].'],
    ["fields on text", [{ name: "a", fields: child }], [0, "fields"], "Remove fields or set type to object or array."],
    ["an optional object", [{ name: "a", type: "object", optional: true, fields: child }], [0, "optional"], "Mark the fields inside the object as optional."],
    ["an array inside a row's object", [{ name: "a", type: "array", fields: [{ name: "b", type: "object", fields: [{ name: "c", type: "array", fields: child }] }] }], [0, "fields", 0, "fields", 0, "type"], "Generate the inner list as its own form, or see the field-arrays topic."],
    ["a row field called value", [{ name: "a", type: "array", fields: [{ name: "value" }] }], [0, "fields", 0, "name"], "Use a more specific name such as amount."],
    ["a name that paths read as an index", [{ name: "a", type: "object", fields: [{ name: "Infinity" }] }], [0, "fields", 0, "name"], "Use camelCase such as email or deliveryDate. Avoid dots, brackets, Object.prototype names, and form. Use an object field for nested values."],
    ["a duplicate in one list", [{ name: "a", type: "object", fields: [...child, ...child] }], [0, "fields", 1, "name"], "Give every field in the same list a unique name."],
    ["four levels", [wrap(4)], [0, "fields", 0, "fields", 0, "fields", 0, "type"], "Move these fields up a level."],
    ["more than 100 fields in total", [{ name: "a", type: "object", fields: Array.from({ length: 100 }, (_, index) => ({ name: `f${index}` })) }], [], "Split the form into smaller parts."],
  ])("rejects %s at its path", (_name, fields, path, suggestion) => {
    const result = validateFields(fields);
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.issues.map(({ path, suggestion }) => ({ path, suggestion }))).toEqual([{ path, suggestion }]);
  });

  it("accepts three levels, repeated names in separate lists, and an object field called value", () => {
    expect(validateFields([wrap(3)]).ok).toBe(true);
    expect(validateFields([
      { name: "home", type: "object", fields: [{ name: "city" }, { name: "value" }] },
      { name: "work", type: "object", fields: [{ name: "city" }] },
    ]).ok).toBe(true);
  });
});

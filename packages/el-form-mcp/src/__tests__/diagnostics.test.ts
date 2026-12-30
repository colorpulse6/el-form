import { describe, expect, it } from "vitest";
import { z as zod3 } from "zod/v3";
import { z as zod4 } from "zod/v4";
import { explainErrors } from "../diagnostics.js";

describe("explainErrors", () => {
  it("uses the same array indices for bracket and dotted El Form paths", () => {
    const message = "Enter a positive quantity";
    const expected = { path: ["orders", 0, "items", 1, "quantity"], message };
    const key = "orders[0].items[1].quantity";
    expect(explainErrors({ errors: { [key]: message } }).issues).toMatchObject([expected]);
    expect(explainErrors({ issues: [{ path: key, message }] }).issues).toMatchObject([expected]);
    expect(explainErrors({ issues: [{ path: ["orders", "0"], message }] }).issues[0].path).toEqual(["orders", "0"]);
  });

  it("normalizes El Form flat error paths without exposing values", () => {
    expect(explainErrors({ errors: { form: "Save failed", "items.0.name": "Required" } })).toEqual({
      ok: true,
      issues: [
        expect.objectContaining({ path: [], message: "Save failed" }),
        expect.objectContaining({ path: ["items", 0, "name"], message: "Required" }),
      ],
    });
  });

  it("keeps structured messages and supplied repair guidance", () => {
    expect(explainErrors({
      issues: [{ path: ["email"], code: "format", message: "Use a work address", suggestion: "Enter a company email." }],
    })).toEqual({ ok: true, issues: [{ path: ["email"], code: "format", message: "Use a work address", suggestion: "Enter a company email." }] });
  });

  it("rejects malformed and ambiguous input", () => {
    expect(explainErrors({})).toMatchObject({ ok: false, issues: [{ code: "invalid_input" }] });
    expect(explainErrors({ errors: { email: 4 } })).toMatchObject({ ok: false, issues: [{ code: "invalid_input" }] });
    expect(explainErrors({ errors: {}, issues: [] })).toMatchObject({ ok: false, issues: [{ code: "invalid_input" }] });
  });
});

describe.each([["Zod 3", zod3], ["Zod 4", zod4]] as const)("repair advice for %s issues", (version, zod) => {
  // The two majors share this builder surface. Only their issue objects differ.
  const z = zod as typeof zod3;
  const advice = (schema: { safeParse(value: unknown): { success: boolean; error?: { issues: unknown[] } } }, value: unknown) => {
    const { error } = schema.safeParse(value);
    // Issues reach the tool as JSON.
    const issues = JSON.parse(JSON.stringify(error!.issues)) as unknown[];
    return explainErrors({ issues }).issues.map(issue => issue.suggestion);
  };

  it.each<[string, (zod: typeof zod3) => { safeParse(value: unknown): any }, unknown, string]>([
    ["an empty required string", z => z.object({ a: z.string().min(1) }), { a: "" }, "Enter a value for the a field."],
    ["a short string", z => z.object({ a: z.string().min(3) }), { a: "x" }, "Use at least 3 characters for the a field."],
    ["a long string", z => z.object({ a: z.string().max(1) }), { a: "xx" }, "Use at most 1 character for the a field."],
    ["a small number", z => z.object({ a: z.number().min(1) }), { a: 0 }, "Use a value of at least 1 for the a field."],
    ["an exclusive limit", z => z.object({ a: z.number().lt(5) }), { a: 5 }, "Use a value less than 5 for the a field."],
    ["too few rows", z => z.object({ a: z.array(z.string()).min(2) }), { a: [] }, "Provide at least 2 items in the a field."],
    ["an exact row count", z => z.object({ a: z.array(z.string()).length(1) }), { a: [] }, "Provide exactly 1 item in the a field."],
    ["text for a number", z => z.object({ a: z.number() }), { a: "4" }, "Pass a number for the a field, not text. A number input registered with El Form does this for you."],
    ["a missing nested value", z => z.object({ a: z.array(z.object({ b: z.string() })) }), { a: [{}] }, "Provide a value for the a.0.b field of type string. Check that its default value and registered name match the schema."],
    ["a fraction", z => z.object({ a: z.number().int() }), { a: 1.5 }, "Use a whole number for the a field."],
    ["an email", z => z.object({ a: z.string().email() }), { a: "x" }, "For the a field, enter a valid email address, such as ada@example.com."],
    ["a regex", z => z.object({ a: z.string().regex(/^z/) }), { a: "x" }, "Match the schema's pattern for the a field."],
    ["an enum", z => z.object({ a: z.enum(["x", "y"]) }), { a: "q" }, 'Use one of these values for the a field: "x", "y".'],
    ["a literal", z => z.object({ a: z.literal(true) }), { a: false }, "Use one of these values for the a field: true."],
    ["an unknown key", z => z.object({ a: z.string() }).strict(), { a: "x", b: 1 }, 'Remove "b" from the form, or define it in the schema.'],
    ["a step", z => z.object({ a: z.number().multipleOf(5) }), { a: 3 }, "Use a multiple of 5 for the a field."],
    ["a custom rule", z => z.object({ a: z.string().refine(() => false, "No") }), { a: "x" }, "Satisfy the custom rule described in the message for the a field. JSON Schema checks do not include custom rules, so rerun the Zod schema."],
  ])(`explains %s (${version})`, (_name, build, value, expected) => {
    expect(advice(build(z), value)).toEqual([expected]);
  });
});

describe("incomplete issue details", () => {
  it("falls back to general advice instead of printing missing details", () => {
    const issues = ["too_small", "too_big", "invalid_type", "invalid_format", "not_multiple_of", "made_up"]
      .map(code => ({ path: ["a"], code, message: "Bad", minimum: {}, divisor: null, format: 4 }));
    for (const { suggestion } of explainErrors({ issues }).issues) expect(suggestion).toBe("Correct the a field and try validation again.");
  });
});

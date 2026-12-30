import { describe, expect, expectTypeOf, it } from "vitest";
import type { AutoFormTheme } from "el-form-react-components";
import {
  fieldSpecInputSchema,
  fieldsToJsonSchema,
  scaffoldForm,
  SCAFFOLD_THEMES,
  validateFields,
} from "../scaffold.js";

const fields = [
  { name: "email", type: "email" as const },
  { name: "role", type: "select" as const, options: ["admin", "user"] },
  { name: "bio", type: "textarea" as const, optional: true },
];

describe("field specification", () => {
  it("publishes a machine-readable input schema", () => {
    expect(fieldSpecInputSchema).toMatchObject({ type: "array", minItems: 1 });
    expect(fieldSpecInputSchema.items.properties.type.enum).toContain("tel");
  });

  it("normalizes valid declarative fields", () => {
    expect(validateFields([{ name: "firstName", label: " First name ", type: "text" }])).toEqual({
      ok: true,
      fields: [{ name: "firstName", label: "First name", type: "text" }],
    });
  });

  it("returns path-addressable guidance for unsafe field specs", () => {
    const result = validateFields([
      { name: "__proto__", type: "select", options: ["same", "same"] },
      { name: "__proto__", type: "email", options: ["not allowed"] },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues).toEqual(expect.arrayContaining([
        expect.objectContaining({ path: [0, "options", 1], code: "invalid_option" }),
        expect.objectContaining({ path: [1, "name"], code: "invalid_name" }),
        expect.objectContaining({ path: [1, "options"], code: "invalid_option" }),
      ]));
    }
  });

  it("rejects inherited and form-reserved keys", () => {
    const result = validateFields([
      { name: "__proto__", type: "text" },
      { name: "toString", type: "text" },
      { name: "form", type: "text" },
    ]);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((entry) => entry.path)).toEqual([
        [0, "name"], [1, "name"], [2, "name"],
      ]);
    }
  });

  it("uses the wire limits and Unicode length rules for direct generation", () => {
    expect(validateFields([{ name: "seat", extra: true }]).ok).toBe(false);
    expect(validateFields([{ name: "prototype" }]).ok).toBe(false);
    expect(validateFields([{ name: "seat", label: "🌱".repeat(120) }]).ok).toBe(true);
    const options = Array.from({ length: 101 }, (_, index) => String(index));
    expect(validateFields([{ name: "seat", type: "select", options }]).ok).toBe(false);
  });

  it("makes equivalent JSON Schema including required values and formats", () => {
    expect(fieldsToJsonSchema([
      { name: "email", type: "email" },
      { name: "deliveryDate", type: "date", optional: true },
      { name: "role", type: "select", options: ["admin", "user"] },
    ])).toEqual({
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        email: { type: "string", minLength: 1, format: "email", title: "Email" },
        deliveryDate: {
          anyOf: [{ type: "string", maxLength: 0 }, { type: "string", format: "date" }],
          title: "Delivery Date",
        },
        role: { type: "string", enum: ["admin", "user"], title: "Role" },
      },
      required: ["email", "role"],
      $comment: "Generated Zod object schemas strip unknown keys on parse.",
    });
  });
});

describe("scaffoldForm", () => {
  it.each(SCAFFOLD_THEMES)("generates the %s AutoForm preset", theme => {
    expectTypeOf<(typeof SCAFFOLD_THEMES)[number]>().toEqualTypeOf<AutoFormTheme>();
    const code = scaffoldForm(fields, "autoform", theme);
    if (theme === "default") expect(code).not.toContain("      theme=");
    else expect(code).toContain(`theme="${theme}"`);
    expect(code).toContain('import "el-form-react-components/styles.css"');
  });

  it("generates an AutoForm with an exported schema and explicit save callback", () => {
    const code = scaffoldForm(fields, "autoform", "dark");
    expect(code).toContain('import { AutoForm } from "el-form-react-components"');
    expect(code).toContain('import "el-form-react-components/styles.css"');
    expect(code).toContain("export const generatedFormSchema = z.object({");
    expect(code).toContain("export { generatedFormSchema as schema };");
    expect(code).toContain('"role": z.enum(["admin", "user"] as const)');
    expect(code).toContain("onSubmit: (data: z.output<typeof generatedFormSchema>)");
    expect(code).toContain('options: [{"value":"admin","label":"admin"},{"value":"user","label":"user"}]');
    expect(code).toContain('theme="dark"');
    expect(code).toContain("      noValidate");
    expect(code).not.toContain("Bio is required");
    expect(code).not.toContain("console.log");
  });

  it("generates an accessible useForm form that handles special label and option text safely", () => {
    const code = scaffoldForm([
      { name: "contactName", label: 'Name "required"' },
      { name: "role", type: "select", options: ['owner <admin>', "member & editor"] },
      { name: "age", type: "number", optional: true },
    ], "useform");
    expect(code).toContain('import { useId } from "react"');
    expect(code).toContain("schema: generatedFormSchema");
    expect(code).toContain('htmlFor={formId + "-contactName"}');
    expect(code).toContain('role="alert"');
    expect(code).toContain('value={"owner <admin>"}');
    expect(code).toContain('>{"owner <admin>"}</option>');
    expect(code).toContain('"age": undefined');
    expect(code).not.toContain("console.log");
  });

  it("normalizes optional native control empties and keeps calendar validation strict", () => {
    const code = scaffoldForm([
      { name: "password", type: "password", optional: true },
      { name: "deliveryDate", type: "date", optional: true },
      { name: "telephone", type: "tel", optional: true },
      { name: "count", type: "number", optional: true },
      { name: "choice", type: "select", optional: true, options: ["a", "b"] },
    ], "useform");
    expect(code).toContain('const isCalendarDate = (value: string) => {');
    expect(code).toContain('day.toISOString().slice(0, 10) === value');
    expect(code).toContain('z.string().refine(value => value === "" || isCalendarDate(value), "Enter a valid calendar date")');
    expect(code).toContain('z.string().refine(value => value === "" || Array.from(value).length >= 8, "Password must be at least 8 characters").transform(value => value === "" ? undefined : value).optional()');
    expect(code).toContain('<option value="">Select an option</option>');
    expect(code).toContain('"choice": undefined');
  });

  it("rejects invalid fields instead of emitting code", () => {
    expect(() => scaffoldForm([{ name: "bad.name" }])).toThrow("safe, unreserved field key without dots");
  });
});

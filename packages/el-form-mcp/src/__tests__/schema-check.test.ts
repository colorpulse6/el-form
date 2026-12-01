import { describe, expect, it } from "vitest";
import { checkSchema, issuesFromAjv } from "../schema-check.js";

describe("checkSchema", () => {
  const orderSchema = {
    type: "object",
    additionalProperties: false,
    required: ["email", "items"],
    properties: {
      email: { type: "string", format: "email" },
      items: {
        type: "array",
        items: {
          type: "object",
          required: ["name"],
          properties: { name: { type: "string", minLength: 1 } },
        },
      },
    },
  };

  it.each([
    ["minimum", 0, -1, 0, "at least 0"],
    ["exclusiveMinimum", 0, 0, 0.5, "greater than 0"],
    ["maximum", -2, -1, -2, "at most -2"],
    ["exclusiveMaximum", -2, -2, -2.5, "less than -2"],
    ["multipleOf", 0.5, 1.2, 1.5, "a multiple of 0.5"],
  ] as const)("explains how to repair a %s failure with the exact limit", (rule, limit, invalid, valid, hint) => {
    const schema = { type: "object", properties: { amount: { type: "number", [rule]: limit } } };
    const rejection = checkSchema(schema, { amount: invalid });
    expect(rejection.issues).toEqual([expect.objectContaining({
      path: ["amount"], code: rule, suggestion: expect.stringContaining(hint),
    })]);
    expect(checkSchema(schema, { amount: valid }).valid).toBe(true);
  });

  it("checks a Draft 2020-12 sample and preserves nested paths", () => {
    const result = checkSchema(orderSchema, { email: "wrong", items: [{}], extra: true });
    expect(result).toMatchObject({ valid: false, stage: "sample" });
    expect(result.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: ["email"], code: "format" }),
      expect.objectContaining({ path: ["items", 0, "name"], code: "required" }),
      expect.objectContaining({ path: ["extra"], code: "additionalProperties" }),
    ]));
  });

  it("supports false and null samples rather than treating them as absent", () => {
    expect(checkSchema({ type: "boolean" }, false)).toEqual({ valid: true, stage: "sample", issues: [] });
    expect(checkSchema({ type: "null" }, null)).toEqual({ valid: true, stage: "sample", issues: [] });
  });

  it("supports Draft-07 and local refs", () => {
    const result = checkSchema({
      $schema: "http://json-schema.org/draft-07/schema#",
      $defs: { code: { type: "string", pattern: "^[A-Z]+$" } },
      type: "object",
      properties: { code: { $ref: "#/$defs/code" } },
    }, { code: "lower" });
    expect(result.issues).toEqual([expect.objectContaining({ path: ["code"], code: "pattern" })]);
  });

  it("reports schema, dialect, and local-ref failures safely", () => {
    expect(checkSchema({ type: 3 })).toMatchObject({ valid: false, stage: "schema", issues: expect.arrayContaining([expect.objectContaining({ path: ["type"] })]) });
    expect(checkSchema({ $schema: "https://example.invalid/schema" })).toMatchObject({ valid: false, stage: "schema", issues: [{ code: "unsupported_dialect" }] });
    expect(checkSchema({ $ref: "https://example.invalid/schema" })).toMatchObject({ valid: false, stage: "schema", issues: [{ code: "unresolved_reference" }] });
  });

  it("locates malformed keywords within the schema and accepts common dialect URI spellings", () => {
    const bad = checkSchema({ type: "object", properties: { seats: { minLength: -1 } } });
    expect(bad).toMatchObject({ valid: false, stage: "schema" });
    expect(bad.issues).toEqual(expect.arrayContaining([
      expect.objectContaining({ path: ["properties", "seats", "minLength"] }),
    ]));
    for (const dialect of ["https://json-schema.org/draft-07/schema", "https://json-schema.org/draft/2020-12/schema#"]) {
      expect(checkSchema({ $schema: dialect, type: "number" }, 0))
        .toEqual({ valid: true, stage: "sample", issues: [] });
    }
  });

  it("checks schema-only calls without retaining earlier schemas", () => {
    expect(checkSchema(orderSchema)).toEqual({ valid: true, stage: "schema", issues: [] });
    expect(checkSchema({ type: "string" }, 1)).toMatchObject({ valid: false, stage: "sample", issues: [{ code: "type" }] });
  });

  it("makes Ajv argument diagnostics value-free for MCP callers", () => {
    const result = issuesFromAjv([{
      instancePath: "/profile~1name",
      schemaPath: "#/properties/profile~1name/type",
      keyword: "type",
      params: { type: "string" },
      message: "must be string",
    }]);
    expect(result).toEqual([expect.objectContaining({ path: ["profile/name"], code: "type" })]);
  });

  it("preserves numeric object keys while using numbers for array indices", () => {
    const objectResult = checkSchema({
      type: "object",
      properties: { "2026": { type: "string" } },
    }, { "2026": 2 });
    const arrayResult = checkSchema({ type: "array", items: { type: "string" } }, [2]);
    expect(objectResult.issues[0]?.path).toEqual(["2026"]);
    expect(arrayResult.issues[0]?.path).toEqual([0]);
  });

  it("rejects unknown schema vocabulary and async validation at schema stage", () => {
    expect(checkSchema({ type: "string", unrecognisedRule: true })).toMatchObject({
      valid: false, stage: "schema", issues: [{ code: "invalid_schema" }],
    });
    expect(checkSchema({ type: "string", format: "not-a-real-format" })).toMatchObject({
      valid: false, stage: "schema", issues: [{ code: "invalid_schema" }],
    });
    expect(checkSchema({ $async: true, type: "string" })).toMatchObject({
      valid: false, stage: "schema", issues: [{ code: "unsupported_async_schema" }],
    });
  });

  it("accepts valid Draft 2020-12 unions, tuples, and standalone required", () => {
    expect(checkSchema({
      type: "object",
      required: ["state"],
      properties: {
        state: { type: ["string", "null"] },
        pair: { type: "array", prefixItems: [{ type: "string" }, { type: "number" }] },
      },
    }, { state: null, pair: ["first", 2] })).toEqual({ valid: true, stage: "sample", issues: [] });
  });

  it("does not mistake data in a JSON Schema annotation for async configuration", () => {
    expect(checkSchema({ const: { $async: true } }, { $async: true })).toEqual({
      valid: true, stage: "sample", issues: [],
    });
  });
});

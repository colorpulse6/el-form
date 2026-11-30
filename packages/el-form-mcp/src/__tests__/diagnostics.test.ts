import { describe, expect, it } from "vitest";
import { explainErrors } from "../diagnostics.js";

describe("explainErrors", () => {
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

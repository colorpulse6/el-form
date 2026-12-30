// @vitest-environment jsdom

import { describe, expect, it } from "vitest";
import type { FieldSpec } from "../fields.js";
import { scaffoldForm } from "../scaffold.js";
import { scaffoldVerification } from "../scaffold-verification.js";
import { runEmittedConsumers } from "./consumer.js";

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
    runEmittedConsumers([{ moduleSource: moduleSource, testSource: result.testSource }]);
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
    runEmittedConsumers([{ moduleSource: scaffoldForm(fields, "useform"), testSource: result.testSource }]);
  }, 60_000);
});

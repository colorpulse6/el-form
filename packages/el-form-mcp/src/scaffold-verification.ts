import { humanize, validateFields, type FieldSpec } from "./fields.js";
import type { ScaffoldApi } from "./scaffold.js";

export interface ScaffoldVerification {
  /** Filename for the generated component source. */
  moduleFileName: "GeneratedForm.tsx";
  /** Filename for the runnable consumer test source. */
  testFileName: "GeneratedForm.test.tsx";
  /** A strict Testing Library/Vitest consumer test for that component. */
  testSource: string;
  /** A portable, valid sample used for the callback assertion. */
  validSample: Record<string, unknown>;
  /** Present when a rendered control has a meaningful, reachable invalid input. */
  invalidSample?: Record<string, unknown>;
}

function validValue(field: FieldSpec): unknown {
  switch (field.type) {
    case "email": return "ada@example.test";
    case "password": return "eightChars";
    case "number": return 3;
    case "checkbox": return true;
    // Exercise a real selection change when more than one choice is present.
    case "select": return field.options![1] ?? field.options![0];
    case "date": return "2026-02-28";
    case "url": return "https://example.test/forms";
    case "tel": return "+34 600 123 456";
    case "textarea": return "A concise generated form note.";
    default: return "Ada Lovelace";
  }
}

function invalidValue(field: FieldSpec, api: ScaffoldApi): string | undefined {
  // Empty optional controls are accepted as undefined. Only constrained types
  // have a reachable non-empty invalid state worth testing.
  if (field.optional) {
    switch (field.type) {
      case "email": return "not-an-email";
      case "password": return "seven77";
      case "url": return "not a url";
      default: return undefined;
    }
  }
  switch (field.type) {
    case "email": return "not-an-email";
    case "password": return "seven77";
    case "number": return "";
    // The native date input clears unreachable calendar dates. Test the
    // reachable empty state instead of relying on browser coercion.
    case "date": return "";
    // AutoForm renders an empty placeholder option. The native useForm
    // scaffold deliberately does not for a required select, so do not fake a
    // choice that its control cannot make.
    case "select": return api === "autoform" ? "" : undefined;
    case "url": return "not a url";
    case "text":
    case "textarea":
    case "tel": return "";
    // A generated required checkbox accepts either boolean. It has no
    // rejecting value without an application-specific consent refinement.
    case "checkbox": return undefined;
    default: return undefined;
  }
}

function actionFor(field: FieldSpec, value: unknown): string {
  const control = `control(${JSON.stringify(field.name)})`;
  if (field.type === "checkbox") {
    return `if (!(${control} as HTMLInputElement).checked) fireEvent.click(${control});`;
  }
  const text = String(value);

  return `fireEvent.change(${control}, { target: { value: ${JSON.stringify(text)} } });`;
}

/**
 * Emit a small consumer-owned verification test for a `scaffoldForm` result.
 * The component source stays owned by the primary scaffold response, avoiding
 * a duplicated (and potentially divergent) copy in the verification object.
 */
export function scaffoldVerification(
  fields: FieldSpec[],
  api: ScaffoldApi
): ScaffoldVerification {
  const checked = validateFields(fields);
  if (!checked.ok) throw new Error(checked.issues.map((issue) => issue.message).join(" "));

  const validSample = Object.fromEntries(
    checked.fields.map((field) => [field.name, validValue(field)])
  );
  const invalidField = checked.fields.find((field) => invalidValue(field, api) !== undefined);
  const invalid = invalidField === undefined ? undefined : {
    field: invalidField,
    value: invalidValue(invalidField, api)!,
  };
  const invalidSample = invalid === undefined
    ? undefined
    : { ...validSample, [invalid.field.name]: invalid.value };
  const validActions = checked.fields.map((field) => actionFor(field, validSample[field.name]));
  const prefillActions = invalid === undefined
    ? []
    : checked.fields
      .filter((field) => field.name !== invalid.field.name)
      .map((field) => actionFor(field, validSample[field.name]));

  const invalidTest = invalid === undefined ? "" : `
  it(${JSON.stringify(`blocks an invalid ${invalid.field.label ?? humanize(invalid.field.name)} before accepting the corrected form`)}, async () => {
    const onSubmit = vi.fn();
    render(<GeneratedForm onSubmit={onSubmit} />);
    ${prefillActions.join("\n    ")}
    ${actionFor(invalid.field, invalid.value)}
    ${invalid.field.type === "number" ? `expect((control(${JSON.stringify(invalid.field.name)}) as HTMLInputElement).value).toBe("");` : ""}
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => {
      const field = control(${JSON.stringify(invalid.field.name)});
      expect(field.getAttribute("aria-invalid")).toBe("true");
      const message = document.getElementById(field.getAttribute("aria-describedby") ?? "");
      expect(message?.getAttribute("role")).toBe("alert");
      expect(message?.textContent?.trim()).toBeTruthy();
    });
    expect(onSubmit).not.toHaveBeenCalled();
    ${validActions.join("\n    ")}
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(validSample);
    });
  });
`;

  return {
    moduleFileName: "GeneratedForm.tsx",
    testFileName: "GeneratedForm.test.tsx",
    testSource: `// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GeneratedForm } from "./GeneratedForm";

const validSample = ${JSON.stringify(validSample, null, 2)};

function control(name: string): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
  const element = document.querySelector("form")?.elements.namedItem(name);
  if (!(element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement)) {
    throw new Error(\`Expected an input, select, or textarea named "\${name}".\`);
  }
  return element;
}

afterEach(cleanup);

describe(${JSON.stringify(`GeneratedForm (${api})`)}, () => {
  it("submits the scaffolded valid sample", async () => {
    const onSubmit = vi.fn();
    render(<GeneratedForm onSubmit={onSubmit} />);
    ${validActions.join("\n    ")}
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledTimes(1);
      expect(onSubmit).toHaveBeenCalledWith(validSample);
    });
  });
${invalidTest}});
`,
    validSample,
    ...(invalidSample === undefined ? {} : { invalidSample }),
  };
}

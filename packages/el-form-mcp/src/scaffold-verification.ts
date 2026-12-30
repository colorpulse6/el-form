import { humanize, shortestLength, validateFields, type FieldSpec } from "./fields.js";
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

/** Fit sample text to a length range, counted in Unicode code points. */
function fitText(text: string, shortest: number, longest = Number.POSITIVE_INFINITY): string {
  return Array.from(text.padEnd(shortest, "a")).slice(0, longest).join("");
}

function validNumber({ min, max, integer }: FieldSpec): number {
  if (3 >= (min ?? 3) && 3 <= (max ?? 3)) return 3;
  const nearest = min !== undefined && min > 3
    ? (integer ? Math.ceil(min) : min)
    : (integer ? Math.floor(max!) : max!);
  return nearest + 0; // Turns -0 into 0.
}

function validValue(field: FieldSpec): unknown {
  const text = (sample: string) => fitText(sample, shortestLength(field), field.maxLength);
  switch (field.type) {
    case "email": return "ada@example.test";
    case "password": return text("eightChars");
    case "number": return validNumber(field);
    case "checkbox": return true;
    // Exercise a real selection change when more than one choice is present.
    case "select": return field.options![1] ?? field.options![0];
    case "date": return "2026-02-28";
    case "url": return "https://example.test/forms";
    case "tel": return text("+34 600 123 456");
    case "textarea": return text("A concise generated form note.");
    default: return text("Ada Lovelace");
  }
}

/** A value that breaks one of the field's own rules, when it has any. */
function ruleBreakingValue(field: FieldSpec): string | number | undefined {
  if (field.type === "number") {
    if (field.min !== undefined) return field.min - 1;
    if (field.max !== undefined) return field.max + 1;
    return field.integer ? 0.5 : undefined;
  }
  if (field.minLength !== undefined && field.minLength > 1) return fitText("short", field.minLength - 1, field.minLength - 1);
  // A very long sample would swamp the response. The schema still has the rule.
  if (field.maxLength !== undefined && field.maxLength <= 200) return fitText("long", field.maxLength + 1);
  return undefined;
}

function invalidValue(field: FieldSpec, api: ScaffoldApi): string | number | undefined {
  const broken = ruleBreakingValue(field);
  if (broken !== undefined) return broken;
  // Empty optional controls are accepted as undefined. Only constrained types
  // have a reachable non-empty invalid state worth testing.
  if (field.optional) {
    switch (field.type) {
      case "email": return "not-an-email";
      case "password": return shortestLength(field) > 1 ? "seven77" : undefined;
      case "url": return "not a url";
      default: return undefined;
    }
  }
  switch (field.type) {
    case "email": return "not-an-email";
    case "password": return shortestLength(field) > 1 ? "seven77" : "";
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

/** One rendered control. `path` addresses it in the form and in the sample. */
interface Leaf { field: FieldSpec; path: Array<string | number>; name: string }

/** Arrays contribute the rows the sample submits: at least one, so that the
 * row controls are exercised. */
function sampleRows(field: FieldSpec): number {
  return Math.max(1, field.minItems ?? 0);
}

function leavesOf(fields: FieldSpec[], parent: Array<string | number> = []): Leaf[] {
  return fields.flatMap((field) => {
    const path = [...parent, field.name];
    if (field.type === "object") return leavesOf(field.fields!, path);
    if (field.type === "array") {
      return Array.from({ length: sampleRows(field) }, (_, row) => leavesOf(field.fields!, [...path, row])).flat();
    }
    return [{ field, path, name: path.join(".") }];
  });
}

function sampleOf(fields: FieldSpec[]): Record<string, unknown> {
  return Object.fromEntries(fields.map((field) => [
    field.name,
    field.type === "object" ? sampleOf(field.fields!)
      : field.type === "array" ? Array.from({ length: sampleRows(field) }, () => sampleOf(field.fields!))
      : validValue(field),
  ]));
}

function replaceAt(sample: Record<string, unknown>, path: Array<string | number>, value: unknown): Record<string, unknown> {
  const copy = structuredClone(sample);
  const parent = path.slice(0, -1).reduce<unknown>((current, segment) => (current as Record<string | number, unknown>)[segment], copy);
  (parent as Record<string | number, unknown>)[path[path.length - 1]] = value;
  return copy;
}

/** Add the first row of each array that the form renders without rows. Two
 * arrays can share a label, so address the buttons by position. */
function addRowActions(fields: FieldSpec[], api: ScaffoldApi): string[] {
  const seen = new Map<string, number>();
  const actions: string[] = [];
  const visit = (list: FieldSpec[], labelPrefix: string) => {
    for (const field of list) {
      const label = field.label ?? humanize(field.name);
      // AutoForm puts the group's label before its children's labels.
      const shown = api === "autoform" ? labelPrefix + label : label;
      if (field.type === "object") visit(field.fields!, `${shown} `);
      if (field.type !== "array") continue;
      const text = `${api === "autoform" ? "✨ " : ""}Add ${shown}`;
      const position = seen.get(text) ?? 0;
      seen.set(text, position + 1);
      if (!field.minItems) actions.push(`fireEvent.click(addButtons(${JSON.stringify(text)})[${position}]);`);
    }
  };
  visit(fields, "");
  return actions;
}

function actionFor({ field, name }: Leaf, value: unknown): string {
  const control = `control(${JSON.stringify(name)})`;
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

  const leaves = leavesOf(checked.fields);
  const validSample = sampleOf(checked.fields);
  const invalidLeaf = leaves.find(({ field }) => invalidValue(field, api) !== undefined);
  const invalid = invalidLeaf === undefined ? undefined : {
    leaf: invalidLeaf,
    value: invalidValue(invalidLeaf.field, api)!,
  };
  const invalidSample = invalid === undefined
    ? undefined
    : replaceAt(validSample, invalid.leaf.path, invalid.value);
  const addRows = addRowActions(checked.fields, api);
  const validActions = leaves.map((leaf) => actionFor(leaf, validValue(leaf.field)));
  const prefillActions = leaves
    .filter((leaf) => leaf !== invalid?.leaf)
    .map((leaf) => actionFor(leaf, validValue(leaf.field)));

  const invalidTest = invalid === undefined ? "" : `
  it(${JSON.stringify(`blocks an invalid ${invalid.leaf.field.label ?? humanize(invalid.leaf.field.name)} before accepting the corrected form`)}, async () => {
    const onSubmit = vi.fn();
    render(<GeneratedForm onSubmit={onSubmit} />);
    ${[...addRows, ...prefillActions].join("\n    ")}
    ${actionFor(invalid.leaf, invalid.value)}
    ${invalid.leaf.field.type === "number" && invalid.value === "" ? `expect((control(${JSON.stringify(invalid.leaf.name)}) as HTMLInputElement).value).toBe("");` : ""}
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => {
      const field = control(${JSON.stringify(invalid.leaf.name)});
      expect(field.getAttribute("aria-invalid")).toBe("true");
      const message = document.getElementById(field.getAttribute("aria-describedby") ?? "");
      expect(message?.getAttribute("role")).toBe("alert");
      expect(message?.textContent?.trim()).toBeTruthy();
    });
    expect(onSubmit).not.toHaveBeenCalled();
    ${validActions.join("\n    ")}
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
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

${addRows.length ? `function addButtons(text: string): HTMLElement[] {
  return screen.getAllByRole("button").filter(button => button.textContent === text);
}

` : ""}afterEach(cleanup);

describe(${JSON.stringify(`GeneratedForm (${api})`)}, () => {
  it("submits the scaffolded valid sample", async () => {
    const onSubmit = vi.fn();
    render(<GeneratedForm onSubmit={onSubmit} />);
    ${[...addRows, ...validActions].join("\n    ")}
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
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

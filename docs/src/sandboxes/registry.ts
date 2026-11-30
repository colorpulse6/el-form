import type { SandpackFiles } from "@codesandbox/sandpack-react";
import { useFormQuickStartFiles } from "./useFormQuickStart";
import { validationFiles } from "./validation";
import { fieldArrayFiles } from "./fieldArray";
import { autoFormBasicFiles } from "./autoFormBasic";
import { autoFormThemedFiles } from "./autoFormThemed";

type PlaygroundExample = {
  id: string;
  label: string;
  description: string;
} & (
  | { kind: "local"; view: "transform" | "generator" }
  | { kind: "sandpack"; files: SandpackFiles }
);

export const PLAYGROUND_EXAMPLES: PlaygroundExample[] = [
  {
    id: "schema-transforms", kind: "local", view: "transform", label: "Schema transforms",
    description: "Edit the form and compare its input with the value your submit handler receives.",
  },
  {
    id: "agent-scaffold", kind: "local", view: "generator", label: "Form generator",
    description: "Describe the fields to generate a React component and its input schema with the El Form MCP generator.",
  },
  {
    id: "useform", kind: "sandpack", label: "useForm",
    description: "Edit a custom form with registered inputs and validation.", files: useFormQuickStartFiles,
  },
  {
    id: "validation", kind: "sandpack", label: "Validation",
    description: "Check field values while the user types.", files: validationFiles,
  },
  {
    id: "fieldarray", kind: "sandpack", label: "Field array",
    description: "Add and remove rows with useFieldArray.", files: fieldArrayFiles,
  },
  {
    id: "autoform", kind: "sandpack", label: "AutoForm",
    description: "Render a form from a Zod schema.", files: autoFormBasicFiles,
  },
  {
    id: "autoform-themed", kind: "sandpack", label: "Themed AutoForm",
    description: "Apply a dark preset and a custom submit-button class.", files: autoFormThemedFiles,
  },
];

const DEFAULT_EXAMPLE = PLAYGROUND_EXAMPLES[0];

export function exampleForLocation(search: string, hash: string): PlaygroundExample {
  const query = new URLSearchParams(search).get("example");
  return PLAYGROUND_EXAMPLES.find(example => example.id === query)
    ?? PLAYGROUND_EXAMPLES.find(example => "#" + example.id === hash)
    ?? DEFAULT_EXAMPLE;
}

export function exampleLink(pathname: string, search: string, hash: string, id: string): string {
  const query = new URLSearchParams(search);
  query.set("example", id);
  const legacyHash = PLAYGROUND_EXAMPLES.some(example => "#" + example.id === hash);
  return pathname + "?" + query.toString() + (legacyHash ? "" : hash);
}

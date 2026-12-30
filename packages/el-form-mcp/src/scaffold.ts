import {
  humanize,
  shortestLength,
  validateFields,
  type FieldSpec,
} from "./fields.js";

export { fieldSpecInputSchema, fieldsToJsonSchema, validateFields } from "./fields.js";
export type { FieldSpec, FieldSpecIssue, FieldSpecValidation, FieldType } from "./fields.js";

export { scaffoldVerification, type ScaffoldVerification } from "./scaffold-verification.js";

export type ScaffoldApi = "autoform" | "useform";
export const SCAFFOLD_THEMES = ["default", "minimal", "dark", "card", "inline", "dense"] as const;
export type ScaffoldTheme = (typeof SCAFFOLD_THEMES)[number];

/** Generate an importable schema and accessible React form without executing user input. */
export function scaffoldForm(
  fields: FieldSpec[],
  api: ScaffoldApi = "autoform",
  theme: ScaffoldTheme = "default"
): string {
  const result = validateFields(fields);
  if (!result.ok) {
    throw new Error(result.issues.map((entry) => `${entry.path.join(".")}: ${entry.message}`).join("\n"));
  }
  return api === "useform" ? scaffoldUseForm(result.fields) : scaffoldAutoForm(result.fields, theme);
}

function literal(value: unknown): string {
  return JSON.stringify(value);
}

function labelOf(field: FieldSpec): string {
  return field.label ?? humanize(field.name);
}

/** The label shared by one row's legend and buttons, ready for its number. */
function rowLabel(field: FieldSpec, action = ""): string {
  return literal(`${action}${labelOf(field)} `);
}

function count(amount: number, noun: string): string {
  return `${amount} ${noun}${amount === 1 ? "" : "s"}`;
}

interface Rule { test: string; message: string }

/** Length rules count Unicode code points, as JSON Schema does. Zod's own
 * string length counts UTF-16 units. */
function lengthRules(field: FieldSpec): Rule[] {
  const label = labelOf(field);
  const shortest = shortestLength(field);
  return [
    ...(shortest > 1 ? [{ test: `Array.from(value).length >= ${shortest}`, message: `${label} must be at least ${count(shortest, "character")}` }] : []),
    ...(field.maxLength !== undefined ? [{ test: `Array.from(value).length <= ${field.maxLength}`, message: `${label} must be at most ${count(field.maxLength, "character")}` }] : []),
  ];
}

function numberRules(field: FieldSpec): Array<Rule & { method: string }> {
  const label = labelOf(field);
  return [
    ...(field.integer ? [{ method: "int(", test: "Number.isInteger(value)", message: `${label} must be a whole number` }] : []),
    ...(field.min !== undefined ? [{ method: `min(${field.min}, `, test: `value >= ${field.min}`, message: `${label} must be at least ${field.min}` }] : []),
    ...(field.max !== undefined ? [{ method: `max(${field.max}, `, test: `value <= ${field.max}`, message: `${label} must be at most ${field.max}` }] : []),
  ];
}

function refinements(rules: Rule[], unless = ""): string {
  return rules.map(({ test, message }) => `.refine(value => ${unless}${test}, ${literal(message)})`).join("");
}

/**
 * Native controls emit an empty string, which an optional field submits as
 * undefined. Rules skip the empty string instead of using a union around the
 * constrained schema: early Zod 4 releases replace a union member's message with
 * "Invalid input".
 */
function optionalZod(field: FieldSpec): string {
  const blankToUndefined = '.transform(value => value === "" ? undefined : value).optional()';
  switch (field.type) {
    case "checkbox": return "z.boolean().optional()";
    case "select": return `z.enum([${field.options!.map(literal).join(", ")}] as const).or(z.literal("").transform(() => undefined)).optional()`;
    case "number": return `z.number().or(z.literal(""))${refinements(numberRules(field), 'value === "" || ')}${blankToUndefined}`;
  }
  const rules = field.type === "email" ? [{ test: "z.string().email().safeParse(value).success", message: "Enter a valid email" }]
    : field.type === "url" ? [{ test: "z.string().url().safeParse(value).success", message: "Enter a valid URL" }]
    : field.type === "date" ? [{ test: "isCalendarDate(value)", message: "Enter a valid calendar date" }]
    : lengthRules(field);
  return `z.string()${refinements(rules, 'value === "" || ')}${blankToUndefined}`;
}

function zodObject(fields: FieldSpec[], indent: string): string {
  return ["z.object({", ...fields.map((field) => `${indent}  ${literal(field.name)}: ${zodForField(field, indent + "  ")},`), `${indent}})`].join("\n");
}

function zodForField(field: FieldSpec, indent: string): string {
  if (field.optional) return optionalZod(field);
  const label = labelOf(field);
  const required = `.min(1, ${literal(`${label} is required`)})`;
  switch (field.type) {
    case "number": return `z.number()${numberRules(field).map(({ method, message }) => `.${method}${literal(message)})`).join("")}`;
    case "email": return `z.string().email(${literal("Enter a valid email")})`;
    case "url": return `z.string().url(${literal("Enter a valid URL")})`;
    case "checkbox": return "z.boolean()";
    // Zod's .date() helper was added after the supported 3.22 floor.
    case "date": return `z.string().refine(isCalendarDate, ${literal("Enter a valid calendar date")})`;
    case "select": return `z.enum([${field.options!.map(literal).join(", ")}] as const)`;
    case "password": return `z.string()${shortestLength(field) > 1 ? "" : required}${refinements(lengthRules(field))}`;
    case "object": return zodObject(field.fields!, indent);
    case "array":
      return [
        `z.array(${zodObject(field.fields!, indent)})`,
        ...(field.minItems !== undefined ? [`.min(${field.minItems}, ${literal(`${label} needs at least ${count(field.minItems, "row")}`)})`] : []),
        ...(field.maxItems !== undefined ? [`.max(${field.maxItems}, ${literal(`${label} accepts at most ${count(field.maxItems, "row")}`)})`] : []),
      ].join("");
    default: return `z.string()${required}${refinements(lengthRules(field))}`;
  }
}

/** Whether any field, at any depth, matches. */
function someField(fields: FieldSpec[], matches: (field: FieldSpec) => boolean): boolean {
  return fields.some((field) => matches(field) || someField(field.fields ?? [], matches));
}

function schemaLines(fields: FieldSpec[]): string {
  return [
    ...(someField(fields, (field) => field.type === "date")
      ? [
          "const isCalendarDate = (value: string) => {",
          "  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;",
          "  const day = new Date(value + \"T00:00:00Z\");",
          "  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;",
          "};",
          "",
        ]
      : []),
    `export const generatedFormSchema = ${zodObject(fields, "")};`,
    "export { generatedFormSchema as schema };",
  ].join("\n");
}

function inputType(field: FieldSpec): string {
  return ["email", "password", "number", "date", "url", "tel"].includes(field.type ?? "text") ? field.type! : "text";
}

function defaultValue(field: FieldSpec, nested = false): string {
  switch (field.type) {
    case "checkbox": return "false";
    case "number": return nested && !field.optional ? "emptyNumber" : "undefined";
    case "select": return field.optional ? "undefined" : literal(field.options![0]);
    case "object": return defaultObject(field.fields!);
    // Start with the fewest rows that can be submitted.
    case "array": return `[${Array.from({ length: field.minItems ?? 0 }, () => defaultObject(field.fields!)).join(", ")}]`;
    default: return literal("");
  }
}

function defaultObject(fields: FieldSpec[]): string {
  return `{ ${fields.map((field) => `${literal(field.name)}: ${defaultValue(field, true)}`).join(", ")} }`;
}

/** Nested default values are not partial, so a required number needs a typed blank. */
function emptyNumberLines(defaults: string[]): string[] {
  return defaults.some((value) => /\bemptyNumber\b/.test(value.replace(/"(?:[^"\\]|\\.)*"/g, '""')))
    ? ["// A number input starts empty. The schema still requires a number on submit.", "const emptyNumber = undefined as unknown as number;", ""]
    : [];
}

function componentSignature(): string[] {
  return [
    "export interface GeneratedFormProps {",
    "  onSubmit: (data: z.output<typeof generatedFormSchema>) => void | Promise<void>;",
    "}",
  ];
}

/** AutoForm flattens objects to dotted names. Prefix the group's label so that
 * two groups with the same child labels stay distinguishable. */
function autoFormConfigs(fields: FieldSpec[], namePrefix = "", labelPrefix = ""): string[] {
  return fields.flatMap((field) => {
    const name = namePrefix + field.name;
    const label = labelPrefix + labelOf(field);
    if (field.type === "object") return autoFormConfigs(field.fields!, `${name}.`, `${label} `);
    const parts = [`name: ${literal(name)}`, `label: ${literal(label)}`, `type: ${literal(field.type ?? "text")}`];
    if (field.type === "select") {
      const options = field.options!.map(option => ({ value: option, label: option }));
      parts.push(`options: ${literal(options)}`);
    }
    if (field.type === "array") parts.push(`fields: [${autoFormConfigs(field.fields!).join(", ")}]`);
    if (field.optional) parts.push("required: false");
    return [`{ ${parts.join(", ")} }`];
  });
}

function scaffoldAutoForm(fields: FieldSpec[], theme: ScaffoldTheme): string {
  const defaults = fields.map((field) => `${literal(field.name)}: ${defaultValue(field)},`);
  return [
    'import { AutoForm } from "el-form-react-components";',
    'import "el-form-react-components/styles.css";',
    'import { z } from "zod";',
    "",
    schemaLines(fields),
    "",
    ...emptyNumberLines(defaults),
    ...componentSignature(),
    "",
    "export function GeneratedForm({ onSubmit }: GeneratedFormProps) {",
    "  return (",
    "    <AutoForm",
    "      schema={generatedFormSchema}",
    "      initialValues={{",
    ...defaults.map((line) => `        ${line}`),
    "      }}",
    "      fields={[",
    ...autoFormConfigs(fields).map((config) => `        ${config},`),
    "      ]}",
    ...(theme === "default" ? [] : [`      theme=${literal(theme)}`]),
    "      noValidate",
    "      onSubmit={onSubmit}",
    "    />",
    "  );",
    "}",
  ].join("\n");
}

/** One `useFieldArray` call in the generated component. */
interface RowSet { path: string; variable: string; row: FieldSpec[]; keyName: string }

function collectRowSets(fields: FieldSpec[], prefix = "", found: RowSet[] = []): RowSet[] {
  for (const field of fields) {
    const path = prefix + field.name;
    if (field.type === "object") collectRowSets(field.fields!, `${path}.`, found);
    if (field.type !== "array") continue;
    const base = `${path.replace(/\.(.)/g, (_, character: string) => character.toUpperCase())}Rows`;
    let variable = base;
    for (let suffix = 2; found.some((entry) => entry.variable === variable); suffix += 1) variable = base + suffix;
    const names = new Set(field.fields!.map((child) => child.name));
    let keyName = "id";
    // useFieldArray adds its own key to each row. Keep it off a field called id.
    if (names.has("id")) for (keyName = "rowKey"; names.has(keyName);) keyName += "_";
    found.push({ path, variable, row: field.fields!, keyName });
  }
  return found;
}

/** `prefix` is the path of the containing object or row, ending in a dot. Paths
 * inside a row contain `${index}` and are emitted as template literals. */
function inputMarkup(field: FieldSpec, rowSets: RowSet[], prefix = "", indent = "      "): string[] {
  const path = prefix + field.name;
  const inRow = path.includes("${index}");
  const key = inRow ? `\`${path}\`` : literal(path);
  const label = literal(labelOf(field));
  const id = `formId + ${inRow ? `\`-${path}\`` : literal("-" + path)}`;
  const error = `formState.errors[${key}]`;
  const errorId = `${id} + "-error"`;
  const describedBy = `aria-describedby={${error} ? ${errorId} : undefined}`;
  const errorMarkup = `{${error} && <p id={${errorId}} role="alert">{${error}}</p>}`;

  if (field.type === "object") {
    return [
      `${indent}<fieldset>`,
      `${indent}  <legend>{${label}}</legend>`,
      ...field.fields!.flatMap((child) => inputMarkup(child, rowSets, `${path}.`, indent + "  ")),
      `${indent}</fieldset>`,
    ];
  }
  if (field.type === "array") {
    const { variable, keyName } = rowSets.find((entry) => entry.path === path)!;
    const rowKey = keyName === "id" ? "row.id" : `(row as unknown as { ${keyName}: string }).${keyName}`;
    const limit = field.maxItems === undefined ? "" : ` disabled={${variable}.fields.length >= ${field.maxItems}}`;
    return [
      `${indent}<fieldset ${describedBy}>`,
      `${indent}  <legend>{${label}}</legend>`,
      `${indent}  {${variable}.fields.map((row, index) => (`,
      `${indent}    <fieldset key={${rowKey}}>`,
      `${indent}      <legend>{${rowLabel(field)} + (index + 1)}</legend>`,
      ...field.fields!.flatMap((child) => inputMarkup(child, rowSets, `${path}.\${index}.`, indent + "      ")),
      `${indent}      <button type="button" aria-label={${rowLabel(field, "Remove ")} + (index + 1)} onClick={() => ${variable}.remove(index)}>Remove</button>`,
      `${indent}    </fieldset>`,
      `${indent}  ))}`,
      `${indent}  <button type="button"${limit} onClick={() => ${variable}.append(${defaultObject(field.fields!)})}>{${literal("Add " + labelOf(field))}}</button>`,
      `${indent}  ${errorMarkup}`,
      `${indent}</fieldset>`,
    ];
  }

  const common = `id={${id}} aria-invalid={${error} ? true : undefined} ${describedBy}`;
  let control: string;
  if (field.type === "textarea") {
    control = `<textarea ${common} {...register(${key})} />`;
  } else if (field.type === "checkbox") {
    control = `<input ${common} type="checkbox" {...register(${key})} />`;
  } else if (field.type === "select") {
    const options = field.options!.map(option =>
      `${indent}    <option value={${literal(option)}}>{${literal(option)}}</option>`
    );
    if (field.optional) options.unshift(`${indent}    <option value="">Select an option</option>`);
    control = [`<select ${common} {...register(${key})}>`, ...options, `${indent}  </select>`].join("\n");
  } else {
    const range = (["min", "max"] as const).map((rule) => field[rule] === undefined ? "" : ` ${rule}={${field[rule]}}`).join("");
    control = `<input ${common} {...register(${key})} type=${literal(inputType(field))}${range} />`;
  }
  return [
    `${indent}<div>`,
    `${indent}  <label htmlFor={${id}}>{${label}}</label>`,
    `${indent}  ${control}`,
    `${indent}  ${errorMarkup}`,
    `${indent}</div>`,
  ];
}

function scaffoldUseForm(fields: FieldSpec[]): string {
  const rowSets = collectRowSets(fields);
  const defaults = fields.map((field) => `${literal(field.name)}: ${defaultValue(field)},`);
  const helpers = "{ register, handleSubmit, formState }";
  return [
    'import { useId } from "react";',
    `import { ${rowSets.length ? "useFieldArray, " : ""}useForm } from "el-form-react-hooks";`,
    'import { z } from "zod";',
    "",
    schemaLines(fields),
    "",
    ...emptyNumberLines([...defaults, ...rowSets.map(({ row }) => defaultObject(row))]),
    ...componentSignature(),
    "",
    "export function GeneratedForm({ onSubmit }: GeneratedFormProps) {",
    "  const formId = useId();",
    `  const ${rowSets.length ? "form" : helpers} = useForm({`,
    "    schema: generatedFormSchema,",
    "    defaultValues: {",
    ...defaults.map((line) => `      ${line}`),
    "    },",
    "  });",
    ...(rowSets.length ? [`  const ${helpers} = form;`] : []),
    ...rowSets.map(({ path, variable, keyName }) =>
      `  const ${variable} = useFieldArray({ form, name: ${literal(path)}${keyName === "id" ? "" : `, keyName: ${literal(keyName)}`} });`),
    "",
    "  return (",
    "    <form onSubmit={handleSubmit(onSubmit)} noValidate>",
    ...fields.flatMap((field) => inputMarkup(field, rowSets)),
    "      <button type=\"submit\" disabled={formState.isSubmitting}>Submit</button>",
    "    </form>",
    "  );",
    "}",
  ].join("\n");
}

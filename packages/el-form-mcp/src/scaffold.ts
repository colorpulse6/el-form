import {
  humanize,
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

function zodForField(field: FieldSpec): string {
  const label = field.label ?? humanize(field.name);
  if (field.optional && ["text", "textarea", "tel"].includes(field.type ?? "text")) {
    return 'z.string().transform(value => value === "" ? undefined : value).optional()';
  }
  let schema: string;
  switch (field.type) {
    case "number": schema = "z.number()"; break;
    case "email": schema = `z.string().email(${literal("Enter a valid email")})`; break;
    case "url": schema = `z.string().url(${literal("Enter a valid URL")})`; break;
    case "checkbox": schema = "z.boolean()"; break;
    // Zod's .date() helper was added after the supported 3.22 floor.
    case "date": schema = `z.string().refine(isCalendarDate, ${literal("Enter a valid calendar date")})`; break;
    case "select": schema = `z.enum([${field.options!.map(literal).join(", ")}] as const)`; break;
    // JSON Schema minLength counts Unicode code points. Match that portable
    // contract instead of Zod's UTF-16-unit string length.
    case "password": schema = `z.string().refine(value => Array.from(value).length >= 8, ${literal(`${label} must be at least 8 characters`)})`; break;
    default: schema = `z.string().min(1, ${literal(`${label} is required`)})`;
  }
  if (field.optional && field.type !== "checkbox") {
    // Keep the generated component's input type useful: native controls emit
    // an empty string, but the submitted parsed output is `undefined`.
    schema = `${schema}.or(z.literal("").transform(() => undefined)).optional()`;
  } else if (field.optional) {
    schema = `${schema}.optional()`;
  }
  return schema;
}

function schemaLines(fields: FieldSpec[]): string {
  return [
    ...(fields.some((field) => field.type === "date")
      ? [
          "const isCalendarDate = (value: string) => {",
          "  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(value)) return false;",
          "  const day = new Date(value + \"T00:00:00Z\");",
          "  return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === value;",
          "};",
          "",
        ]
      : []),
    "export const generatedFormSchema = z.object({",
    ...fields.map((field) => `  ${literal(field.name)}: ${zodForField(field)},`),
    "});",
    "export { generatedFormSchema as schema };",
  ].join("\n");
}

function inputType(field: FieldSpec): string {
  return ["email", "password", "number", "date", "url", "tel"].includes(field.type ?? "text") ? field.type! : "text";
}

function defaultValue(field: FieldSpec): string {
  if (field.type === "checkbox") return "false";
  if (field.type === "number") return "undefined";
  if (field.type === "select") return field.optional ? "undefined" : literal(field.options![0]);
  return literal("");
}

function componentSignature(): string[] {
  return [
    "export interface GeneratedFormProps {",
    "  onSubmit: (data: z.output<typeof generatedFormSchema>) => void | Promise<void>;",
    "}",
  ];
}

function scaffoldAutoForm(fields: FieldSpec[], theme: ScaffoldTheme): string {
  const configs = fields.map((field) => {
    const parts = [`name: ${literal(field.name)}`, `label: ${literal(field.label ?? humanize(field.name))}`, `type: ${literal(field.type ?? "text")}`];
    if (field.type === "select") {
      const options = field.options!.map(option => ({ value: option, label: option }));
      parts.push(`options: ${literal(options)}`);
    }
    if (field.optional) parts.push("required: false");
    return `        { ${parts.join(", ")} },`;
  });
  return [
    'import { AutoForm } from "el-form-react-components";',
    'import "el-form-react-components/styles.css";',
    'import { z } from "zod";',
    "",
    schemaLines(fields),
    "",
    ...componentSignature(),
    "",
    "export function GeneratedForm({ onSubmit }: GeneratedFormProps) {",
    "  return (",
    "    <AutoForm",
    "      schema={generatedFormSchema}",
    "      initialValues={{",
    ...fields.map((field) => `        ${literal(field.name)}: ${defaultValue(field)},`),
    "      }}",
    "      fields={[",
    ...configs,
    "      ]}",
    ...(theme === "default" ? [] : [`      theme=${literal(theme)}`]),
    "      noValidate",
    "      onSubmit={onSubmit}",
    "    />",
    "  );",
    "}",
  ].join("\n");
}

function inputMarkup(field: FieldSpec): string[] {
  const key = literal(field.name);
  const label = literal(field.label ?? humanize(field.name));
  const id = `formId + ${literal("-" + field.name)}`;
  const error = `formState.errors[${key}]`;
  const errorId = `${id} + "-error"`;
  const common = `id={${id}} aria-invalid={${error} ? true : undefined} aria-describedby={${error} ? ${errorId} : undefined}`;
  let control: string;
  if (field.type === "textarea") {
    control = `<textarea ${common} {...register(${key})} />`;
  } else if (field.type === "checkbox") {
    control = `<input ${common} type="checkbox" {...register(${key})} />`;
  } else if (field.type === "select") {
    const options = field.options!.map(option =>
      `          <option value={${literal(option)}}>{${literal(option)}}</option>`
    );
    if (field.optional) options.unshift('          <option value="">Select an option</option>');
    control = [`<select ${common} {...register(${key})}>`, ...options, "        </select>"].join("\n");
  } else {
    control = `<input ${common} {...register(${key})} type=${literal(inputType(field))} />`;
  }
  return [
    "      <div>",
    `        <label htmlFor={${id}}>{${label}}</label>`,
    `        ${control}`,
    `        {${error} && <p id={${errorId}} role="alert">{${error}}</p>}`,
    "      </div>",
  ];
}

function scaffoldUseForm(fields: FieldSpec[]): string {
  return [
    'import { useId } from "react";',
    'import { useForm } from "el-form-react-hooks";',
    'import { z } from "zod";',
    "",
    schemaLines(fields),
    "",
    ...componentSignature(),
    "",
    "export function GeneratedForm({ onSubmit }: GeneratedFormProps) {",
    "  const formId = useId();",
    "  const { register, handleSubmit, formState } = useForm({",
    "    schema: generatedFormSchema,",
    "    defaultValues: {",
    ...fields.map((field) => `      ${literal(field.name)}: ${defaultValue(field)},`),
    "    },",
    "  });",
    "",
    "  return (",
    "    <form onSubmit={handleSubmit(onSubmit)} noValidate>",
    ...fields.flatMap(inputMarkup),
    "      <button type=\"submit\" disabled={formState.isSubmitting}>Submit</button>",
    "    </form>",
    "  );",
    "}",
  ].join("\n");
}

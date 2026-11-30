/**
 * The small, portable form description accepted by the MCP tools. It is kept
 * deliberately flat because the generated examples use a single Zod object
 * and native controls. An agent that needs nested values can compose the
 * generated schema in its application after scaffolding it.
 */
export const FIELD_TYPES = [
  "text", "email", "password", "number", "textarea", "checkbox", "select", "date", "url", "tel",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldSpec {
  name: string;
  type?: FieldType;
  label?: string;
  optional?: boolean;
  options?: string[];
}

export interface FieldSpecIssue {
  path: Array<string | number>;
  code: "invalid_type" | "invalid_name" | "duplicate_name" | "invalid_option" | "invalid_field";
  message: string;
  suggestion: string;
}

export type FieldSpecValidation =
  | { ok: true; fields: FieldSpec[] }
  | { ok: false; issues: FieldSpecIssue[] };

const SAFE_FIELD_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
// Generated forms use ordinary object records for Zod shape, values, and
// errors. Keep names that would shadow inherited members or the form-level
// error slot out of that flat namespace.
const RESERVED_FIELD_NAMES = new Set([...Object.getOwnPropertyNames(Object.prototype), "prototype", "form"]);
const FIELD_PROPERTIES = new Set(["name", "type", "label", "optional", "options"]);

export const fieldSpecInputSchema = {
  type: "array",
  minItems: 1,
  maxItems: 100,
  items: {
    type: "object",
    properties: {
      name: { type: "string", pattern: "^[A-Za-z_$][A-Za-z0-9_$]*$", description: "A flat JavaScript-safe field key, for example email or deliveryDate." },
      type: { type: "string", enum: [...FIELD_TYPES], default: "text" },
      label: { type: "string", minLength: 1, maxLength: 120 },
      optional: { type: "boolean", default: false },
      options: { type: "array", minItems: 1, maxItems: 100, items: { type: "string", minLength: 1, maxLength: 120 } },
    },
    required: ["name"],
    additionalProperties: false,
  },
} as const;

function issue(path: Array<string | number>, code: FieldSpecIssue["code"], message: string, suggestion: string): FieldSpecIssue {
  return { path, code, message, suggestion };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Validate untrusted MCP arguments without evaluating or importing user code. */
export function validateFields(value: unknown): FieldSpecValidation {
  const issues: FieldSpecIssue[] = [];
  if (!Array.isArray(value)) {
    return { ok: false, issues: [issue([], "invalid_type", "fields must be an array.", "Pass an array of field objects.")] };
  }
  if (value.length === 0 || value.length > 100) {
    return { ok: false, issues: [issue([], "invalid_field", "fields must contain between 1 and 100 fields.", "Use at least one and no more than 100 fields.")] };
  }

  const names = new Set<string>();
  const fields: FieldSpec[] = [];
  value.forEach((candidate, index) => {
    const path = [index];
    if (!isRecord(candidate)) {
      issues.push(issue(path, "invalid_type", "Each field must be an object.", "Use { name, type?, label?, optional?, options? }."));
      return;
    }
    for (const property of Object.keys(candidate)) {
      if (!FIELD_PROPERTIES.has(property)) {
        issues.push(issue([...path, property], "invalid_field", "Unknown field property.", "Use name, type, label, optional or options."));
      }
    }
    const { name, type = "text", label, optional = false, options } = candidate;
    const nameIsValid = typeof name === "string" && SAFE_FIELD_NAME.test(name) && !RESERVED_FIELD_NAMES.has(name);
    if (!nameIsValid) {
      issues.push(issue([...path, "name"], "invalid_name", "name must be a safe, unreserved flat field key.", "Use camelCase such as email or deliveryDate. Avoid dots, brackets, Object.prototype names, and form."));
    } else if (names.has(name)) {
      issues.push(issue([...path, "name"], "duplicate_name", `Duplicate field name "${name}".`, "Give every field a unique name."));
    } else {
      names.add(name);
    }
    const typeIsValid = typeof type === "string" && FIELD_TYPES.includes(type as FieldType);
    if (!typeIsValid) issues.push(issue([...path, "type"], "invalid_field", "type must be a supported field type.", `Use one of: ${FIELD_TYPES.join(", ")}.`));
    const labelIsValid = label === undefined || (typeof label === "string" && label.trim().length > 0 && [...label].length <= 120);
    if (!labelIsValid) issues.push(issue([...path, "label"], "invalid_field", "label must be a non-empty string under 121 characters.", "Provide a short, visible label or omit it to derive one from name."));
    if (typeof optional !== "boolean") issues.push(issue([...path, "optional"], "invalid_type", "optional must be a boolean.", "Use true or false."));
    const isSelect = type === "select";
    const normalizedOptions: string[] = [];
    if (isSelect) {
      if (!Array.isArray(options) || options.length === 0 || options.length > 100) {
        issues.push(issue([...path, "options"], "invalid_option", "A select needs between 1 and 100 choices.", "Pass an array of unique, non-empty strings."));
      } else {
        const seen = new Set<string>();
        options.forEach((option, optionIndex) => {
          const normalized = typeof option === "string" ? option.trim() : "";
          if (!normalized || [...option].length > 120 || seen.has(normalized)) {
            issues.push(issue([...path, "options", optionIndex], "invalid_option", "Each option must be distinct and contain 1 to 120 characters.", "Use a short, unique label for each choice."));
          } else {
            normalizedOptions.push(normalized);
            seen.add(normalized);
          }
        });
      }
    } else if (options !== undefined) {
      issues.push(issue([...path, "options"], "invalid_option", "Only a select accepts options.", "Remove options or set type to select."));
    }
    if (nameIsValid && typeIsValid && labelIsValid && typeof optional === "boolean") {
      fields.push({
        name,
        type: type as FieldType,
        ...(label === undefined ? {} : { label: label.trim() }),
        ...(optional && { optional: true }),
        ...(isSelect && { options: normalizedOptions }),
      });
    }
  });
  return issues.length > 0 ? { ok: false, issues } : { ok: true, fields };
}

/** Convert the same field description into a JSON Schema for data validation tools. */
export function fieldsToJsonSchema(fields: FieldSpec[]): Record<string, unknown> {
  const validated = validateFields(fields);
  if (!validated.ok) throw new Error(validated.issues.map((entry) => entry.message).join(" "));
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const field of validated.fields) {
    let schema: Record<string, unknown>;
    switch (field.type) {
      case "number": schema = { type: "number" }; break;
      case "checkbox": schema = { type: "boolean" }; break;
      case "email": schema = { type: "string", minLength: 1, format: "email" }; break;
      case "url": schema = { type: "string", minLength: 1, format: "uri" }; break;
      case "date": schema = { type: "string", format: "date" }; break;
      case "tel": schema = { type: "string", minLength: 1 }; break;
      case "select": schema = { type: "string", enum: field.options }; break;
      case "password": schema = { type: "string", minLength: 8 }; break;
      default: schema = { type: "string", minLength: 1 };
    }
    properties[field.name] = field.optional && field.type !== "checkbox"
      ? { anyOf: [{ type: "string", maxLength: 0 }, schema], title: field.label ?? humanize(field.name) }
      : { ...schema, title: field.label ?? humanize(field.name) };
    if (!field.optional) required.push(field.name);
  }
  return {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties,
    ...(required.length === 0 ? {} : { required }),
    // Zod objects strip unknown keys by default. Leaving this absent keeps the
    // portable input schema permissive, rather than rejecting data Zod accepts.
    "$comment": "Generated Zod object schemas strip unknown keys on parse.",
  };
}

export function humanize(name: string): string {
  return name.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().replace(/\b\w/g, (character) => character.toUpperCase());
}

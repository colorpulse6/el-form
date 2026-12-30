/**
 * The small, portable form description accepted by the MCP tools. Fields hold
 * native control values. An object groups fields and an array repeats a row of
 * them. Rows cannot hold another array, which keeps the generated markup and
 * its typed paths readable.
 */
export const FIELD_TYPES = [
  "text", "email", "password", "number", "textarea", "checkbox", "select", "date", "url", "tel", "object", "array",
] as const;

export type FieldType = (typeof FIELD_TYPES)[number];

export interface FieldSpec {
  name: string;
  type?: FieldType;
  label?: string;
  optional?: boolean;
  options?: string[];
  /** Number rules. */
  min?: number;
  max?: number;
  integer?: boolean;
  /** Length rules for text, textarea, password and tel, in Unicode code points. */
  minLength?: number;
  maxLength?: number;
  /** Child fields of an object, or the fields of one array row. */
  fields?: FieldSpec[];
  /** Row count rules for an array. */
  minItems?: number;
  maxItems?: number;
}

export interface FieldSpecIssue {
  path: Array<string | number>;
  code: "invalid_type" | "invalid_name" | "duplicate_name" | "invalid_option" | "invalid_field" | "invalid_rule";
  message: string;
  suggestion: string;
}

export type FieldSpecValidation =
  | { ok: true; fields: FieldSpec[] }
  | { ok: false; issues: FieldSpecIssue[] };

const SAFE_FIELD_NAME = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
// Generated forms use ordinary object records for Zod shape, values, and
// errors. Keep names that would shadow inherited members or the form-level
// error slot out of that namespace. El Form reads a path segment that converts to
// a number as an array index, and Infinity is the one identifier that does.
const RESERVED_FIELD_NAMES = new Set([...Object.getOwnPropertyNames(Object.prototype), "prototype", "form", "Infinity"]);
const FIELD_PROPERTIES = new Set([
  "name", "type", "label", "optional", "options", "min", "max", "integer", "minLength", "maxLength", "fields", "minItems", "maxItems",
]);
const MAX_FIELDS = 100;
/** Objects and arrays may contain one another down to this many levels. */
const MAX_NESTING = 3;
export const PASSWORD_MIN_LENGTH = 8;

const LENGTH_TYPES: FieldType[] = ["text", "textarea", "password", "tel"];
const COUNT_RULES = {
  minLength: { types: LENGTH_TYPES, limit: 500 },
  maxLength: { types: LENGTH_TYPES, limit: 10_000 },
  minItems: { types: ["array"] as FieldType[], limit: 10 },
  maxItems: { types: ["array"] as FieldType[], limit: 100 },
} as const;

export const fieldSpecInputSchema = {
  type: "array",
  minItems: 1,
  maxItems: 100,
  items: {
    type: "object",
    properties: {
      name: { type: "string", pattern: "^[A-Za-z_$][A-Za-z0-9_$]*$", description: "A JavaScript-safe key without dots, for example email or deliveryDate. Use an object field for nested values." },
      type: { type: "string", enum: [...FIELD_TYPES], default: "text", description: "object groups fields. array repeats a row of fields." },
      label: { type: "string", minLength: 1, maxLength: 120 },
      optional: { type: "boolean", default: false },
      options: { type: "array", minItems: 1, maxItems: 100, items: { type: "string", minLength: 1, maxLength: 120 } },
      min: { type: "number", description: "Smallest number allowed." },
      max: { type: "number", description: "Largest number allowed." },
      integer: { type: "boolean", description: "Accept whole numbers only." },
      minLength: { type: "integer", minimum: 1, maximum: COUNT_RULES.minLength.limit, description: "For text, textarea, password and tel." },
      maxLength: { type: "integer", minimum: 1, maximum: COUNT_RULES.maxLength.limit, description: "For text, textarea, password and tel." },
      fields: {
        type: "array", minItems: 1, maxItems: MAX_FIELDS, items: { type: "object" },
        description: "Required for object and array. Each item has the same properties as a top-level field. An array row cannot contain another array.",
      },
      minItems: { type: "integer", minimum: 1, maximum: COUNT_RULES.minItems.limit, description: "Fewest rows in an array." },
      maxItems: { type: "integer", minimum: 1, maximum: COUNT_RULES.maxItems.limit, description: "Most rows in an array." },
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

/** Check the rules that belong to one field and return the ones it may keep. */
function validateRules(candidate: Record<string, unknown>, type: FieldType, path: Array<string | number>, issues: FieldSpecIssue[]): Partial<FieldSpec> {
  const rules: Partial<FieldSpec> = {};
  const reject = (key: string, message: string, suggestion: string) => issues.push(issue([...path, key], "invalid_rule", message, suggestion));

  for (const key of ["min", "max"] as const) {
    const value = candidate[key];
    if (value === undefined) continue;
    if (type !== "number") {
      reject(key, `Only a number accepts ${key}.`, type === "array" ? `Use ${key}Items to limit the rows.` : LENGTH_TYPES.includes(type) ? `Use ${key}Length to limit the text.` : `Remove ${key}.`);
    } else if (typeof value !== "number" || !(Math.abs(value) <= Number.MAX_SAFE_INTEGER)) {
      reject(key, `${key} must be a finite number in the safe integer range.`, "Use a plain number such as 1 or 99.5.");
    } else {
      rules[key] = value + 0; // Turns -0 into 0.
    }
  }
  if (candidate.integer !== undefined) {
    if (type !== "number") reject("integer", "Only a number accepts integer.", "Remove integer.");
    else if (typeof candidate.integer !== "boolean") reject("integer", "integer must be a boolean.", "Use true or false.");
    else if (candidate.integer) rules.integer = true;
  }
  for (const [key, { types, limit }] of Object.entries(COUNT_RULES) as Array<[keyof typeof COUNT_RULES, { types: FieldType[]; limit: number }]>) {
    const value = candidate[key];
    if (value === undefined) continue;
    if (!types.includes(type)) reject(key, `A ${type} field does not accept ${key}.`, `${key} applies to: ${types.join(", ")}.`);
    else if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > limit) reject(key, `${key} must be a whole number from 1 to ${limit}.`, "Omit the rule when there is no limit.");
    else rules[key] = value;
  }

  const lowest = rules.integer && rules.min !== undefined ? Math.ceil(rules.min) : rules.min;
  if (lowest !== undefined && rules.max !== undefined && lowest > rules.max) {
    reject("max", "No number satisfies both min and max.", "Make max equal to or greater than min, with a whole number between them when integer is true.");
  }
  const shortest = rules.minLength ?? (type === "password" ? PASSWORD_MIN_LENGTH : 1);
  if (rules.maxLength !== undefined && rules.maxLength < shortest) {
    reject("maxLength", `maxLength must be at least ${shortest} for this field.`, type === "password" && rules.minLength === undefined ? "A password needs 8 characters by default. Raise maxLength or set minLength." : "Make maxLength equal to or greater than minLength.");
  }
  if (rules.minItems !== undefined && rules.maxItems !== undefined && rules.maxItems < rules.minItems) {
    reject("maxItems", "maxItems must be equal to or greater than minItems.", "Raise maxItems or lower minItems.");
  }
  return rules;
}

interface Scope {
  path: Array<string | number>;
  /** How many objects and arrays contain this list. */
  depth: number;
  /** The list describes an array row, or an object somewhere inside one. */
  inRow: boolean;
  /** The list describes the array row itself. */
  isRow: boolean;
  total: { count: number };
}

function validateFieldList(value: unknown[], scope: Scope, issues: FieldSpecIssue[]): FieldSpec[] {
  const names = new Set<string>();
  const fields: FieldSpec[] = [];
  value.forEach((candidate, index) => {
    const path = [...scope.path, index];
    scope.total.count += 1;
    if (!isRecord(candidate)) {
      issues.push(issue(path, "invalid_type", "Each field must be an object.", "Use { name, type?, label?, optional?, options? }."));
      return;
    }
    for (const property of Object.keys(candidate)) {
      if (!FIELD_PROPERTIES.has(property)) {
        issues.push(issue([...path, property], "invalid_field", "Unknown field property.", `Use ${[...FIELD_PROPERTIES].join(", ")}.`));
      }
    }
    const { name, type = "text", label, optional = false, options } = candidate;
    const nameIsValid = typeof name === "string" && SAFE_FIELD_NAME.test(name) && !RESERVED_FIELD_NAMES.has(name);
    if (!nameIsValid) {
      issues.push(issue([...path, "name"], "invalid_name", "name must be a safe, unreserved field key without dots.", "Use camelCase such as email or deliveryDate. Avoid dots, brackets, Object.prototype names, and form. Use an object field for nested values."));
    } else if (scope.isRow && name === "value") {
      // AutoForm reads a row field called "value" as a list of plain values.
      issues.push(issue([...path, "name"], "invalid_name", 'An array row cannot have a field called "value".', "Use a more specific name such as amount."));
    } else if (names.has(name)) {
      issues.push(issue([...path, "name"], "duplicate_name", `Duplicate field name "${name}".`, "Give every field in the same list a unique name."));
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

    const isContainer = type === "object" || type === "array";
    let children: FieldSpec[] | undefined;
    if (isContainer) {
      if (optional === true) {
        issues.push(issue([...path, "optional"], "invalid_rule", `An ${type} cannot be optional.`, type === "array" ? "An array without minItems already accepts no rows. Remove optional." : "Mark the fields inside the object as optional."));
      }
      if (type === "array" && scope.inRow) {
        issues.push(issue([...path, "type"], "invalid_field", "An array row cannot contain another array.", "Generate the inner list as its own form, or see the field-arrays topic."));
      } else if (scope.depth >= MAX_NESTING) {
        issues.push(issue([...path, "type"], "invalid_field", `Objects and arrays can be nested ${MAX_NESTING} levels deep.`, "Move these fields up a level."));
      } else if (!Array.isArray(candidate.fields) || candidate.fields.length === 0 || candidate.fields.length > MAX_FIELDS) {
        issues.push(issue([...path, "fields"], "invalid_field", `An ${type} needs its own list of fields.`, type === "array" ? "Pass the fields of one row, for example fields: [{ name: \"sku\" }]." : "Pass the grouped fields, for example fields: [{ name: \"city\" }]."));
      } else {
        children = validateFieldList(candidate.fields, {
          path: [...path, "fields"], depth: scope.depth + 1, inRow: scope.inRow || type === "array", isRow: type === "array", total: scope.total,
        }, issues);
      }
    } else if (candidate.fields !== undefined) {
      issues.push(issue([...path, "fields"], "invalid_field", "Only an object or array accepts fields.", "Remove fields or set type to object or array."));
    }
    const rules = typeIsValid ? validateRules(candidate, type as FieldType, path, issues) : {};

    if (nameIsValid && typeIsValid && labelIsValid && typeof optional === "boolean") {
      fields.push({
        name,
        type: type as FieldType,
        ...(label === undefined ? {} : { label: label.trim() }),
        ...(optional && { optional: true }),
        ...(isSelect && { options: normalizedOptions }),
        ...rules,
        ...(children && { fields: children }),
      });
    }
  });
  return fields;
}

/** Validate untrusted MCP arguments without evaluating or importing user code. */
export function validateFields(value: unknown): FieldSpecValidation {
  if (!Array.isArray(value)) {
    return { ok: false, issues: [issue([], "invalid_type", "fields must be an array.", "Pass an array of field objects.")] };
  }
  if (value.length === 0 || value.length > MAX_FIELDS) {
    return { ok: false, issues: [issue([], "invalid_field", "fields must contain between 1 and 100 fields.", "Use at least one and no more than 100 fields.")] };
  }
  const issues: FieldSpecIssue[] = [];
  const total = { count: 0 };
  const fields = validateFieldList(value, { path: [], depth: 0, inRow: false, isRow: false, total }, issues);
  if (total.count > MAX_FIELDS) {
    issues.push(issue([], "invalid_field", "A form can have at most 100 fields, including nested ones.", "Split the form into smaller parts."));
  }
  return issues.length > 0 ? { ok: false, issues } : { ok: true, fields };
}

/** The shortest text a field accepts when it is not left empty. */
export function shortestLength(field: FieldSpec): number {
  return field.minLength ?? (field.type === "password" ? PASSWORD_MIN_LENGTH : 1);
}

function objectSchema(fields: FieldSpec[]): Record<string, unknown> {
  const required = fields.filter((field) => !field.optional).map((field) => field.name);
  return {
    type: "object",
    properties: Object.fromEntries(fields.map((field) => [field.name, fieldSchema(field)])),
    ...(required.length === 0 ? {} : { required }),
  };
}

function fieldSchema(field: FieldSpec): Record<string, unknown> {
  const title = field.label ?? humanize(field.name);
  const text = {
    type: "string",
    minLength: shortestLength(field),
    ...(field.maxLength !== undefined && { maxLength: field.maxLength }),
  };
  let schema: Record<string, unknown>;
  switch (field.type) {
    case "number":
      schema = {
        type: field.integer ? "integer" : "number",
        ...(field.min !== undefined && { minimum: field.min }),
        ...(field.max !== undefined && { maximum: field.max }),
      };
      break;
    case "checkbox": schema = { type: "boolean" }; break;
    case "email": schema = { ...text, format: "email" }; break;
    case "url": schema = { ...text, format: "uri" }; break;
    case "date": schema = { type: "string", format: "date" }; break;
    case "select": schema = { type: "string", enum: field.options }; break;
    case "object": schema = objectSchema(field.fields!); break;
    case "array":
      schema = {
        type: "array",
        items: objectSchema(field.fields!),
        ...(field.minItems !== undefined && { minItems: field.minItems }),
        ...(field.maxItems !== undefined && { maxItems: field.maxItems }),
      };
      break;
    default: schema = text;
  }
  return field.optional && field.type !== "checkbox"
    ? { anyOf: [{ type: "string", maxLength: 0 }, schema], title }
    : { ...schema, title };
}

/** Convert the same field description into a JSON Schema for data validation tools. */
export function fieldsToJsonSchema(fields: FieldSpec[]): Record<string, unknown> {
  const validated = validateFields(fields);
  if (!validated.ok) throw new Error(validated.issues.map((entry) => entry.message).join(" "));
  return {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    ...objectSchema(validated.fields),
    // Zod objects strip unknown keys by default. Leaving this absent keeps the
    // portable input schema permissive, rather than rejecting data Zod accepts.
    "$comment": "Generated Zod object schemas strip unknown keys on parse.",
  };
}

export function humanize(name: string): string {
  return name.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim().replace(/\b\w/g, (character) => character.toUpperCase());
}

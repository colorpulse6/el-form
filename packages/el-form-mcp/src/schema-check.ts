import { Ajv, MissingRefError, type ErrorObject, type ValidateFunction } from "ajv";
import { Ajv2020 } from "ajv/dist/2020.js";
import formatsPlugin, { type FormatsPlugin } from "ajv-formats";
import type { AgentIssue } from "./diagnostics.js";

// ajv-formats publishes its callable plugin as both module.exports and default.
// Native Node ESM types and browser bundlers expose those shapes differently.
function unwrapFormats(plugin: FormatsPlugin | { default: FormatsPlugin }): FormatsPlugin {
  return typeof plugin === "function" ? plugin : plugin.default;
}
const addFormats = unwrapFormats(formatsPlugin);

export type SchemaCheckResult = {
  valid: boolean;
  stage: "schema" | "sample";
  issues: AgentIssue[];
};

type JsonSchema = boolean | Record<string, unknown>;
const DRAFT_7 = "http://json-schema.org/draft-07/schema#";
const DRAFT_2020_12 = "https://json-schema.org/draft/2020-12/schema";

function pointerPath(pointer: string, inspectedValue?: unknown): Array<string | number> {
  if (!pointer) return [];
  let current = inspectedValue;
  return pointer.slice(1).split("/").map((part) => {
    const unescaped = part.replace(/~1/g, "/").replace(/~0/g, "~");
    const segment: string | number = Array.isArray(current) && /^\d+$/.test(unescaped)
      ? Number(unescaped)
      : unescaped;
    if (typeof current === "object" && current !== null) {
      current = (current as Record<string | number, unknown>)[segment];
    } else {
      current = undefined;
    }
    return segment;
  });
}

function errorPath(error: ErrorObject, inspectedValue?: unknown): Array<string | number> {
  const path = pointerPath(error.instancePath, inspectedValue);
  const params = error.params as Record<string, unknown>;
  if (error.keyword === "required" && typeof params.missingProperty === "string") {
    path.push(params.missingProperty);
  }
  if (error.keyword === "additionalProperties" && typeof params.additionalProperty === "string") {
    path.push(params.additionalProperty);
  }
  return path;
}

function suggestion(error: ErrorObject, path: Array<string | number>): string {
  const target = path.length ? path.join(".") : "the form";
  const params = error.params as Record<string, unknown>;
  switch (error.keyword) {
    case "required":
      return `Add the required ${target} value.`;
    case "additionalProperties":
      return `Remove ${typeof params.additionalProperty === "string" ? params.additionalProperty : "the unrecognised field"} or allow it in the schema.`;
    case "type":
      return `Use ${typeof params.type === "string" ? params.type : "the expected"} value for ${target}.`;
    case "format":
      return `Use the required ${typeof params.format === "string" ? params.format : ""} format for ${target}.`.replace("  ", " ");
    case "pattern":
      return `Match the required pattern for ${target}.`;
    case "minLength":
      return `Enter at least ${params.limit} characters for ${target}.`;
    case "maxLength":
      return `Use at most ${params.limit} characters for ${target}.`;
    case "minimum":
      return `Use a value of at least ${params.limit} for ${target}.`;
    case "exclusiveMinimum":
      return `Use a value greater than ${params.limit} for ${target}.`;
    case "maximum":
      return `Use a value of at most ${params.limit} for ${target}.`;
    case "exclusiveMaximum":
      return `Use a value less than ${params.limit} for ${target}.`;
    case "multipleOf":
      return `Use a multiple of ${params.multipleOf} for ${target}.`;
    case "enum": {
      const choices = params.allowedValues;
      if (Array.isArray(choices) && choices.length <= 8 && choices.every(choice => typeof choice === "string" && choice.length <= 120)) {
        return `Choose one of ${choices.map(choice => JSON.stringify(choice)).join(", ")} for ${target}.`;
      }
      return `Choose an allowed value for ${target} from the schema's enum.`;
    }
    case "const":
      return `Use one of the allowed values for ${target}.`;
    default:
      return `Correct ${target} to satisfy ${error.keyword}.`;
  }
}

/**
 * Turns Ajv diagnostics into safe, value-free feedback for agents. The helper
 * returns diagnostics only. `inspectedValue` is used solely to distinguish
 * array indexes from numeric object keys; it is never returned.
 */
export function issuesFromAjv(
  errors: ErrorObject[] | null | undefined,
  inspectedValue?: unknown
): AgentIssue[] {
  return (errors ?? []).map((error) => {
    const path = errorPath(error, inspectedValue);
    return {
      path,
      code: error.keyword,
      message: error.message ?? `Failed ${error.keyword} validation.`,
      suggestion: suggestion(error, path),
    };
  });
}

function schemaIssue(code: string, message: string, suggestionText: string): SchemaCheckResult {
  return {
    valid: false,
    stage: "schema",
    issues: [{ path: [], code, message, suggestion: suggestionText }],
  };
}

function isJsonSchema(schema: unknown): schema is JsonSchema {
  return typeof schema === "boolean" || (typeof schema === "object" && schema !== null && !Array.isArray(schema));
}

function schemaDialect(schema: JsonSchema): typeof DRAFT_7 | typeof DRAFT_2020_12 | undefined {
  if (typeof schema === "boolean" || schema.$schema === undefined) return DRAFT_2020_12;
  if (typeof schema.$schema !== "string") return undefined;
  const uri = schema.$schema.replace(/^http:/, "https:").replace(/#$/, "");
  if (uri === "https://json-schema.org/draft-07/schema") return DRAFT_7;
  if (uri === DRAFT_2020_12) return DRAFT_2020_12;
  return undefined;
}

/**
 * Validates an in-memory JSON Schema and, when supplied, one in-memory sample.
 * It creates a short-lived Ajv instance for every call: no external loaders,
 * remote references, user functions, or schemas are retained between calls.
 */
export function checkSchema(schema: unknown, sample?: unknown): SchemaCheckResult {
  if (!isJsonSchema(schema)) {
    return schemaIssue("invalid_schema", "schema must be a JSON Schema object or boolean.", "Pass a JSON Schema object or true/false schema.");
  }
  const dialect = schemaDialect(schema);
  if (!dialect) {
    return schemaIssue("unsupported_dialect", "Only JSON Schema Draft-07 and Draft 2020-12 are supported.", "Set $schema to a supported local draft or omit it for Draft 2020-12.");
  }

  const Dialect = dialect === DRAFT_7 ? Ajv : Ajv2020;
  const ajv = new Dialect({
    allErrors: true,
    strictSchema: true,
    strictTypes: false,
    strictTuples: false,
    strictRequired: false,
    validateFormats: true,
    validateSchema: false, // Check explicitly below to return JSON Pointer paths.
  });
  addFormats(ajv);
  const document = typeof schema === "object" && schema.$schema !== undefined
    ? { ...schema, $schema: dialect }
    : schema;
  let validate: ValidateFunction;
  try {
    if (!ajv.validateSchema(document)) {
      return { stage: "schema", valid: false, issues: issuesFromAjv(ajv.errors, document) };
    }
    validate = ajv.compile(document);
  } catch (error) {
    const message = error instanceof Error ? error.message : "The schema could not be compiled.";
    const code = error instanceof MissingRefError ? "unresolved_reference" : "invalid_schema";
    return schemaIssue(code, message, code === "unresolved_reference" ? "Define the referenced schema locally with $defs or use a local $ref." : "Correct the schema keyword or value and try again.");
  }

  if ((validate as ValidateFunction & { $async?: boolean }).$async) {
    return schemaIssue(
      "unsupported_async_schema",
      "Async JSON Schema validation is not supported by this offline check.",
      "Use a synchronous JSON Schema here and run async checks in your application."
    );
  }

  if (sample === undefined) return { valid: true, stage: "schema", issues: [] };

  const valid = validate(sample);
  return {
    valid: Boolean(valid),
    stage: "sample",
    issues: valid ? [] : issuesFromAjv(validate.errors, sample),
  };
}

export interface AgentIssue {
  /** A field path. An empty array identifies a form-level issue. */
  path: Array<string | number>;
  /** A stable, machine-readable error category. */
  code: string;
  /** The original validator or form message. */
  message: string;
  /** A concise next action for an agent or developer. */
  suggestion: string;
}

export type ExplainErrorsResult =
  | { ok: true; issues: AgentIssue[] }
  | { ok: false; issues: AgentIssue[] };

function invalidArgument(message: string, suggestion: string): ExplainErrorsResult {
  return {
    ok: false,
    issues: [{ path: [], code: "invalid_input", message, suggestion }],
  };
}

function parseFlatPath(path: string): Array<string | number> {
  if (path === "" || path === "form") return [];
  const dotted = path.replace(/\[(\d+)\]/g, ".$1");
  return dotted.split(".").filter(Boolean).map((segment) => {
    return /^\d+$/.test(segment) ? Number(segment) : segment;
  });
}

function normalisePath(value: unknown): Array<string | number> | undefined {
  if (typeof value === "string") return parseFlatPath(value);
  if (!Array.isArray(value)) return undefined;

  const path: Array<string | number> = [];
  for (const segment of value) {
    if (typeof segment === "string" || typeof segment === "number") {
      path.push(segment);
    } else {
      return undefined;
    }
  }
  return path;
}

const COMMON_FORMATS: Record<string, string> = {
  email: "a valid email address, such as ada@example.com",
  url: "a complete URL, such as https://example.com",
  uuid: "a valid UUID",
  datetime: "an ISO date and time, such as 2026-02-28T09:30:00Z",
  date: "a date in YYYY-MM-DD form",
};

function isLimit(value: unknown): value is number | string {
  return typeof value === "number" || (typeof value === "string" && /^-?\d+$/.test(value));
}

function listChoices(value: unknown): string | undefined {
  if (!Array.isArray(value) || value.length === 0 || value.length > 8) return undefined;
  const short = value.every((choice) => ["string", "number", "boolean"].includes(typeof choice) && String(choice).length <= 120);
  return short ? value.map((choice) => JSON.stringify(choice)).join(", ") : undefined;
}

/** Zod 3 puts the measured kind in `type`. Zod 4 calls it `origin`. */
function limitSuggestion(issue: Record<string, unknown>, target: string, bound: "minimum" | "maximum"): string | undefined {
  const limit = issue[bound];
  if (!isLimit(limit)) return undefined;
  const kind = issue.origin ?? issue.type;
  const words = issue.exact === true ? "exactly" : bound === "minimum" ? "at least" : "at most";
  const units = (one: string) => (Number(limit) === 1 ? one : `${one}s`);
  if (kind === "string") {
    return bound === "minimum" && Number(limit) === 1
      ? `Enter a value for ${target}.`
      : `Use ${words} ${limit} ${units("character")} for ${target}.`;
  }
  if (kind === "array" || kind === "set") return `Provide ${words} ${limit} ${units("item")} in ${target}.`;
  if (kind === "date") return `Use ${bound === "minimum" ? "a later" : "an earlier"} date for ${target}.`;
  if (issue.exact !== true && issue.inclusive === false) return `Use a value ${bound === "minimum" ? "greater" : "less"} than ${limit} for ${target}.`;
  return `Use a value of ${words} ${limit} for ${target}.`;
}

/**
 * Suggest a repair from the details Zod attaches to an issue. Returns undefined
 * when the code is not Zod's, or the detail it depends on is missing.
 */
function zodSuggestion(issue: Record<string, unknown>, code: string, target: string): string | undefined {
  const expected = typeof issue.expected === "string" ? issue.expected : undefined;
  switch (code) {
    case "invalid_type":
      // Zod 3 reports `received`. Zod 4 only describes it in the message.
      if (issue.received === "undefined" || /received undefined|^Required$/.test(String(issue.message))) {
        return `Provide a value for ${target}${expected ? ` of type ${expected}` : ""}. Check that its default value and registered name match the schema.`;
      }
      if (expected === "integer" || expected === "int") return `Use a whole number for ${target}.`;
      if (expected === "number") return `Pass a number for ${target}, not text. A number input registered with El Form does this for you.`;
      return expected ? `Use a value of type ${expected} for ${target}.` : undefined;
    case "too_small": return limitSuggestion(issue, target, "minimum");
    case "too_big": return limitSuggestion(issue, target, "maximum");
    case "invalid_string":
    case "invalid_format": {
      const format = issue.format ?? issue.validation;
      if (format === "regex") return `Match the schema's pattern for ${target}.`;
      if (typeof format !== "string") return undefined;
      const example = Object.prototype.hasOwnProperty.call(COMMON_FORMATS, format) ? COMMON_FORMATS[format] : undefined;
      return example ? `For ${target}, enter ${example}.` : `Use the ${format} format for ${target}.`;
    }
    case "invalid_enum_value":
    case "invalid_value":
    case "invalid_literal":
    case "invalid_union_discriminator": {
      const choices = listChoices(issue.options ?? issue.values ?? (issue.expected === undefined ? undefined : [issue.expected]));
      return choices ? `Use one of these values for ${target}: ${choices}.` : `Choose a value the schema allows for ${target}.`;
    }
    case "unrecognized_keys": {
      const keys = listChoices(issue.keys);
      return `Remove ${keys ?? "the unrecognised keys"} from ${target}, or define ${Array.isArray(issue.keys) && issue.keys.length === 1 ? "it" : "them"} in the schema.`;
    }
    case "not_multiple_of": {
      const step = issue.divisor ?? issue.multipleOf;
      return isLimit(step) ? `Use a multiple of ${step} for ${target}.` : undefined;
    }
    case "invalid_union": return `Make ${target} match one of the shapes the schema accepts.`;
    case "invalid_date": return `Enter a real calendar date for ${target}.`;
    case "custom": return `Satisfy the custom rule described in the message for ${target}. JSON Schema checks do not include custom rules, so rerun the Zod schema.`;
    default: return undefined;
  }
}

function issueSuggestion(issue: Record<string, unknown>, code: string, path: Array<string | number>): string {
  const target = path.length === 0 ? "the form" : `the ${path.join(".")} field`;
  switch (code) {
    case "required":
      return `Provide a value for ${target}.`;
    case "type":
      return `Use the expected value type for ${target}.`;
    case "format":
      return `Use a value with the required format for ${target}.`;
    case "pattern":
      return `Match the required pattern for ${target}.`;
    case "additionalProperties":
      return "Remove the unrecognised field or allow it in the schema.";
    default:
      return zodSuggestion(issue, code, target) ?? `Correct ${target} and try validation again.`;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Converts El Form's flat error map or structured issues into a predictable,
 * agent-consumable representation. It deliberately does not accept data values.
 */
export function explainErrors(args: Record<string, unknown>): ExplainErrorsResult {
  const hasErrors = Object.prototype.hasOwnProperty.call(args, "errors");
  const hasIssues = Object.prototype.hasOwnProperty.call(args, "issues");

  if (hasErrors === hasIssues) {
    return invalidArgument(
      "Provide exactly one of errors or issues.",
      "Pass an El Form error map as errors, or structured issue objects as issues."
    );
  }

  if (hasErrors) {
    if (!isRecord(args.errors)) {
      return invalidArgument(
        "errors must be an object whose values are strings.",
        "Pass values such as { email: 'Enter a valid email' }."
      );
    }

    const issues: AgentIssue[] = [];
    for (const [key, message] of Object.entries(args.errors)) {
      if (typeof message !== "string" || message.trim() === "") {
        return invalidArgument(
          "Each errors value must be a non-empty string.",
          "Keep the validation message and omit fields without errors."
        );
      }
      const path = parseFlatPath(key);
      issues.push({
        path,
        code: "validation_error",
        message,
        suggestion: `Correct ${path.length === 0 ? "the form" : `the ${path.join(".")} field`} and validate again.`,
      });
    }
    return { ok: true, issues };
  }

  if (!Array.isArray(args.issues)) {
    return invalidArgument(
      "issues must be an array.",
      "Pass issues such as [{ path: ['email'], message: 'Enter a valid email' }]."
    );
  }

  const issues: AgentIssue[] = [];
  for (const value of args.issues) {
    if (!isRecord(value)) {
      return invalidArgument(
        "Each issue must be an object.",
        "Provide path, message, and optional code or suggestion fields."
      );
    }
    const path = normalisePath(value.path);
    if (path === undefined || typeof value.message !== "string" || value.message.trim() === "") {
      return invalidArgument(
        "Each issue needs a string or array path and a non-empty message.",
        "Use path: ['items', 0, 'name'] and keep the validator message."
      );
    }
    if (value.code !== undefined && typeof value.code !== "string") {
      return invalidArgument("Issue code must be a string.", "Use a stable string such as required or validation_error.");
    }
    if (value.suggestion !== undefined && typeof value.suggestion !== "string") {
      return invalidArgument("Issue suggestion must be a string.", "Provide a short corrective action.");
    }
    const code = typeof value.code === "string" && value.code ? value.code : "validation_error";
    issues.push({
      path,
      code,
      message: value.message,
      suggestion: typeof value.suggestion === "string" && value.suggestion
        ? value.suggestion
        : issueSuggestion(value, code, path),
    });
  }
  return { ok: true, issues };
}

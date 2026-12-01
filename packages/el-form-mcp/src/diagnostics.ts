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

function issueSuggestion(code: string, path: Array<string | number>): string {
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
      return `Correct ${target} and try validation again.`;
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
        : issueSuggestion(code, path),
    });
  }
  return { ok: true, issues };
}

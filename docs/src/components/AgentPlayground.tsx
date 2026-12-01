import { PlaygroundFieldset } from "./PlaygroundFieldset";
import { useId, useMemo, useRef, useState } from "react";
import {
  SCAFFOLD_THEMES,
  fieldsToJsonSchema,
  scaffoldForm,
  validateFields,
  type FieldSpec,
  type FieldSpecIssue,
  type ScaffoldApi,
  type ScaffoldTheme,
} from "el-form-mcp/scaffold";
import styles from "./AgentPlayground.module.css";

const DEFAULT_FIELDS = [
  "[",
  '  { "name": "workEmail", "type": "email", "label": "Work email" },',
  '  { "name": "role", "type": "select", "options": ["owner", "member"] },',
  '  { "name": "notes", "type": "textarea", "optional": true }',
  "]",
].join("\n");

type PlaygroundIssue = Omit<FieldSpecIssue, "code"> & { code: FieldSpecIssue["code"] | "invalid_json" };

type FieldResult =
  | { fields: FieldSpec[]; issues: [] }
  | { fields: []; issues: PlaygroundIssue[] };

function formatPath(path: Array<string | number>): string {
  return path.length === 0 ? "fields" : "fields." + path.join(".");
}

function parseFields(source: string): FieldResult {
  try {
    const result = validateFields(JSON.parse(source) as unknown);
    return result.ok ? { fields: result.fields, issues: [] } : { fields: [], issues: result.issues };
  } catch (error) {
    return {
      fields: [],
      issues: [{
        path: [],
        code: "invalid_json",
        message: error instanceof Error ? error.message : "The fields description is not valid JSON.",
        suggestion: "Use a JSON array of field objects.",
      }],
    };
  }
}

/**
 * A browser-safe view of the field generator used by the MCP server. It emits
 * text only. The documentation page never executes a generated component.
 */
export function AgentPlayground() {
  const instanceId = useId();
  const [source, setSource] = useState(DEFAULT_FIELDS);
  const [api, setApi] = useState<ScaffoldApi>("autoform");
  const [theme, setTheme] = useState<ScaffoldTheme>("dark");
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const copyAttempt = useRef(0);
  const apiId = instanceId + "-api";
  const themeId = instanceId + "-theme";
  const fieldsId = instanceId + "-fields";
  const helpId = instanceId + "-field-description-help";

  const result = useMemo(() => parseFields(source), [source]);
  const generated = useMemo(() => {
    if (result.issues.length > 0) return undefined;
    return {
      code: scaffoldForm(result.fields, api, api === "autoform" ? theme : undefined),
      schema: fieldsToJsonSchema(result.fields),
    };
  }, [api, result, theme]);

  const clearCopyStatus = () => {
    copyAttempt.current += 1;
    setCopyStatus("idle");
  };

  const reset = () => {
    setSource(DEFAULT_FIELDS);
    setApi("autoform");
    setTheme("dark");
    clearCopyStatus();
  };

  const copyCode = async () => {
    const attempt = copyAttempt.current + 1;
    copyAttempt.current = attempt;
    if (!generated || !navigator.clipboard?.writeText) {
      setCopyStatus("failed");
      return;
    }
    try {
      await navigator.clipboard.writeText(generated.code);
      if (copyAttempt.current === attempt) setCopyStatus("copied");
    } catch {
      if (copyAttempt.current === attempt) setCopyStatus("failed");
    }
  };

  return (
    <PlaygroundFieldset className={styles.playground} aria-labelledby={instanceId + "-title"}>
      <div className={styles.header}>
        <div>
          <h3 id={instanceId + "-title"}>Generate a form</h3>
          <p>Edit the field list to update the component and its input schema.</p>
        </div>
        <button type="button" className="button button--secondary" onClick={reset}>Reset example</button>
      </div>

      <div className={styles.controls}>
        <label htmlFor={apiId}>
          API
          <select aria-label="API" id={apiId} value={api} onChange={(event) => { setApi(event.target.value as ScaffoldApi); clearCopyStatus(); }}>
            <option value="autoform">AutoForm</option>
            <option value="useform">useForm</option>
          </select>
        </label>
        <label htmlFor={themeId}>
          Theme
          <select aria-label="Theme" id={themeId} value={theme} disabled={api === "useform"} onChange={(event) => { setTheme(event.target.value as ScaffoldTheme); clearCopyStatus(); }}>
            {SCAFFOLD_THEMES.map(option => <option key={option} value={option}>{option[0].toUpperCase() + option.slice(1)}</option>)}
          </select>
          <span className={styles.hint}>{api === "useform" ? "Themes apply to AutoForm." : "Used by the generated AutoForm."}</span>
        </label>
      </div>

      <div className={styles.grid}>
        <label className={styles.editorLabel} htmlFor={fieldsId}>
          Field description
          <textarea
            aria-describedby={helpId}
            aria-label="Field description"
            className={styles.editor}
            id={fieldsId}
            spellCheck={false}
            value={source}
            onChange={(event) => { setSource(event.target.value); clearCopyStatus(); }}
          />
          <span id={helpId} className={styles.hint}>A JSON array with flat, unique names. Select fields need an options array.</span>
        </label>

        {result.issues.length > 0 ? (
          <div className={styles.issues} role="alert" aria-live="polite">
            <h3>Fix the field description</h3>
            <ul>
              {result.issues.map((issue, index) => (
                <li key={formatPath(issue.path) + "-" + issue.code + "-" + index}>
                  <code>{formatPath(issue.path)}</code>
                  <span>{issue.message}</span>
                  <small>{issue.suggestion}</small>
                </li>
              ))}
            </ul>
            <p className={styles.schemaPending}>The generated component and input JSON Schema appear after these issues are fixed.</p>
          </div>
        ) : (
          <div className={styles.success} role="status" aria-live="polite">
            <h4>Fields validated</h4>
            <p>{result.fields.length} {result.fields.length === 1 ? "field" : "fields"} pass the MCP field contract. The component accepts an application-provided <code>onSubmit</code> callback.</p>
          </div>
        )}
      </div>

      {generated && (
        <div className={styles.output}>
          <div className={styles.outputHeader}>
            <div>
              <p className={styles.eyebrow}>Generated TSX</p>
              <h3>{api === "autoform" ? "AutoForm" + (theme === "default" ? "" : " · " + theme) : "useForm"}</h3>
            </div>
            <button type="button" className="button button--secondary button--sm" onClick={copyCode}>
              {copyStatus === "copied" ? "Copied" : "Copy TSX"}
            </button>
          </div>
          {copyStatus === "failed" && <p className={styles.copyError} role="status">Copy is unavailable in this browser. Select the code and copy it manually.</p>}
          <pre className={styles.code} aria-label="Generated TypeScript component"><code>{generated.code}</code></pre>
          <details className={styles.schema}>
            <summary>Input JSON Schema</summary>
            <pre aria-label="Generated input JSON Schema"><code>{JSON.stringify(generated.schema, null, 2)}</code></pre>
          </details>
        </div>
      )}
    </PlaygroundFieldset>
  );
}

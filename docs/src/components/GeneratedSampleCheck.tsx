import { useId, useState } from "react";
import type { ScaffoldVerification } from "el-form-mcp/scaffold";
import type { SchemaCheckResult } from "el-form-mcp/validate";
import styles from "./AgentPlayground.module.css";

type Receipt = {
  schema: object;
  source: string;
} & (
  | { state: "checking" }
  | { state: "invalid-json" | "unavailable"; message: string }
  | { state: "checked"; result: SchemaCheckResult }
);

interface Props {
  schema: object;
  examples: Pick<ScaffoldVerification, "validSample" | "invalidSample">;
}

export function GeneratedSampleCheck({ schema, examples }: Props) {
  const id = useId();
  const [edited, setEdited] = useState<string>();
  const [receipt, setReceipt] = useState<Receipt>();
  const source = edited ?? JSON.stringify(examples.validSample, null, 2);
  const shown = receipt?.schema === schema && receipt.source === source ? receipt : undefined;

  const invalid = shown?.state === "invalid-json" || (shown?.state === "checked" && !shown.result.valid);
  const errorId = id + "-error";

  function edit(text: string) {
    setEdited(text);
    setReceipt(undefined);
  }

  async function checkSample() {
    let sample: unknown;
    try {
      sample = JSON.parse(source);
    } catch {
      setReceipt({ schema, source, state: "invalid-json", message: "Enter valid JSON, then check the sample again." });
      return;
    }

    const pending: Receipt = { schema, source, state: "checking" };
    setReceipt(pending);
    try {
      const { checkSchema } = await import("el-form-mcp/validate");
      const result = checkSchema(schema, sample);
      setReceipt(current => current === pending ? { schema, source, state: "checked", result } : current);
    } catch {
      setReceipt(current => current === pending ? {
        schema, source, state: "unavailable", message: "The sample checker could not run in this browser. Try again.",
      } : current);
    }
  }

  return (
    <div className={styles.sample}>
      <label htmlFor={id}>Sample JSON</label>
      <textarea
        className={styles.editor}
        id={id}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        spellCheck={false}
        value={source}
        onChange={event => edit(event.target.value)}
      />
      <div className={styles.sampleActions}>
        <button type="button" className="button button--secondary button--sm" onClick={() => void checkSample()}>
          Check sample
        </button>
        <button type="button" className="button button--link button--sm" onClick={() => edit(JSON.stringify(examples.validSample, null, 2))}>
          Use valid example
        </button>
        {examples.invalidSample && (
          <button type="button" className="button button--link button--sm" onClick={() => edit(JSON.stringify(examples.invalidSample, null, 2))}>
            Use invalid example
          </button>
        )}
      </div>
      {shown?.state === "checking" && <p role="status">Checking sample…</p>}
      {shown?.state === "invalid-json" && <p id={errorId} role="alert">{shown.message}</p>}
      {shown?.state === "unavailable" && <p role="alert">{shown.message}</p>}
      {shown?.state === "checked" && (shown.result.valid ? (
        <p role="status">Sample passes the input JSON Schema.</p>
      ) : (
        <div className={styles.issues} id={errorId} role="alert">
          <strong>Sample failed validation</strong>
          <ul>
            {shown.result.issues.map((issue, i) => (
              <li key={i}>
                <code>{issue.path.length ? issue.path.join(".") : "form"}</code>
                <span>{issue.message}</span>
                <small>{issue.suggestion}</small>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

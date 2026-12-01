import { PlaygroundFieldset } from "./PlaygroundFieldset";
import { useEffect, useId, useMemo, useState } from "react";
import { useForm } from "el-form-react";
import { z } from "zod";
import styles from "./TransformPlayground.module.css";

type EditableQuantity = { quantity: string };
type ParsedQuantity = { quantity: number };

export type TransformSettings = {
  minimum: number;
  trimWhitespace: boolean;
};

export const DEFAULT_TRANSFORM_SETTINGS: TransformSettings = {
  minimum: 3,
  trimWhitespace: true,
};

function displayableMinimum(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(999, Math.trunc(value))) : 1;
}

export function createQuantitySchema(settings: TransformSettings) {
  const minimum = displayableMinimum(settings.minimum);
  return z.object({
    quantity: z
      .string()
      .transform((value) => (settings.trimWhitespace ? value.trim() : value))
      .refine((value) => /^\d+$/.test(value), "Enter a whole number")
      .transform(Number)
      .refine(Number.isSafeInteger, "Enter a safe whole number")
      .refine((value) => value >= minimum, `Enter ${minimum} or more`),
  });
}

export function transformPlaygroundSource(settings: TransformSettings): string {
  const minimum = displayableMinimum(settings.minimum);
  const normalise = settings.trimWhitespace ? "value.trim()" : "value";
  return `const schema = z.object({
  quantity: z.string()
    .transform(value => ${normalise})
    .refine(value => /^\\d+$/.test(value), "Enter a whole number")
    .transform(Number)
    .refine(Number.isSafeInteger, "Enter a safe whole number")
    .refine(value => value >= ${minimum}, "Enter ${minimum} or more"),
});

const form = useForm({ schema, defaultValues: { quantity: "" } });
form.handleSubmit(({ quantity }) => save(quantity));`;
}

function QuantityForm({ settings, idPrefix }: { settings: TransformSettings; idPrefix: string }) {
  const schema = useMemo(() => createQuantitySchema(settings), [settings]);
  const { register, handleSubmit, formState, reset } = useForm<EditableQuantity, ParsedQuantity>({
    schema,
    defaultValues: { quantity: "" },
  });
  const [submitted, setSubmitted] = useState<ParsedQuantity | undefined>();
  const error = formState.errors.quantity;
  const quantityId = `${idPrefix}-quantity`;
  const quantityHintId = `${quantityId}-hint`;
  const quantityErrorId = `${quantityId}-error`;

  useEffect(() => {
    setSubmitted(undefined);
  }, [settings.minimum, settings.trimWhitespace]);

  return (
    <div className={styles.content}>
      <form
        className={styles.form}
        noValidate
        onSubmit={handleSubmit((result) => setSubmitted(result))}
      >
        <label className={styles.field} htmlFor={quantityId}>
          Quantity to transform
          <input
            id={quantityId}
            inputMode="numeric"
            autoComplete="off"
            aria-describedby={error ? quantityErrorId : quantityHintId}
            aria-invalid={error ? true : undefined}
            {...register("quantity")}
          />
        </label>
        <p className={styles.hint} id={quantityHintId}>
          Edit a string. A valid submit delivers a number that is at least {settings.minimum}.
        </p>
        {error && (
          <p className={styles.error} id={quantityErrorId} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <button className={styles.primary} type="submit">
            Submit parsed number
          </button>
          <button
            className={styles.secondary}
            type="button"
            onClick={() => {
              reset({ values: { quantity: "" } });
              setSubmitted(undefined);
            }}
          >
            Reset
          </button>
        </div>
      </form>

      <div className={styles.panel} aria-live="polite">
        <h3>What the form holds while you edit</h3>
        <pre className={styles.output} aria-label="Editable input JSON">
          {JSON.stringify({ quantity: formState.values.quantity ?? "" }, null, 2)}
        </pre>
      </div>

      <div className={styles.panel} aria-live="polite">
        <h3>What a valid callback receives</h3>
        <p>{submitted ? "Last successful submit" : "No valid submission yet"}</p>
        <pre className={`${styles.output}${submitted ? ` ${styles.success}` : ""}`} aria-label="Parsed output JSON">
          {submitted ? JSON.stringify(submitted, null, 2) : "Waiting for a valid submission"}
        </pre>
      </div>

      <div className={`${styles.panel} ${styles.sourcePanel}`}>
        <h3>Schema used by this lab</h3>
        <pre className={styles.source} aria-label="Transform source code">
          {transformPlaygroundSource(settings)}
        </pre>
      </div>
    </div>
  );
}

/** A local P8 demonstration. The real El Form hook keeps editable input and parsed output distinct. */
export function TransformPlayground() {
  const [settings, setSettings] = useState(DEFAULT_TRANSFORM_SETTINGS);
  const instanceId = useId();
  const minimum = displayableMinimum(settings.minimum);
  const activeSettings = { ...settings, minimum };
  const headingId = `${instanceId}-title`;
  const minimumId = `${instanceId}-minimum`;
  const trimId = `${instanceId}-trim`;

  return (
    <PlaygroundFieldset className={styles.playground} aria-labelledby={headingId}>
      <div className={styles.header}>
        <div>
          <h3 id={headingId}>Input text, parsed output</h3>
          <p>Try an invalid value, then correct it. The field keeps text while the submit callback receives a number.</p>
        </div>
      </div>
      <div className={styles.settings}>
        <label className={styles.setting} htmlFor={minimumId}>
          Minimum accepted number
          <input
            id={minimumId}
            min={1}
            max={999}
            type="number"
            value={minimum}
            onChange={(event) => setSettings((current) => ({ ...current, minimum: Number(event.target.value) }))}
          />
        </label>
        <label className={styles.check} htmlFor={trimId}>
          <input
            checked={settings.trimWhitespace}
            id={trimId}
            type="checkbox"
            onChange={(event) => setSettings((current) => ({ ...current, trimWhitespace: event.target.checked }))}
          />
          Trim whitespace before parsing
        </label>
      </div>
      <QuantityForm idPrefix={instanceId} settings={activeSettings} />
    </PlaygroundFieldset>
  );
}

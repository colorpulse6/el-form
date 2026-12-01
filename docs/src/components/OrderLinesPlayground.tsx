import { useId, useState } from "react";
import { FormProvider, useField, useFieldArray, useForm, useFormContext } from "el-form-react-hooks";
import { z } from "zod";
import { PlaygroundFieldset } from "./PlaygroundFieldset";
import styles from "./OrderLinesPlayground.module.css";

const orderSchema = z.object({
  lines: z.array(z.object({
    item: z.string().trim().min(1, "Enter an item name."),
    quantity: z.string().trim().regex(/^\d{1,3}$/, "Enter one to three digits.").transform(Number),
  })).min(1),
}).transform(({ lines }) => ({
  lines,
  totalUnits: lines.reduce((total, line) => total + line.quantity, 0),
}));

type Draft = z.input<typeof orderSchema>;
type Order = z.output<typeof orderSchema>;
type FieldName = `lines.${number}.item` | `lines.${number}.quantity`;

function LineInput({ name, label, numeric }: { name: FieldName; label: string; numeric?: boolean }) {
  const id = useId();
  const { form } = useFormContext<Draft, Order>();
  const { error, touched } = useField<Draft, FieldName>(name);
  const errorId = touched && error ? id + "-error" : undefined;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      <input id={id} {...form.register(name)} inputMode={numeric ? "numeric" : "text"}
        aria-invalid={errorId ? true : undefined} aria-describedby={errorId} />
      {errorId && <span id={errorId} role="alert">{error}</span>}
    </div>
  );
}

function Lines() {
  const { fields, append, move, remove } = useFieldArray<Draft, "lines">({ name: "lines" });
  return <>
    {fields.map((field, index) => (
      <fieldset key={field.id} className={styles.line}>
        <legend>Line {index + 1}</legend>
        <LineInput label="Item" name={`lines.${index}.item`} />
        <LineInput label="Quantity" name={`lines.${index}.quantity`} numeric />
        <div className={styles.actions}>
          <button type="button" className="button button--secondary button--sm" disabled={index === 0}
            onClick={() => move(index, index - 1)}>Move up</button>
          <button type="button" className="button button--secondary button--sm" disabled={fields.length === 1}
            onClick={() => remove(index)}>Remove</button>
        </div>
      </fieldset>
    ))}
    <button type="button" className="button button--secondary" onClick={() => append({ item: "", quantity: "1" })}>Add line</button>
  </>;
}

export function OrderLinesPlayground() {
  const title = useId();
  const [submitted, setSubmitted] = useState<Order>();
  const form = useForm({
    schema: orderSchema,
    defaultValues: { lines: [{ item: "Notebook", quantity: "02" }] },
  });
  return (
    <FormProvider form={form}>
      <form aria-labelledby={title} noValidate onSubmit={form.handleSubmit(setSubmitted)} className={styles.order}>
        <PlaygroundFieldset className={styles.editor}>
          <legend id={title}>Order editor</legend>
          <p>Enter quantities as text. Submit to see each number and the total units.</p>
          <Lines />
          <button type="submit" className="button button--secondary">Submit order</button>
        </PlaygroundFieldset>
        <div className={styles.receipt}>
          <h3>Last submitted order</h3>
          <output aria-live="polite">{submitted ? <code>{JSON.stringify(submitted, null, 2)}</code> : "No submission yet."}</output>
        </div>
      </form>
    </FormProvider>
  );
}

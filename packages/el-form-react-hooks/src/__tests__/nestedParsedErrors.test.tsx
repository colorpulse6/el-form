import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { FormProvider, useField, useForm, useFormContext } from "..";

const schema = z.object({
  rows: z.array(z.object({
    amount: z.string().regex(/^\d+$/, "Enter digits").transform(Number),
  })),
});
type Input = z.input<typeof schema>;
type Output = z.output<typeof schema>;
type Name = "rows.0.amount";

function Amount({ name }: { name: Name }) {
  const { form } = useFormContext<Input, Output>();
  const field = useField<Input, Name>(name);
  return <>
    <label>Amount<input {...form.register(name)} /></label>
    {field.touched && field.error && <p role="alert">{field.error}</p>}
  </>;
}

const relaxedSchema = z.object({ rows: z.array(z.object({ amount: z.string().transform(() => 0) })) });

function Order({ name, save, relaxed = false }: { name: Name; save: (value: Output) => void; relaxed?: boolean }) {
  const form = useForm({ schema: relaxed ? relaxedSchema : schema, defaultValues: { rows: [{ amount: "x" }] } });
  const [status, setStatus] = React.useState("");
  return <FormProvider form={form}>
    <form onSubmit={form.handleSubmit(save)}>
      <Amount name={name} />
      <button type="button" onClick={async () => setStatus(await form.trigger(name) ? "valid" : "invalid")}>Check amount</button>
      <button>Save</button>
      <output>{status}</output>
      <output aria-label="Field validity">{form.isFieldValid(name) ? "valid field" : "invalid field"}</output>
      <output aria-label="Error count">{form.getErrorCount()}</output>
    </form>
  </FormProvider>;
}


afterEach(cleanup);
describe.each(["rows.0.amount", "rows[0].amount"] as const)("parsed errors for %s", spelling => {
  // Public TypeScript paths are dotted. Existing JavaScript consumers can
  // still register the equivalent bracket spelling at runtime.
  const name = spelling as Name;
  it("rejects a targeted check at the editable field", async () => {
    const { rerender } = render(<Order name={name} save={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Check amount" }));
    await screen.findByText("invalid");
    expect(screen.getByLabelText("Field validity").textContent).toBe("invalid field");
    expect(screen.getByLabelText("Error count").textContent).toBe("1");
    rerender(<Order name={name} relaxed save={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Check amount" }));
    await screen.findByText("valid");
    expect(screen.getByLabelText("Error count").textContent).toBe("0");
  });

  it("shows and focuses an invalid row and submits the repaired quantity", async () => {
    const save = vi.fn();
    render(<Order name={name} save={save} />);
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Enter digits");
    expect(document.activeElement).toBe(input);
    expect(save).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "00" } });
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ rows: [{ amount: 0 }] }));
    expect(input.value).toBe("00");
  });
});

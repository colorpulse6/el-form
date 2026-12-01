import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";
import { FormProvider, useField, useForm } from "..";

type Input = { lines: Array<{ quantity: string }> };
const path = "lines.0.quantity" as const;
const schema = z.object({
  lines: z.array(z.object({ quantity: z.string().min(1, "Quantity is required") })),
});

afterEach(cleanup);

function RowState() {
  const field = useField<Input, typeof path>(path);
  return (
    <output data-testid="hook-state">
      {JSON.stringify({ value: field.value, touched: field.touched, error: field.error })}
    </output>
  );
}

describe("nested row public field state", () => {
  it("keeps parsed-submit metadata, imperative methods, and useField in sync", async () => {
    function Demo() {
      const form = useForm<Input>({
        schema,
        defaultValues: { lines: [{ quantity: "" }] },
      });
      const state = form.getFieldState(path);
      return (
        <FormProvider form={form}>
          <form onSubmit={form.handleSubmit(() => undefined)}>
            <input aria-label="quantity" {...form.register(path)} />
            <button type="submit">Submit</button>
          </form>
          <RowState />
          <output data-testid="imperative-state">
            {JSON.stringify({
              value: form.watch(path),
              touched: state.isTouched,
              error: state.error,
              valid: form.isFieldValid(path),
            })}
          </output>
          <button type="button" onClick={() => form.markFieldUntouched(path)}>Untouch</button>
          <button type="button" onClick={() => form.markFieldTouched(path)}>Touch</button>
          <button type="button" onClick={() => form.setError(path, "Manual row error")}>Set error</button>
          <button type="button" onClick={() => form.clearErrors(path)}>Clear error</button>
          <button type="button" onClick={() => form.resetField(path)}>Reset row</button>
        </FormProvider>
      );
    }

    render(<Demo />);
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(JSON.parse(screen.getByTestId("hook-state").textContent!)).toEqual({
      value: "", touched: true, error: "Quantity is required",
    }));
    expect(JSON.parse(screen.getByTestId("imperative-state").textContent!)).toMatchObject({
      value: "", touched: true, error: "Quantity is required", valid: false,
    });

    fireEvent.click(screen.getByText("Untouch"));
    await waitFor(() => expect(JSON.parse(screen.getByTestId("hook-state").textContent!)).toMatchObject({ touched: false }));
    expect(JSON.parse(screen.getByTestId("imperative-state").textContent!)).toMatchObject({ touched: false });

    fireEvent.click(screen.getByText("Touch"));
    await waitFor(() => expect(JSON.parse(screen.getByTestId("hook-state").textContent!)).toMatchObject({ touched: true }));

    fireEvent.click(screen.getByText("Set error"));
    await waitFor(() => expect(JSON.parse(screen.getByTestId("hook-state").textContent!)).toMatchObject({ error: "Manual row error" }));
    expect(JSON.parse(screen.getByTestId("imperative-state").textContent!)).toMatchObject({ error: "Manual row error", valid: false });

    fireEvent.click(screen.getByText("Clear error"));
    await waitFor(() => expect(JSON.parse(screen.getByTestId("hook-state").textContent!)).not.toHaveProperty("error"));
    expect(JSON.parse(screen.getByTestId("imperative-state").textContent!)).toMatchObject({ valid: true });

    fireEvent.change(screen.getByLabelText("quantity"), { target: { value: "7" } });
    fireEvent.click(screen.getByText("Set error"));
    fireEvent.click(screen.getByText("Reset row"));
    await act(async () => undefined);
    expect(JSON.parse(screen.getByTestId("hook-state").textContent!)).toEqual({ value: "" });
    expect(JSON.parse(screen.getByTestId("imperative-state").textContent!)).toMatchObject({
      value: "", touched: false, valid: true,
    });
  });
});

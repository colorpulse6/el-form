import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as v from "valibot";
import * as yup from "yup";
import { z } from "zod";
import { useForm, type StandardFormSchema } from "..";

type RawValues = { quantity: string };

beforeEach(cleanup);

function standardResult<Output>(value: Output): StandardFormSchema<RawValues, Output> {
  return { "~standard": { validate: () => ({ value }) } };
}

describe("explicit Standard Schema submissions", () => {
  it("passes real Valibot parsed output from registered inputs to the callback", async () => {
    const schema = v.object({ quantity: v.pipe(v.string(), v.transform(Number)) });
    const onValid = vi.fn();

    function Demo() {
      const form = useForm({ schema, defaultValues: { quantity: "2" } });
      return (
        <form onSubmit={form.handleSubmit(onValid)}>
          <input aria-label="quantity" {...form.register("quantity")} />
          <button type="submit">Submit</button>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.change(screen.getByLabelText("quantity"), { target: { value: "7" } });
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(onValid).toHaveBeenCalledWith({ quantity: 7 }));
  });

  it("maps a nested real Valibot Standard Schema issue when triggering one field", async () => {
    const schema = v.object({
      payment: v.object({ amount: v.pipe(v.string(), v.minLength(1, "Amount required")) }),
    });
    let trigger!: () => Promise<boolean>;

    function Demo() {
      const form = useForm({ schema, defaultValues: { payment: { amount: "" } } });
      trigger = () => form.trigger("payment.amount");
      return <output>{JSON.stringify(form.formState.errors)}</output>;
    }

    render(<Demo />);
    await act(async () => expect(await trigger()).toBe(false));
    expect(JSON.parse(screen.getByRole("status").textContent!)).toEqual({
      "payment.amount": "Amount required",
    });
  });

  it("validates a typed nested trigger against an explicit Zod schema", async () => {
    const schema = z.object({
      payment: z.object({ amount: z.string().min(1, "Amount required") }),
    });
    let trigger!: () => Promise<boolean>;

    function Demo() {
      const form = useForm({ schema, defaultValues: { payment: { amount: "" } } });
      trigger = () => form.trigger("payment.amount");
      return <output>{JSON.stringify(form.formState.errors)}</output>;
    }

    render(<Demo />);
    await act(async () => expect(await trigger()).toBe(false));
    expect(JSON.parse(screen.getByRole("status").textContent!)).toEqual({
      "payment.amount": "Amount required",
    });
  });

  it("treats numeric zero as a targeted top-level trigger", async () => {
    const schema = z.object({ "0": z.string().min(1, "Zero required") });
    let trigger!: () => Promise<boolean>;

    function Demo() {
      const form = useForm<{ 0: string }>({ schema, defaultValues: { 0: "" } });
      trigger = () => form.trigger(0);
      return <output>{JSON.stringify(form.formState.errors)}</output>;
    }

    render(<Demo />);
    await act(async () => expect(await trigger()).toBe(false));
    expect(JSON.parse(screen.getByRole("status").textContent!)).toEqual({ 0: "Zero required" });
  });

  it("uses real Yup Standard Schema output", async () => {
    const schema = yup.object({ quantity: yup.number().required() });
    const onValid = vi.fn();
    let submit!: () => Promise<unknown>;

    function Demo() {
      const form = useForm({ schema, defaultValues: { quantity: 4 }, onSubmit: onValid });
      submit = form.submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => expect(await submit()).toEqual({ success: true, data: { quantity: 4 } }));
    expect(onValid).toHaveBeenCalledWith({ quantity: 4 });
  });

  it("awaits a rejected async Yup Standard Schema validation", async () => {
    const schema = yup.object({
      username: yup.string().test("available", "Username is taken", async () => false),
    });
    const onValid = vi.fn();
    let submit!: () => Promise<unknown>;

    function Demo() {
      submit = useForm({ schema, defaultValues: { username: "ada" }, onSubmit: onValid }).submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => expect(await submit()).toEqual({
      success: false,
      errors: { username: "Username is taken" },
    }));
    expect(onValid).not.toHaveBeenCalled();
  });

  it.each([
    ["zero", 0],
    ["false", false],
    ["null", null],
    ["undefined", undefined],
  ] as const)("preserves a Standard Schema %s output", async (_name, output) => {
    const onValid = vi.fn();
    let submit!: () => Promise<unknown>;

    function Demo() {
      submit = useForm({
        schema: standardResult(output),
        defaultValues: { quantity: "ignored" },
        onSubmit: onValid,
      }).submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => expect(await submit()).toEqual({ success: true, data: output }));
    expect(onValid).toHaveBeenCalledWith(output);
  });

  it("uses the form error for a Standard Schema issue without a path", async () => {
    const schema: StandardFormSchema<RawValues, RawValues> = {
      "~standard": { validate: () => ({ issues: [{ message: "Not allowed" }] }) },
    };
    let submit!: () => Promise<unknown>;

    function Demo() {
      submit = useForm({ schema, defaultValues: { quantity: "7" } }).submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => expect(await submit()).toEqual({
      success: false,
      errors: { form: "Not allowed" },
    }));
  });

  it("rejects malformed Standard Schema results and rejected validation", async () => {
    const malformed: StandardFormSchema<RawValues, RawValues> = {
      "~standard": { validate: () => ({}) as never },
    };
    const rejected: StandardFormSchema<RawValues, RawValues> = {
      "~standard": { validate: () => Promise.reject(new Error("Validator unavailable")) },
    };
    let submitMalformed!: () => Promise<unknown>;
    let submitRejected!: () => Promise<unknown>;

    function Demo() {
      submitMalformed = useForm({ schema: malformed, defaultValues: { quantity: "7" } }).submitAsync;
      submitRejected = useForm({ schema: rejected, defaultValues: { quantity: "7" } }).submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => expect(await submitMalformed()).toEqual({
      success: false,
      errors: { form: "Standard Schema returned neither value nor issues" },
    }));
    await act(async () => expect(await submitRejected()).toEqual({
      success: false,
      errors: { form: "Validator unavailable" },
    }));
  });

  it.each([
    ["empty issue", { issues: [{}] }],
    ["empty issue list", { issues: [] }],
    ["null issues", { issues: null }],
    ["invalid path key", { issues: [{ message: "Invalid", path: [{ key: null }] }] }],
  ])("rejects a Standard Schema result with %s", async (_name, result) => {
    const schema: StandardFormSchema<RawValues, RawValues> = {
      "~standard": { validate: () => result as never },
    };
    const onValid = vi.fn();
    let submit!: () => Promise<unknown>;

    function Demo() {
      submit = useForm({ schema, defaultValues: { quantity: "7" }, onSubmit: onValid }).submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => expect(await submit()).toEqual({
      success: false,
      errors: { form: "Standard Schema returned malformed issues" },
    }));
    expect(onValid).not.toHaveBeenCalled();
  });
});

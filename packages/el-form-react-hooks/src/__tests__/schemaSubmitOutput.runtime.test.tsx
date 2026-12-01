import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { useForm } from "..";

type RawValues = { amount: string };
type ParsedValues = { cents: number };

const parsedSchema = z
  .object({ amount: z.string().regex(/^\d+$/) })
  .transform(({ amount }): ParsedValues => ({ cents: Number(amount) * 100 }));

beforeEach(cleanup);

describe("schema submit output", () => {
  it("passes the parsed Zod output to a handleSubmit callback", async () => {
    const onValid = vi.fn();

    function Demo() {
      const form = useForm<RawValues, ParsedValues>({
        defaultValues: { amount: "12" },
        schema: parsedSchema,
      });
      return (
        <form onSubmit={form.handleSubmit(onValid)}>
          <input aria-label="amount" {...form.register("amount")} />
          <button type="submit">Submit</button>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(onValid).toHaveBeenCalledWith({ cents: 1200 }));
  });

  it("returns parsed Zod output from submitAsync and gives it to options.onSubmit", async () => {
    const onSubmit = vi.fn();
    let submitAsync!: () => Promise<unknown>;

    function Demo() {
      const form = useForm<RawValues, ParsedValues>({
        defaultValues: { amount: "7" },
        schema: parsedSchema,
        onSubmit,
      });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await submitAsync();
    });

    expect(result).toEqual({ success: true, data: { cents: 700 } });
    expect(onSubmit).toHaveBeenCalledWith({ cents: 700 });
  });

  it("passes parsed Zod output to options.onSubmit from submit", async () => {
    const onSubmit = vi.fn();
    let submit!: () => Promise<void>;

    function Demo() {
      const form = useForm<RawValues, ParsedValues>({
        defaultValues: { amount: "3" },
        schema: parsedSchema,
        onSubmit,
      });
      submit = form.submit;
      return null;
    }

    render(<Demo />);

    await act(async () => {
      await submit();
    });

    expect(onSubmit).toHaveBeenCalledWith({ cents: 300 });
  });

  it("rejects invalid schema input without calling options.onSubmit", async () => {
    const onSubmit = vi.fn();
    let submitAsync!: () => Promise<unknown>;

    function Demo() {
      const form = useForm<RawValues, ParsedValues>({
        defaultValues: { amount: "not-a-number" },
        schema: parsedSchema,
        onSubmit,
      });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await submitAsync();
    });

    expect(result).toMatchObject({ success: false });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("uses transformed output from a validators-only Zod schema", async () => {
    const onSubmit = vi.fn();
    let submitAsync!: () => Promise<unknown>;

    function Demo() {
      const form = useForm({
        defaultValues: { amount: "5" },
        validators: { onChange: parsedSchema } as any,
        onSubmit,
      });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await submitAsync();
    });

    expect(result).toEqual({ success: true, data: { cents: 500 } });
    expect(onSubmit).toHaveBeenCalledWith({ cents: 500 });
  });

  it("parses a shared validators schema only once when it is configured for multiple events", async () => {
    const transform = vi.fn((amount: string): ParsedValues => ({
      cents: Number(amount) * 100,
    }));
    const sharedSchema = z
      .object({ amount: z.string().regex(/^\d+$/) })
      .transform(({ amount }) => transform(amount));
    const onSubmit = vi.fn();
    let submitAsync!: () => Promise<unknown>;

    function Demo() {
      const form = useForm({
        defaultValues: { amount: "4" },
        validators: {
          onChange: sharedSchema,
          onSubmit: sharedSchema,
        } as any,
        onSubmit,
      });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await submitAsync();
    });

    expect(result).toEqual({ success: true, data: { cents: 400 } });
    expect(onSubmit).toHaveBeenCalledWith({ cents: 400 });
    expect(transform).toHaveBeenCalledTimes(1);
  });

  it("awaits an async Zod transform once and uses its parsed output", async () => {
    const transform = vi.fn(async (amount: string): Promise<ParsedValues> => ({
      cents: Number(amount) * 100,
    }));
    const asyncSchema = z
      .object({ amount: z.string().regex(/^\d+$/) })
      .transform(async ({ amount }) => transform(amount));
    const onSubmit = vi.fn();
    let submitAsync!: () => Promise<unknown>;

    function Demo() {
      const form = useForm<RawValues, ParsedValues>({
        defaultValues: { amount: "9" },
        schema: asyncSchema,
        onSubmit,
      });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await submitAsync();
    });

    expect(result).toEqual({ success: true, data: { cents: 900 } });
    expect(onSubmit).toHaveBeenCalledWith({ cents: 900 });
    expect(transform).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["zero", z.object({ amount: z.string() }).transform(() => 0), 0],
    ["undefined", z.object({ amount: z.string() }).transform(() => undefined), undefined],
  ] as const)("preserves a %s parsed output", async (_name, schema, output) => {
    const onSubmit = vi.fn();
    let submitAsync!: () => Promise<unknown>;

    function Demo() {
      const form = useForm({
        defaultValues: { amount: "ignored" },
        schema,
        onSubmit,
      });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await submitAsync();
    });

    expect(result).toEqual({ success: true, data: output });
    expect(onSubmit).toHaveBeenCalledWith(output);
  });

  it("routes a rejected async transform to the root error and never calls onValid", async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const rejectedSchema = z
      .object({ amount: z.string() })
      .transform(async () => {
        throw new Error("conversion unavailable");
      });

    function Demo() {
      const form = useForm<RawValues>({
        defaultValues: { amount: "12" },
        schema: rejectedSchema,
      });
      return (
        <form onSubmit={form.handleSubmit(onValid, onInvalid)}>
          <button type="submit">Submit</button>
          <span data-testid="root-error">{form.formState.errors.form ?? ""}</span>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(onInvalid).toHaveBeenCalledWith({ form: "conversion unavailable" }));
    expect(screen.getByTestId("root-error").textContent).toBe("conversion unavailable");
    expect(onValid).not.toHaveBeenCalled();
  });

  it("reports nested schema failures with their structured path", async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const nestedSchema = z.object({
      payment: z.object({ amount: z.string().min(1, "amount required") }),
    });

    function Demo() {
      const form = useForm<{ payment: { amount: string } }>({
        defaultValues: { payment: { amount: "" } },
        schema: nestedSchema,
      });
      return (
        <form onSubmit={form.handleSubmit(onValid, onInvalid)}>
          <button type="submit">Submit nested</button>
          <span data-testid="nested-error">{form.formState.errors["payment.amount"] ?? ""}</span>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.click(screen.getByText("Submit nested"));

    await waitFor(() =>
      expect(onInvalid).toHaveBeenCalledWith({ "payment.amount": "amount required" })
    );
    expect(screen.getByTestId("nested-error").textContent).toBe("amount required");
    expect(onValid).not.toHaveBeenCalled();
  });

  it("checks an explicitly triggered field against its schema without replacing the editable value", async () => {
    const schema = z.object({
      amount: z.string().min(1, "Enter an amount").transform(Number),
      note: z.string().min(1, "Enter a note"),
    });
    let checkAmount!: () => Promise<boolean>;
    function Demo() {
      const form = useForm({ schema, defaultValues: { amount: "", note: "" } });
      checkAmount = () => form.trigger("amount");
      return <output>{JSON.stringify({ errors: form.formState.errors, values: form.watch() })}</output>;
    }
    render(<Demo />);
    await act(async () => { expect(await checkAmount()).toBe(false); });
    expect(JSON.parse(screen.getByRole("status").textContent!)).toEqual({
      errors: { amount: "Enter an amount" }, values: { amount: "", note: "" },
    });
  });

  it("retains errors from both the field rules and the selected synchronous schema", async () => {
    const schema = z.object({ amount: z.string().min(1, "Amount required"), note: z.string() });
    let submit!: () => Promise<unknown>;
    function Demo() {
      submit = useForm({
        defaultValues: { amount: "", note: "" },
        validators: { onSubmit: schema },
        fieldValidators: { note: { onSubmit: () => "Note required" } },
      }).submitAsync;
      return null;
    }

    render(<Demo />);
    await act(async () => {
      expect(await submit()).toEqual({
        success: false,
        errors: { amount: "Amount required", note: "Note required" },
      });
    });
  });

  it.each(["onChange", "onChangeAsync"] as const)(
    "awaits a second schema in %s before allowing a parsed submission",
    async (key) => {
      const deny = z.object({ amount: z.string().refine(async () => false, "Denied") });
      const save = vi.fn();
      let submit!: () => Promise<unknown>;

      function Demo() {
        submit = useForm({
          schema: parsedSchema,
          validators: { [key]: deny },
          defaultValues: { amount: "3" },
          onSubmit: save,
        }).submitAsync;
        return null;
      }

      render(<Demo />);
      await act(async () => {
        expect(await submit()).toEqual({ success: false, errors: { amount: "Denied" } });
      });
      expect(save).not.toHaveBeenCalled();
    }
  );

  it("prefers an explicit schema while extra form-level rules receive raw editing values", async () => {
    const syncRule = vi.fn(() => undefined);
    const asyncRule = vi.fn(async () => undefined);
    const onSubmit = vi.fn();
    let form!: ReturnType<typeof useForm<RawValues, ParsedValues>>;

    function Demo() {
      form = useForm<RawValues, ParsedValues>({
        defaultValues: { amount: "8" },
        schema: parsedSchema,
        validators: { onSubmit: syncRule, onSubmitAsync: asyncRule } as any,
        onSubmit,
      });
      return null;
    }

    render(<Demo />);

    let result: unknown;
    await act(async () => {
      result = await form.submitAsync();
    });

    expect(result).toEqual({ success: true, data: { cents: 800 } });
    expect(onSubmit).toHaveBeenCalledWith({ cents: 800 });
    expect(syncRule).toHaveBeenCalledWith(expect.objectContaining({ value: { amount: "8" } }));
    expect(asyncRule).toHaveBeenCalledWith(expect.objectContaining({ value: { amount: "8" } }));
    expect(form.formState.values).toEqual({ amount: "8" });
  });
});

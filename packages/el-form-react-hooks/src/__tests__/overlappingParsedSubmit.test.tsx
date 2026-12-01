import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { useForm } from "../useForm";

afterEach(cleanup);

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

const orders = ["012", "021", "102", "120", "201", "210"];

describe("overlapping submissions with parsed output", () => {
  it.each(orders)("retains the latest result when parses finish in order %s", async order => {
    const drafts = ["12", "bad", "0"];
    const gates = drafts.map(deferred);
    const onSubmit = vi.fn();
    const schema = z.object({ amount: z.string() }).transform(async ({ amount }, context) => {
      await gates[drafts.indexOf(amount)].promise;
      if (amount === "bad") {
        context.addIssue({ code: "custom", path: ["amount"], message: "Enter a number" });
        return z.NEVER;
      }
      return Number(amount);
    });
    const { result } = renderHook(() => useForm({ schema, defaultValues: { amount: "12" }, onSubmit }));
    const attempts: Array<ReturnType<typeof result.current.submitAsync>> = [];
    for (const draft of drafts) {
      act(() => result.current.setValue("amount", draft));
      act(() => { attempts.push(result.current.submitAsync()); });
    }
    expect(result.current.formState.submitCount).toBe(3);
    let finished = 0;
    for (const digit of order) {
      const index = Number(digit);
      await act(async () => {
        gates[index].resolve();
        expect(await attempts[index]).toEqual(index === 1
          ? { success: false, errors: { amount: "Enter a number" } }
          : { success: true, data: Number(drafts[index]) });
      });
      finished++;
      expect(result.current.formState.isSubmitting).toBe(finished < drafts.length);
    }
    expect(result.current.formState).toMatchObject({
      values: { amount: "0" }, errors: {}, isValid: true, isSubmitSuccessful: true,
    });
    expect(onSubmit.mock.calls.map(([value]) => value).sort((a, b) => a - b)).toEqual([0, 12]);
  });

  it("retains a newer rejection when an earlier save finishes", async () => {
    const saving = deferred();
    const enteredSave = deferred();
    const onSubmit = vi.fn(async () => { enteredSave.resolve(); await saving.promise; });
    const schema = z.object({ amount: z.string().regex(/^\d+$/, "Enter a number").transform(Number) });
    const { result } = renderHook(() => useForm({ schema, defaultValues: { amount: "9" }, onSubmit }));
    let first!: ReturnType<typeof result.current.submitAsync>;
    await act(async () => { first = result.current.submitAsync(); await enteredSave.promise; });
    act(() => result.current.setValue("amount", "bad"));
    await act(async () => {
      expect(await result.current.submitAsync()).toEqual({ success: false, errors: { amount: "Enter a number" } });
    });
    expect(result.current.formState.isSubmitting).toBe(true);
    await act(async () => { saving.resolve(); expect(await first).toEqual({ success: true, data: { amount: 9 } }); });
    expect(result.current.formState).toMatchObject({
      isSubmitting: false, isSubmitSuccessful: false, errors: { amount: "Enter a number" }, submitCount: 2,
    });
  });

  it("delivers each event callback while a late field error leaves focus with the current form", async () => {
    const slow = deferred();
    const onError = vi.fn();
    const onValid = vi.fn();
    const schema = z.object({
      email: z.string().superRefine(async (value, context) => {
        if (value === "old") {
          await slow.promise;
          context.addIssue({ code: "custom", message: "Invalid old email" });
        }
      }),
    }).transform(({ email }) => email.toUpperCase());
    function Editor() {
      const form = useForm({ schema, defaultValues: { email: "old" } });
      return (
        <form onSubmit={form.handleSubmit(onValid, onError)}>
          <label>Email <input {...form.register("email")} /></label>
          <button type="submit">Submit</button>
          <button type="button">Review</button>
          {form.formState.errors.email && <p role="alert">{form.formState.errors.email}</p>}
        </form>
      );
    }
    render(<Editor />);
    fireEvent.click(screen.getByText("Submit"));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new" } });
    fireEvent.click(screen.getByText("Submit"));
    await waitFor(() => expect(onValid).toHaveBeenCalledWith("NEW"));
    screen.getByText("Review").focus();
    await act(async () => { slow.resolve(); });
    await waitFor(() => expect(onError).toHaveBeenCalledWith({ email: "Invalid old email" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(document.activeElement).toBe(screen.getByText("Review"));
  });

  it("keeps reset state independent of submissions started before it", async () => {
    const old = deferred();
    const fresh = deferred();
    const schema = z.object({ amount: z.string() }).transform(async ({ amount }) => {
      await (amount === "1" ? old.promise : fresh.promise);
      return Number(amount);
    });
    const { result } = renderHook(() => useForm({ schema, defaultValues: { amount: "1" } }));
    let first!: ReturnType<typeof result.current.submitAsync>;
    act(() => { first = result.current.submitAsync(); });
    act(() => result.current.reset({ values: { amount: "0" } }));
    let second!: ReturnType<typeof result.current.submitAsync>;
    act(() => { second = result.current.submitAsync(); });
    expect(result.current.formState).toMatchObject({ isValidating: true, isSubmitting: true, submitCount: 1 });
    await act(async () => { old.resolve(); expect(await first).toEqual({ success: true, data: 1 }); });
    expect(result.current.formState).toMatchObject({ isValidating: true, isSubmitting: true, isSubmitSuccessful: false });
    await act(async () => { fresh.resolve(); expect(await second).toEqual({ success: true, data: 0 }); });
    expect(result.current.formState).toMatchObject({ isValidating: false, isSubmitting: false, isSubmitSuccessful: true });
  });
});

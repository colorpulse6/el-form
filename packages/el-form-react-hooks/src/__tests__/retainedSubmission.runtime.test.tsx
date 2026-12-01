import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Suspense, startTransition, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { useForm } from "..";

type Input = { value: string };
type Output = { value: string };

afterEach(cleanup);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(next => { resolve = next; });
  return { promise, resolve };
}

describe("retained submission callbacks", () => {
  it.each(["handleSubmit", "submit", "submitAsync"] as const)(
    "uses the latest committed schema and configured callback through a retained %s reference",
    async api => {
      const saveA = vi.fn();
      const saveB = vi.fn();
      const directSave = vi.fn();
      const schemaA = z.object({ value: z.string().transform(value => `A:${value}`) });
      const schemaB = z.object({ value: z.string().transform(value => `B:${value}`) });
      let retainedHandle!: ReturnType<ReturnType<typeof useForm<Input, Output>>["handleSubmit"]>;
      let retainedSubmit!: () => Promise<void>;
      let retainedSubmitAsync!: () => Promise<unknown>;

      function Demo() {
        const [version, setVersion] = useState<"a" | "b">("a");
        const form = useForm<Input, Output>({
          schema: version === "a" ? schemaA : schemaB,
          defaultValues: { value: "initial" },
          onSubmit: version === "a" ? saveA : saveB,
        });
        if (!retainedHandle) {
          retainedHandle = form.handleSubmit(directSave);
          retainedSubmit = form.submit;
          retainedSubmitAsync = form.submitAsync;
        }
        return (
          <>
            <input aria-label="value" {...form.register("value")} />
            <button type="button" onClick={() => setVersion("b")}>Use schema B</button>
          </>
        );
      }

      render(<Demo />);
      fireEvent.change(screen.getByLabelText("value"), { target: { value: "latest" } });
      fireEvent.click(screen.getByText("Use schema B"));

      if (api === "handleSubmit") {
        await act(async () => { await retainedHandle({ preventDefault() {} } as React.FormEvent); });
        expect(directSave).toHaveBeenCalledWith({ value: "B:latest" });
        expect(saveA).not.toHaveBeenCalled();
        expect(saveB).not.toHaveBeenCalled();
      } else if (api === "submit") {
        await act(async () => { await retainedSubmit(); });
        expect(saveA).not.toHaveBeenCalled();
        expect(saveB).toHaveBeenCalledWith({ value: "B:latest" });
      } else {
        let result: unknown;
        await act(async () => { result = await retainedSubmitAsync(); });
        expect(result).toEqual({ success: true, data: { value: "B:latest" } });
        expect(saveA).not.toHaveBeenCalled();
        expect(saveB).toHaveBeenCalledWith({ value: "B:latest" });
      }
    }
  );

  it("keeps the values, schema, and explicit callback captured when an older invocation is in flight", async () => {
    const gate = deferred<void>();
    const oldSave = vi.fn();
    const newSave = vi.fn();
    const directSave = vi.fn();
    const schemaA = z.object({ value: z.string().transform(value => `A:${value}`) });
    const schemaB = z.object({ value: z.string() }).transform(async ({ value }) => {
      await gate.promise;
      return { value: `B:${value}` };
    });
    const schemaC = z.object({ value: z.string().transform(value => `C:${value}`) });
    let retainedHandle!: ReturnType<ReturnType<typeof useForm<Input, Output>>["handleSubmit"]>;

    function Demo() {
      const [version, setVersion] = useState<"a" | "b" | "c">("a");
      const form = useForm<Input, Output>({
        schema: version === "a" ? schemaA : version === "b" ? schemaB : schemaC,
        defaultValues: { value: "initial" },
        onSubmit: version === "a" ? oldSave : newSave,
      });
      if (!retainedHandle) retainedHandle = form.handleSubmit(directSave);
      return (
        <>
          <input aria-label="in-flight value" {...form.register("value")} />
          <button type="button" onClick={() => setVersion("b")}>Use async schema B</button>
          <button type="button" onClick={() => setVersion("c")}>Use schema C</button>
        </>
      );
    }

    render(<Demo />);
    fireEvent.change(screen.getByLabelText("in-flight value"), { target: { value: "captured" } });
    fireEvent.click(screen.getByText("Use async schema B"));

    let pending!: Promise<void>;
    act(() => { pending = retainedHandle({ preventDefault() {} } as React.FormEvent); });
    fireEvent.change(screen.getByLabelText("in-flight value"), { target: { value: "newer" } });
    fireEvent.click(screen.getByText("Use schema C"));
    await act(async () => { gate.resolve(); await pending; });

    expect(directSave).toHaveBeenCalledWith({ value: "B:captured" });
    expect(oldSave).not.toHaveBeenCalled();
    expect(newSave).not.toHaveBeenCalled();
  });

  it("keeps the previous committed manager while a transition schema render is suspended", async () => {
    const gate = deferred<void>();
    const save = vi.fn();
    const schemaA = z.object({ value: z.string().transform(value => `A:${value}`) });
    const schemaB = z.object({ value: z.string().transform(value => `B:${value}`) });
    let released = false;
    let retainedHandle!: ReturnType<ReturnType<typeof useForm<Input, Output>>["handleSubmit"]>;

    function FormBody({ version }: { version: "a" | "b" }) {
      const form = useForm<Input, Output>({
        schema: version === "a" ? schemaA : schemaB,
        defaultValues: { value: "initial" },
      });
      if (!retainedHandle) retainedHandle = form.handleSubmit(save);
      // Throw after useForm has rendered the alternate manager. The Suspense
      // boundary below must prevent that render from becoming committed.
      if (version === "b" && !released) throw gate.promise;
      return (
        <>
          <input aria-label="suspense value" {...form.register("value")} />
          <output data-testid="committed-schema">{version}</output>
        </>
      );
    }

    function Demo() {
      const [version, setVersion] = useState<"a" | "b">("a");
      return (
        <>
          <button type="button" onClick={() => startTransition(() => setVersion("b"))}>
            Start schema B transition
          </button>
          <Suspense fallback={<output data-testid="committed-schema">loading</output>}>
            <FormBody version={version} />
          </Suspense>
        </>
      );
    }

    render(<Demo />);
    fireEvent.change(screen.getByLabelText("suspense value"), { target: { value: "latest" } });
    fireEvent.click(screen.getByText("Start schema B transition"));

    await act(async () => { await retainedHandle({ preventDefault() {} } as React.FormEvent); });
    expect(save).toHaveBeenNthCalledWith(1, { value: "A:latest" });

    await act(async () => { released = true; gate.resolve(); await gate.promise; });
    await waitFor(() => expect(screen.getByTestId("committed-schema").textContent).toBe("b"));
    await act(async () => { await retainedHandle({ preventDefault() {} } as React.FormEvent); });
    expect(save).toHaveBeenNthCalledWith(2, { value: "B:latest" });
  });

});

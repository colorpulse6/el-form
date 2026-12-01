import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, queryOptions } from "@tanstack/react-query";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { QueryForm } from "../src";

type Record = { id: "first" | "second"; name: string };
type Input = { name: string };

const schema = z.object({ name: z.string().min(1) });

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, resolve, reject };
}

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Infinity }, mutations: { retry: false } },
  });
}

beforeEach(cleanup);

describe("QueryForm overlapping editors", () => {
  it("rejects select and per-query key hashing passed through typed queryOptions variables", () => {
    const client = makeClient();
    const record: Record = { id: "first", name: "Ada" };
    const selected = queryOptions({
      queryKey: ["unsupported", "select"] as const,
      queryFn: async () => record,
      select: (value) => value,
    });
    const hashed = queryOptions({
      queryKey: ["unsupported", "hash"] as const,
      queryFn: async () => record,
      queryKeyHashFn: (key) => `custom-${JSON.stringify(key)}`,
    });
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);

    const renderUnsupported = (query: typeof selected | typeof hashed) => render(
      <QueryClientProvider client={client}>
        <QueryForm<Input, Input, Record>
          query={query}
          schema={schema}
          toValues={(value) => ({ name: value.name })}
          save={async (value) => ({ id: "first", name: value.name })}
        >
          {() => null}
        </QueryForm>
      </QueryClientProvider>
    );

    try {
      expect(() => renderUnsupported(selected)).toThrow("does not support query.select");
      expect(() => renderUnsupported(hashed)).toThrow("does not support queryKeyHashFn");
    } finally {
      consoleError.mockRestore();
    }
  });

  it("keeps the newer acknowledgement when an editor returns to the same record before an earlier save resolves", async () => {
    const client = makeClient();
    const olderSave = deferred<Record>();
    const newerSave = deferred<Record>();
    const save = vi.fn((values: Input) =>
      values.name === "Older draft" ? olderSave.promise : newerSave.promise
    );
    const records: Record[] = [
      { id: "first", name: "Ada" },
      { id: "second", name: "Grace" },
    ];

    function Editor({ record }: { record: Record }) {
      return (
        <QueryForm<Input, Input, Record>
          query={{ queryKey: ["record", record.id], queryFn: async () => record }}
          schema={schema}
          toValues={(value) => ({ name: value.name })}
          save={save}
        >
          {({ form, handleSubmit }) => (
            <form onSubmit={handleSubmit}>
              <input aria-label="name" {...form.register("name")} />
              <button type="submit">Save</button>
            </form>
          )}
        </QueryForm>
      );
    }

    function Switcher() {
      const [record, setRecord] = useState(records[0]);
      return (
        <>
          <button onClick={() => setRecord(records[0])}>First</button>
          <button onClick={() => setRecord(records[1])}>Second</button>
          <Editor record={record} />
        </>
      );
    }

    render(<QueryClientProvider client={client}><Switcher /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");

    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Older draft" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText("Second"));
    await screen.findByDisplayValue("Grace");
    fireEvent.click(screen.getByText("First"));
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Newer draft" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));

    await act(async () => {
      newerSave.resolve({ id: "first", name: "Newer canonical" });
      await newerSave.promise;
    });
    await waitFor(() => expect(client.getQueryData<Record>(["record", "first"])).toEqual({
      id: "first",
      name: "Newer canonical",
    }));

    await act(async () => {
      olderSave.resolve({ id: "first", name: "Older canonical" });
      await olderSave.promise;
    });

    expect(client.getQueryData<Record>(["record", "first"])).toEqual({
      id: "first",
      name: "Newer canonical",
    });
  });

  it("accepts an earlier successful save when the later overlapping save fails", async () => {
    const client = makeClient();
    const olderSave = deferred<Record>();
    const newerSave = deferred<Record>();
    const save = vi.fn((values: Input) =>
      values.name === "Older draft" ? olderSave.promise : newerSave.promise
    );
    const first: Record = { id: "first", name: "Ada" };
    const second: Record = { id: "second", name: "Grace" };

    function Editor({ record }: { record: Record }) {
      return (
        <QueryForm<Input, Input, Record>
          query={{ queryKey: ["record", record.id], queryFn: async () => record }}
          schema={schema}
          toValues={(value) => ({ name: value.name })}
          save={save}
        >
          {({ form, handleSubmit }) => (
            <form onSubmit={handleSubmit}>
              <input aria-label="second name" {...form.register("name")} />
              <button type="submit">Save second case</button>
            </form>
          )}
        </QueryForm>
      );
    }

    function Switcher() {
      const [record, setRecord] = useState(first);
      return (
        <>
          <button onClick={() => setRecord(first)}>First second case</button>
          <button onClick={() => setRecord(second)}>Second second case</button>
          <Editor record={record} />
        </>
      );
    }

    render(<QueryClientProvider client={client}><Switcher /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("second name"), { target: { value: "Older draft" } });
    fireEvent.click(screen.getByText("Save second case"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByText("Second second case"));
    await screen.findByDisplayValue("Grace");
    fireEvent.click(screen.getByText("First second case"));
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("second name"), { target: { value: "Newer draft" } });
    fireEvent.click(screen.getByText("Save second case"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));

    await act(async () => {
      newerSave.reject(new Error("Rejected newer save"));
      try { await newerSave.promise; } catch {}
    });
    await act(async () => {
      olderSave.resolve({ id: "first", name: "Older canonical" });
      await olderSave.promise;
    });

    await waitFor(() => expect(client.getQueryData<Record>(["record", "first"])).toEqual({
      id: "first",
      name: "Older canonical",
    }));
  });

  it.each([true, false])("applies a genuine refetch after a saved cache acknowledgement with keepDirtyValues=%s", async (keepDirtyValues) => {
    const client = makeClient();
    let serverRecord: Record = { id: "first", name: "Ada" };

    function Editor() {
      return (
        <QueryForm<Input, Input, Record>
          query={{ queryKey: ["record", "refetch"], queryFn: async () => serverRecord }}
          schema={schema}
          toValues={(value) => ({ name: value.name })}
          save={async () => ({ id: "first", name: "Saved canonical" })}
          keepDirtyValues={keepDirtyValues}
        >
          {({ form, handleSubmit }) => (
            <form onSubmit={handleSubmit}>
              <input aria-label="refetch name" {...form.register("name")} />
              <button type="submit">Save refetch case</button>
            </form>
          )}
        </QueryForm>
      );
    }

    render(<QueryClientProvider client={client}><Editor /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.click(screen.getByText("Save refetch case"));
    await screen.findByDisplayValue("Saved canonical");

    serverRecord = { id: "first", name: "Fresh server value" };
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["record", "refetch"], exact: true });
    });

    await waitFor(() => expect((screen.getByLabelText("refetch name") as HTMLInputElement).value)
      .toBe("Fresh server value"));
  });
});

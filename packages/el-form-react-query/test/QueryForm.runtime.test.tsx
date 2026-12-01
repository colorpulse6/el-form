import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { QueryForm } from "../src";

type Record = { id: string; profile: { name: string; role: string }; seats: number };
type Input = { name: string; seats: string };
type Output = { name: string; seats: number };

const schema = z.object({
  name: z.string().min(1, "Name is required"),
  seats: z.string().regex(/^\d+$/, "Seats must be a number").transform(Number),
});

const first = (): Record => ({
  id: "first",
  profile: { name: "Ada", role: "admin" },
  seats: 2,
});
const second = (): Record => ({
  id: "second",
  profile: { name: "Grace", role: "editor" },
  seats: 4,
});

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
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function Form({
  record,
  save,
  keepDirtyValues = true,
}: {
  record: Record;
  save: (output: Output) => Promise<Record>;
  keepDirtyValues?: boolean;
}) {
  return (
    <QueryForm<Input, Output, Record>
      query={{ queryKey: ["record", record.id], queryFn: async () => record }}
      schema={schema}
      toValues={(value) => ({ name: value.profile.name, seats: String(value.seats) })}
      save={save}
      keepDirtyValues={keepDirtyValues}
      pending={<p>Loading record</p>}
      renderError={(error, retry) => <button onClick={retry}>Retry {error.message}</button>}
    >
      {({ form, handleSubmit, query, mutation }) => (
        <form onSubmit={handleSubmit}>
          <p data-testid="record">{query.data?.id}</p>
          <input aria-label="name" {...form.register("name")} />
          <input aria-label="seats" {...form.register("seats")} />
          <p data-testid="dirty">{String(form.formState.isDirty)}</p>
          <p data-testid="success">{String(form.formState.isSubmitSuccessful)}</p>
          <p role="alert">{form.formState.errors.seats}</p>
          <p data-testid="saving">{String(mutation.isPending)}</p>
          <p data-testid="mutation-error">{mutation.error instanceof Error ? mutation.error.message : ""}</p>
          <button type="submit">Save</button>
        </form>
      )}
    </QueryForm>
  );
}

beforeEach(cleanup);

describe("QueryForm", () => {
  it("hydrates the editable input, submits parsed output, and replaces the precise query cache entry", async () => {
    const client = makeClient();
    const save = vi.fn(async (output: Output) => ({
      ...first(),
      profile: { name: output.name, role: "owner" },
      seats: output.seats,
    }));

    render(
      <QueryClientProvider client={client}>
        <Form record={first()} save={save} />
      </QueryClientProvider>,
    );

    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Ada Lovelace" } });
    fireEvent.change(screen.getByLabelText("seats"), { target: { value: "7" } });
    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => expect(save.mock.calls[0]?.[0]).toEqual({ name: "Ada Lovelace", seats: 7 }));
    await waitFor(() => expect(screen.getByTestId("dirty").textContent).toBe("false"));
    expect(client.getQueryData<Record>(["record", "first"])).toEqual({
      id: "first",
      profile: { name: "Ada Lovelace", role: "owner" },
      seats: 7,
    });
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Temporary" } });
    expect(screen.getByTestId("dirty").textContent).toBe("true");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Ada Lovelace" } });
    await waitFor(() => expect(screen.getByTestId("dirty").textContent).toBe("false"));
  });

  it("keeps a nested local edit while a refetch updates untouched data", async () => {
    const client = makeClient();
    let latest = first();
    const queryFn = vi.fn(async () => latest);

    function Refetchable() {
      return (
        <QueryForm<Input, Output, Record>
          query={{ queryKey: ["record", "first"], queryFn }}
          schema={schema}
          toValues={(value) => ({ name: value.profile.name, seats: String(value.seats) })}
          save={async () => latest}
        >
          {({ form }) => (
            <>
              <input aria-label="name" {...form.register("name")} />
              <input aria-label="seats" {...form.register("seats")} />
            </>
          )}
        </QueryForm>
      );
    }

    render(<QueryClientProvider client={client}><Refetchable /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Local Ada" } });
    latest = { ...first(), profile: { name: "Server Ada", role: "operator" }, seats: 9 };
    await act(async () => { await client.invalidateQueries({ queryKey: ["record", "first"] }); });

    await waitFor(() => expect((screen.getByLabelText("seats") as HTMLInputElement).value).toBe("9"));
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("Local Ada");
  });

  it("can explicitly overwrite a dirty input on refreshed data", async () => {
    const client = makeClient();
    render(
      <QueryClientProvider client={client}>
        <Form record={first()} save={async () => first()} keepDirtyValues={false} />
      </QueryClientProvider>,
    );
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Local Ada" } });
    act(() => {
      client.setQueryData(["record", "first"], { ...first(), profile: { name: "Server Ada", role: "admin" } });
    });
    await waitFor(() => expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("Server Ada"));
  });

  it("never calls the mutation for invalid local input", async () => {
    const client = makeClient();
    const save = vi.fn(async () => first());
    render(<QueryClientProvider client={client}><Form record={first()} save={save} /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("seats"), { target: { value: "not-a-number" } });
    fireEvent.click(screen.getByText("Save"));
    await screen.findByText("Seats must be a number");
    expect(save).not.toHaveBeenCalled();
  });

  it("keeps post-submit edits and places a late server response only in the originating key", async () => {
    const client = makeClient();
    const firstSave = deferred<Record>();
    const save = vi.fn(async (output: Output) => {
      if (output.name === "Ada saving") return firstSave.promise;
      return second();
    });

    const { rerender } = render(
      <QueryClientProvider client={client}>
        <Form record={first()} save={save} />
      </QueryClientProvider>,
    );
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Ada saving" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(screen.getByTestId("saving").textContent).toBe("true"));

    rerender(<QueryClientProvider client={client}><Form record={second()} save={save} /></QueryClientProvider>);
    await screen.findByDisplayValue("Grace");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Grace editing" } });
    await act(async () => {
      firstSave.resolve({ ...first(), profile: { name: "Ada saved", role: "admin" }, seats: 8 });
      await firstSave.promise;
    });

    await waitFor(() => expect(client.getQueryData<Record>(["record", "first"])?.profile.name).toBe("Ada saved"));
    expect(screen.getByTestId("record").textContent).toBe("second");
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("Grace editing");
    expect(client.getQueryData<Record>(["record", "second"])?.profile.name).toBe("Grace");
  });

  it("renders failure recovery without dropping the dirty draft", async () => {
    const client = makeClient();
    const firstAttempt = deferred<Record>();
    const save = vi.fn(() => firstAttempt.promise);
    render(<QueryClientProvider client={client}><Form record={first()} save={save} /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Draft" } });
    fireEvent.click(screen.getByText("Save"));
    await act(async () => {
      firstAttempt.reject(new Error("Save failed"));
      try { await firstAttempt.promise; } catch {}
    });
    await waitFor(() => expect(screen.getByTestId("mutation-error").textContent).toBe("Save failed"));
    expect(screen.getByTestId("success").textContent).toBe("false");
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("Draft");
  });

  it.each([true, false])("preserves edits during a save under StrictMode with keepDirtyValues=%s", async keepDirtyValues => {
    const client = makeClient();
    const response = deferred<Record>();
    const save = vi.fn(() => response.promise);
    render(<StrictMode><QueryClientProvider client={client}>
      <Form record={first()} keepDirtyValues={keepDirtyValues} save={save} />
    </QueryClientProvider></StrictMode>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Before save" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "New draft" } });
    await act(async () => {
      response.resolve({ ...first(), seats: 8, profile: { name: "Canonical", role: "admin" } });
      await response.promise;
    });
    await screen.findByDisplayValue("8");
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("New draft");
    expect(screen.getByTestId("dirty").textContent).toBe("true");
    expect(screen.getByTestId("success").textContent).toBe("true");
  });

  it("retries an initial query failure and then creates the form from the recovered record", async () => {
    const client = makeClient();
    let attempt = 0;
    function Recovering() {
      return (
        <QueryForm<Input, Output, Record>
          query={{
            queryKey: ["record", "retry"],
            retry: false,
            queryFn: async () => {
              attempt += 1;
              if (attempt === 1) throw new Error("Load failed");
              return first();
            },
          }}
          schema={schema}
          toValues={(value) => ({ name: value.profile.name, seats: String(value.seats) })}
          save={async () => first()}
          renderError={(error, retry) => <button onClick={retry}>Retry {error.message}</button>}
        >
          {({ form }) => <input aria-label="name" {...form.register("name")} />}
        </QueryForm>
      );
    }
    render(<QueryClientProvider client={client}><Recovering /></QueryClientProvider>);
    const retry = await screen.findByText("Retry Load failed");
    fireEvent.click(retry);
    await screen.findByDisplayValue("Ada");
    expect(attempt).toBe(2);
  });

  it("keeps cached data and the dirty draft visible when a background refetch fails", async () => {
    const client = makeClient();
    let request = 0;
    function CachedFailure() {
      return (
        <QueryForm<Input, Output, Record>
          query={{
            queryKey: ["record", "cached-error"],
            retry: false,
            queryFn: async () => {
              request += 1;
              if (request === 1) return first();
              throw new Error("Refresh failed");
            },
          }}
          schema={schema}
          toValues={(value) => ({ name: value.profile.name, seats: String(value.seats) })}
          save={async () => first()}
          renderError={(error) => <p>Fatal {error.message}</p>}
        >
          {({ form }) => <input aria-label="name" {...form.register("name")} />}
        </QueryForm>
      );
    }
    render(<QueryClientProvider client={client}><CachedFailure /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Unsaved Ada" } });
    await act(async () => { await client.invalidateQueries({ queryKey: ["record", "cached-error"] }); });
    await waitFor(() => expect(request).toBe(2));
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("Unsaved Ada");
    expect(screen.queryByText("Fatal Refresh failed")).toBeNull();
  });

  it("preserves an edit made during async parsing while applying canonical sibling updates", async () => {
    const client = makeClient();
    const parsing = deferred<void>();
    const saving = deferred<Record>();
    const asyncSchema = z.object({
      name: z.string().min(1),
      seats: z.string().regex(/^\d+$/),
    }).transform(async (raw): Promise<Output> => {
      await parsing.promise;
      return { name: raw.name, seats: Number(raw.seats) };
    });
    const save = vi.fn(() => saving.promise);
    function AsyncForm() {
      return (
        <QueryForm<Input, Output, Record>
          query={{ queryKey: ["record", "async"], queryFn: async () => first() }}
          schema={asyncSchema}
          toValues={(value) => ({ name: value.profile.name, seats: String(value.seats) })}
          save={save}
        >
          {({ form, handleSubmit }) => <form onSubmit={handleSubmit}>
            <input aria-label="name" {...form.register("name")} />
            <input aria-label="seats" {...form.register("seats")} />
            <p data-testid="async-dirty">{String(form.formState.isDirty)}</p>
            <button type="submit">Save</button>
          </form>}
        </QueryForm>
      );
    }
    render(<QueryClientProvider client={client}><AsyncForm /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.click(screen.getByText("Save"));
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Changed during parse" } });
    await act(async () => { parsing.resolve(); await parsing.promise; });
    await waitFor(() => expect(save.mock.calls[0]?.[0]).toEqual({ name: "Ada", seats: 2 }));
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Changed during save" } });
    await act(async () => {
      saving.resolve({ ...first(), profile: { name: "Canonical Ada", role: "owner" }, seats: 8 });
      await saving.promise;
    });
    await waitFor(() => expect((screen.getByLabelText("seats") as HTMLInputElement).value).toBe("8"));
    expect((screen.getByLabelText("name") as HTMLInputElement).value).toBe("Changed during save");
    expect(screen.getByTestId("async-dirty").textContent).toBe("true");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Canonical Ada" } });
    await waitFor(() => expect(screen.getByTestId("async-dirty").textContent).toBe("false"));
  });

  it("rebases nested edits that revert during a pending save against the accepted canonical record", async () => {
    type NestedInput = { profile: { name: string; role: string }; seats: string };
    type NestedOutput = { profile: { name: string; role: string }; seats: number };
    const nestedSchema = z.object({
      profile: z.object({ name: z.string().min(1), role: z.string() }),
      seats: z.string().transform(Number),
    });
    const client = makeClient();
    const saving = deferred<Record>();
    function NestedForm() {
      return (
        <QueryForm<NestedInput, NestedOutput, Record>
          query={{ queryKey: ["record", "nested"], queryFn: async () => first() }}
          schema={nestedSchema}
          toValues={(value) => ({ profile: value.profile, seats: String(value.seats) })}
          save={async () => saving.promise}
        >
          {({ form, handleSubmit }) => <form onSubmit={handleSubmit}>
            <input aria-label="profile name" {...form.register("profile.name")} />
            <input aria-label="profile role" {...form.register("profile.role")} />
            <p data-testid="nested-dirty">{String(form.formState.isDirty)}</p>
            <p data-testid="submitted">{String(form.formState.isSubmitted)}</p>
            <p data-testid="submit-count">{form.formState.submitCount}</p>
            <button type="submit">Save nested</button>
          </form>}
        </QueryForm>
      );
    }
    render(<QueryClientProvider client={client}><NestedForm /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("profile name"), { target: { value: "Draft Ada" } });
    fireEvent.click(screen.getByText("Save nested"));
    fireEvent.change(screen.getByLabelText("profile name"), { target: { value: "Ada" } });
    await waitFor(() => expect(screen.getByTestId("nested-dirty").textContent).toBe("false"));
    await act(async () => {
      saving.resolve({ ...first(), profile: { name: "Canonical Ada", role: "owner" }, seats: 8 });
      await saving.promise;
    });
    await waitFor(() => expect((screen.getByLabelText("profile name") as HTMLInputElement).value).toBe("Ada"));
    expect((screen.getByLabelText("profile role") as HTMLInputElement).value).toBe("owner");
    expect(screen.getByTestId("nested-dirty").textContent).toBe("true");
    expect(screen.getByTestId("submitted").textContent).toBe("true");
    expect(screen.getByTestId("submit-count").textContent).toBe("1");
  });

  it("deduplicates repeated submit events while the same save is pending", async () => {
    const client = makeClient();
    const pending = deferred<Record>();
    const save = vi.fn(() => pending.promise);
    render(<QueryClientProvider client={client}><Form record={first()} save={save} /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    const submit = screen.getByText("Save");
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    await act(async () => {
      pending.resolve(first());
      await pending.promise;
    });
  });

  it("does not let a stale refetch overwrite a save which began earlier", async () => {
    const client = makeClient();
    const saveFinished = deferred<Record>();
    const staleRefetch = deferred<Record>();
    let requestCount = 0;

    function Race() {
      return (
        <QueryForm<Input, Output, Record>
          query={{
            queryKey: ["record", "first"],
            queryFn: async () => {
              requestCount += 1;
              return requestCount === 1 ? first() : staleRefetch.promise;
            },
          }}
          schema={schema}
          toValues={(value) => ({ name: value.profile.name, seats: String(value.seats) })}
          save={async () => saveFinished.promise}
        >
          {({ form, handleSubmit }) => <form onSubmit={handleSubmit}>
            <input aria-label="name" {...form.register("name")} />
            <button type="submit">Save</button>
          </form>}
        </QueryForm>
      );
    }

    render(<QueryClientProvider client={client}><Race /></QueryClientProvider>);
    await screen.findByDisplayValue("Ada");
    fireEvent.change(screen.getByLabelText("name"), { target: { value: "Saved Ada" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(requestCount).toBe(1));

    // This refetch starts after mutation cancellation, so it is not cancelled
    // by onMutate. Resolving it after the canonical response must not roll the
    // cache backward.
    const refetch = client.fetchQuery({ queryKey: ["record", "first"], queryFn: async () => staleRefetch.promise });
    await act(async () => {
      saveFinished.resolve({ ...first(), profile: { name: "Canonical Ada", role: "admin" }, seats: 6 });
      await saveFinished.promise;
    });
    staleRefetch.resolve({ ...first(), profile: { name: "Stale Ada", role: "admin" }, seats: 1 });
    await refetch;
    await waitFor(() => expect(client.getQueryData<Record>(["record", "first"])?.profile.name).toBe("Canonical Ada"));
  });
});

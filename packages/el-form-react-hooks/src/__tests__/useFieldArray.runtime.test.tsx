import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import React from "react";
import { useForm, FormProvider, useField, useFieldArray } from "..";
import { z } from "zod";

beforeEach(cleanup);

type Form = { items: { name: string }[] };

function Demo() {
  const form = useForm<Form>({ defaultValues: { items: [{ name: "a" }, { name: "b" }] } });
  return (<FormProvider form={form}><List /></FormProvider>);
}
function List() {
  const { fields, append, remove, move, prepend, swap } = useFieldArray<Form, "items">({ name: "items" });
  return (
    <div>
      <span data-testid="count">{fields.length}</span>
      <span data-testid="ids">{fields.map((f) => f.id).join(",")}</span>
      <span data-testid="names">{fields.map((f) => f.name).join(",")}</span>
      <button onClick={() => append({ name: "new" })}>append</button>
      <button onClick={() => prepend({ name: "first" })}>prepend</button>
      <button onClick={() => remove(0)}>removeFirst</button>
      <button onClick={() => move(0, 1)}>move01</button>
      <button onClick={() => swap(0, 1)}>swap01</button>
    </div>
  );
}

describe("useFieldArray (context mode)", () => {
  it("exposes fields with stable ids and supports append/remove", () => {
    render(<Demo />);
    expect(screen.getByTestId("count").textContent).toBe("2");
    const idsBefore = screen.getByTestId("ids").textContent!;
    fireEvent.click(screen.getByText("append"));
    expect(screen.getByTestId("count").textContent).toBe("3");
    expect(screen.getByTestId("ids").textContent!.startsWith(idsBefore)).toBe(true);
    fireEvent.click(screen.getByText("removeFirst"));
    expect(screen.getByTestId("count").textContent).toBe("2");
  });
  it("keeps each row's id attached to its data across move (the correctness win)", () => {
    render(<Demo />);
    const ids = screen.getByTestId("ids").textContent!.split(",");
    const names = screen.getByTestId("names").textContent!.split(",");
    fireEvent.click(screen.getByText("move01"));
    const idsAfter = screen.getByTestId("ids").textContent!.split(",");
    const namesAfter = screen.getByTestId("names").textContent!.split(",");
    expect(namesAfter).toEqual([names[1], names[0]]);
    expect(idsAfter).toEqual([ids[1], ids[0]]);
  });
  it("mints fresh unique ids for prepended/appended rows", () => {
    render(<Demo />);
    fireEvent.click(screen.getByText("prepend"));
    const ids = screen.getByTestId("ids").textContent!.split(",");
    expect(new Set(ids).size).toBe(ids.length);
  });
});

import { useRef as useReactRef } from "react";

type Form2 = { items: { name: string }[]; other: string };

const Counter = React.memo(function Counter() {
  const rc = useReactRef(0); rc.current += 1;
  const { fields } = useFieldArray<Form2, "items">({ name: "items" });
  return (<><div aria-label="rc">{rc.current}</div><div aria-label="len">{fields.length}</div></>);
});
function IsolationApp() {
  const form = useForm<Form2>({ defaultValues: { items: [{ name: "a" }], other: "x" } });
  return (
    <FormProvider form={form}>
      <Counter />
      <button aria-label="other" onClick={() => form.setValue("other" as any, "y")}>other</button>
    </FormProvider>
  );
}
describe("useFieldArray isolation", () => {
  it("does not re-render when an unrelated field changes", () => {
    render(<IsolationApp />);
    const before = Number(screen.getByLabelText("rc").textContent);
    fireEvent.click(screen.getByLabelText("other"));
    const after = Number(screen.getByLabelText("rc").textContent);
    expect(after).toBe(before);
  });
});

type NestForm = { team: { skills: string[] }[] };

function PropModeDemo() {
  const form = useForm<{ items: string[] }>({ defaultValues: { items: ["a"] } });
  const { fields, append, remove } = useFieldArray<{ items: string[] }, "items">({ name: "items", form });
  return (
    <div>
      <span data-testid="p-count">{fields.length}</span>
      <span data-testid="p-vals">{fields.map((f) => f.value).join(",")}</span>
      <button onClick={() => append("b")}>p-append</button>
      <button onClick={() => remove(0)}>p-remove</button>
    </div>
  );
}
describe("useFieldArray prop mode + primitives + nested", () => {
  it("works without a FormProvider when form is passed, primitive items get {id,value}", () => {
    render(<PropModeDemo />);
    expect(screen.getByTestId("p-count").textContent).toBe("1");
    expect(screen.getByTestId("p-vals").textContent).toBe("a");
    fireEvent.click(screen.getByText("p-append"));
    expect(screen.getByTestId("p-count").textContent).toBe("2");
    expect(screen.getByTestId("p-vals").textContent).toBe("a,b");
  });
  it("supports nested array paths", () => {
    function Nested() {
      const form = useForm<NestForm>({ defaultValues: { team: [{ skills: ["js"] }] } });
      const fa = useFieldArray<NestForm, "team.0.skills">({ name: "team.0.skills", form });
      return (
        <div>
          <span data-testid="n">{fa.fields.map((f) => f.value).join(",")}</span>
          <button onClick={() => fa.append("ts")}>n-add</button>
        </div>
      );
    }
    render(<Nested />);
    expect(screen.getByTestId("n").textContent).toBe("js");
    fireEvent.click(screen.getByText("n-add"));
    expect(screen.getByTestId("n").textContent).toBe("js,ts");
  });

  it("reads and submits an explicit nested form inside an unrelated parsed provider", async () => {
    type AmbientInput = { items: { label: string }[] };
    type AmbientOutput = { items: { label: string }[] };
    type ExplicitInput = { items: { sku: string; quantity: string }[] };
    type ExplicitOutput = { items: { sku: string; quantity: number }[] };
    const ambientSchema = z.object({
      items: z.array(z.object({ label: z.string().transform(value => value.toUpperCase()) })),
    });
    const explicitSchema = z.object({
      items: z.array(z.object({ sku: z.string().min(1), quantity: z.string().transform(Number) })),
    });
    let ambientSubmission: AmbientOutput | undefined;
    let explicitSubmission: ExplicitOutput | undefined;

    function ExplicitEditor({ form }: { form: ReturnType<typeof useForm<ExplicitInput, ExplicitOutput>> }) {
      const { fields, append } = useFieldArray<ExplicitInput, "items">({ name: "items", form });
      return <>
        <output data-testid="explicit-rows">{fields.map(field => `${field.sku}:${field.quantity}`).join(",")}</output>
        <button onClick={() => append({ sku: "second", quantity: "0" })}>explicit-append</button>
      </>;
    }

    function App() {
      const ambient = useForm<AmbientInput, AmbientOutput>({
        schema: ambientSchema,
        defaultValues: { items: [{ label: "ambient-row" }] },
      });
      const explicit = useForm<ExplicitInput, ExplicitOutput>({
        schema: explicitSchema,
        defaultValues: { items: [{ sku: "first", quantity: "3" }] },
      });
      return <FormProvider form={ambient}>
        <ExplicitEditor form={explicit} />
        <button onClick={() => ambient.setValue("items.0.label" as any, "ambient-updated")}>ambient-update</button>
        <button onClick={() => void ambient.handleSubmit(data => { ambientSubmission = data; })({ preventDefault() {} } as any)}>ambient-submit</button>
        <button onClick={() => void explicit.handleSubmit(data => { explicitSubmission = data; })({ preventDefault() {} } as any)}>explicit-submit</button>
      </FormProvider>;
    }

    render(<App />);
    expect(screen.getByTestId("explicit-rows").textContent).toBe("first:3");
    fireEvent.click(screen.getByText("explicit-append"));
    expect(screen.getByTestId("explicit-rows").textContent).toBe("first:3,second:0");

    fireEvent.click(screen.getByText("ambient-update"));
    expect(screen.getByTestId("explicit-rows").textContent).toBe("first:3,second:0");
    await act(async () => {
      fireEvent.click(screen.getByText("ambient-submit"));
      fireEvent.click(screen.getByText("explicit-submit"));
    });
    expect(ambientSubmission).toEqual({ items: [{ label: "AMBIENT-UPDATED" }] });
    expect(explicitSubmission).toEqual({ items: [{ sku: "first", quantity: 3 }, { sku: "second", quantity: 0 }] });
  });
});

describe("useFieldArray batched synchronous ops", () => {
  it("two synchronous appends in one handler both land", () => {
    type F = { items: { name: string }[] };
    function App() {
      const form = useForm<F>({ defaultValues: { items: [] } });
      return (<FormProvider form={form}><L /></FormProvider>);
    }
    function L() {
      const { fields, append } = useFieldArray<F, "items">({ name: "items" });
      return (
        <div>
          <span data-testid="bc">{fields.length}</span>
          <span data-testid="bnames">{fields.map((f) => f.name).join(",")}</span>
          <button onClick={() => { append({ name: "a" }); append({ name: "b" }); }}>add2</button>
        </div>
      );
    }
    render(<App />);
    fireEvent.click(screen.getByText("add2"));
    expect(screen.getByTestId("bc").textContent).toBe("2");
    expect(screen.getByTestId("bnames").textContent).toBe("a,b");
  });
  it("append then remove in one handler nets the appended item only", () => {
    type F = { items: { name: string }[] };
    function App() {
      const form = useForm<F>({ defaultValues: { items: [{ name: "x" }] } });
      return (<FormProvider form={form}><L /></FormProvider>);
    }
    function L() {
      const { fields, append, remove } = useFieldArray<F, "items">({ name: "items" });
      return (
        <div>
          <span data-testid="bc2">{fields.map((f) => f.name).join(",")}</span>
          <button onClick={() => { append({ name: "y" }); remove(0); }}>seq</button>
        </div>
      );
    }
    render(<App />);
    fireEvent.click(screen.getByText("seq"));
    // started [x]; append y -> [x,y]; remove(0) -> [y]
    expect(screen.getByTestId("bc2").textContent).toBe("y");
  });
});

describe("useFieldArray keyName", () => {
  it("default keyName 'id' shadows a domain id (documented behavior)", () => {
    type F = { items: { id: string; name: string }[] };
    function C() {
      const { fields } = useFieldArray<F, "items">({ name: "items" });
      return <span data-testid="k1">{fields.map((f: any) => f.id).join(",")}</span>;
    }
    function App() {
      const form = useForm<F>({ defaultValues: { items: [{ id: "domain-1", name: "a" }] } });
      return <FormProvider form={form}><C /></FormProvider>;
    }
    render(<App />);
    // generated id, NOT the domain id
    expect(screen.getByTestId("k1").textContent).toMatch(/^field-/);
  });
  it("custom keyName avoids clobbering the domain id", () => {
    type F = { items: { id: string; name: string }[] };
    function C() {
      const { fields } = useFieldArray<F, "items">({ name: "items", keyName: "_key" });
      return (
        <span data-testid="k2">
          {fields.map((f: any) => `${f.id}:${f._key}`).join(",")}
        </span>
      );
    }
    function App() {
      const form = useForm<F>({ defaultValues: { items: [{ id: "domain-1", name: "a" }] } });
      return <FormProvider form={form}><C /></FormProvider>;
    }
    render(<App />);
    const txt = screen.getByTestId("k2").textContent!;
    // domain id preserved under f.id; generated key under f._key
    expect(txt).toMatch(/^domain-1:field-/);
  });
});

describe("useFieldArray parsed-submit metadata", () => {
  type LineForm = { lines: { item: string; quantity: string }[] };
  const lineSchema = z.object({
    lines: z.array(z.object({
      item: z.string().min(1),
      quantity: z.string().superRefine((value, context) => {
        if (!/^\d+$/.test(value)) {
          context.addIssue({ code: "custom", message: `bad:${value}` });
        }
      }).transform(Number),
    })),
  });

  it("keeps failed parsed-submit errors and touched state with their rows through move, prepend, insert, and remove", async () => {
    let form!: ReturnType<typeof useForm<LineForm, z.output<typeof lineSchema>>>;

    function Row({ index }: { index: number }) {
      const field = useField<LineForm, `lines.${number}.quantity`>(
        `lines.${index}.quantity`
      );
      return <output data-testid={`row-${index}`}>{`${field.value}:${field.error ?? ""}:${field.touched ?? false}`}</output>;
    }

    function Lines() {
      const { fields, move, prepend, insert, remove, update } = useFieldArray<LineForm, "lines">({ name: "lines" });
      return <>
        {fields.map((_, index) => <Row key={index} index={index} />)}
        <button onClick={() => move(2, 0)}>meta-move</button>
        <button onClick={() => prepend({ item: "new", quantity: "1" })}>meta-prepend</button>
        <button onClick={() => insert(2, { item: "inserted", quantity: "3" })}>meta-insert</button>
        <button onClick={() => update(0, { item: "last", quantity: "bad-last" })}>meta-same</button>
        <button onClick={() => remove(1)}>meta-remove</button>
      </>;
    }

    function App() {
      form = useForm({
        schema: lineSchema,
        defaultValues: {
          lines: [
            { item: "first", quantity: "bad-first" },
            { item: "middle", quantity: "2" },
            { item: "last", quantity: "bad-last" },
          ],
        },
      });
      return <FormProvider form={form}><Lines /></FormProvider>;
    }

    render(<App />);
    await act(async () => {
      await form.handleSubmit(() => {})({ preventDefault() {} } as any);
    });
    expect(screen.getByTestId("row-0").textContent).toBe("bad-first:bad:bad-first:true");
    expect(screen.getByTestId("row-2").textContent).toBe("bad-last:bad:bad-last:true");

    fireEvent.click(screen.getByText("meta-move"));
    expect(screen.getByTestId("row-0").textContent).toBe("bad-last:bad:bad-last:true");
    expect(screen.getByTestId("row-1").textContent).toBe("bad-first:bad:bad-first:true");

    fireEvent.click(screen.getByText("meta-same"));
    expect(screen.getByTestId("row-0").textContent).toBe("bad-last:bad:bad-last:true");

    fireEvent.click(screen.getByText("meta-prepend"));
    expect(screen.getByTestId("row-1").textContent).toBe("bad-last:bad:bad-last:true");
    expect(screen.getByTestId("row-2").textContent).toBe("bad-first:bad:bad-first:true");

    fireEvent.click(screen.getByText("meta-insert"));
    expect(screen.getByTestId("row-1").textContent).toBe("bad-last:bad:bad-last:true");
    expect(screen.getByTestId("row-3").textContent).toBe("bad-first:bad:bad-first:true");

    fireEvent.click(screen.getByText("meta-remove"));
    expect(screen.getByTestId("row-2").textContent).toBe("bad-first:bad:bad-first:true");
    expect(form.formState.errors).toEqual({ "lines.2.quantity": "bad:bad-first" });
    expect(form.formState.touched).toEqual({ "lines.2.quantity": true });
  });

  it("keeps metadata ordered in explicit-form mode, including two operations in one event", async () => {
    let form!: ReturnType<typeof useForm<LineForm, z.output<typeof lineSchema>>>;

    function App() {
      form = useForm({
        schema: lineSchema,
        defaultValues: {
          lines: [
            { item: "first", quantity: "bad-first" },
            { item: "middle", quantity: "2" },
            { item: "last", quantity: "bad-last" },
          ],
        },
      });
      const { fields, move, prepend, remove } = useFieldArray<LineForm, "lines">({ name: "lines", form });
      return <>
        <output data-testid="prop-values">{fields.map(field => field.quantity).join(",")}</output>
        <output data-testid="prop-errors">{JSON.stringify(form.formState.errors)}</output>
        <output data-testid="prop-touched">{JSON.stringify(form.formState.touched)}</output>
        <button onClick={() => move(2, 0)}>prop-move</button>
        <button onClick={() => { prepend({ item: "new", quantity: "1" }); remove(2); }}>prop-sequence</button>
      </>;
    }

    render(<App />);
    await act(async () => {
      await form.handleSubmit(() => {})({ preventDefault() {} } as any);
    });
    fireEvent.click(screen.getByText("prop-move"));
    expect(screen.getByTestId("prop-values").textContent).toBe("bad-last,bad-first,2");
    expect(JSON.parse(screen.getByTestId("prop-errors").textContent!)).toEqual({
      "lines.0.quantity": "bad:bad-last",
      "lines.1.quantity": "bad:bad-first",
    });

    // The two mutations are batched by React. The removed bad-first row must
    // not leave metadata behind, while the surviving bad-last row shifts once.
    fireEvent.click(screen.getByText("prop-sequence"));
    expect(screen.getByTestId("prop-values").textContent).toBe("1,bad-last,2");
    expect(JSON.parse(screen.getByTestId("prop-errors").textContent!)).toEqual({
      "lines.1.quantity": "bad:bad-last",
    });
    expect(JSON.parse(screen.getByTestId("prop-touched").textContent!)).toEqual({
      "lines.1.quantity": true,
    });
  });
});

describe("useFieldArray dirty metadata", () => {
  type DirtyLines = { lines: { item: string; quantity: string }[] };

  it("cleans both array and registered-child dirty paths when an edited appended row is removed", () => {
    let form!: ReturnType<typeof useForm<DirtyLines>>;
    const initial = { lines: [{ item: "notebook", quantity: "1" }] };

    function App() {
      form = useForm<DirtyLines>({ defaultValues: initial });
      const { fields, append, remove } = useFieldArray<DirtyLines, "lines">({ name: "lines", form });
      return <>
        {fields.map((_, index) => <input key={index} aria-label={`quantity-${index}`} {...form.register(`lines.${index}.quantity`)} />)}
        <button onClick={() => append({ item: "pens", quantity: "2" })}>dirty-append</button>
        <button onClick={() => remove(1)}>dirty-remove</button>
      </>;
    }

    render(<App />);
    fireEvent.click(screen.getByText("dirty-append"));
    fireEvent.change(screen.getByLabelText("quantity-1"), { target: { value: "3" } });
    expect(form.formState.dirtyFields).toEqual({ lines: true, "lines.1.quantity": true });

    fireEvent.click(screen.getByText("dirty-remove"));
    expect(form.formState.values).toEqual(initial);
    expect(form.isDirty()).toBe(false);
    expect(form.formState.isDirty).toBe(false);
    expect(form.formState.dirtyFields).toEqual({});
  });

  it("moves a registered dirty child with its row through a keepDirtyValues cache refresh", () => {
    let form!: ReturnType<typeof useForm<DirtyLines>>;
    const cached = {
      lines: [
        { item: "notebook", quantity: "1" },
        { item: "pens", quantity: "2" },
      ],
    };

    function App({ values }: { values: DirtyLines }) {
      form = useForm<DirtyLines>({ defaultValues: cached, values, keepDirtyValues: true });
      const { fields, move } = useFieldArray<DirtyLines, "lines">({ name: "lines", form });
      return <>
        {fields.map((line, index) => <label key={index}>{line.item}
          <input aria-label={`cache-quantity-${index}`} {...form.register(`lines.${index}.quantity`)} />
        </label>)}
        <button onClick={() => move(1, 0)}>dirty-move</button>
      </>;
    }

    const { rerender } = render(<App values={cached} />);
    fireEvent.change(screen.getByLabelText("cache-quantity-1"), { target: { value: "draft" } });
    fireEvent.click(screen.getByText("dirty-move"));
    expect(form.formState.dirtyFields).toEqual({ lines: true, "lines.0.quantity": true });

    rerender(<App values={{ lines: [{ item: "notebook", quantity: "10" }, { item: "pens", quantity: "20" }] }} />);
    expect(form.formState.values.lines).toEqual([
      { item: "pens", quantity: "draft" },
      { item: "notebook", quantity: "1" },
    ]);
    expect(form.formState.dirtyFields).toEqual({ lines: true, "lines.0.quantity": true });
  });

  it("keeps a moved dirty child on its row when StrictMode replays the state updater", () => {
    let form!: ReturnType<typeof useForm<DirtyLines>>;

    function App() {
      form = useForm<DirtyLines>({
        defaultValues: {
          lines: [
            { item: "notebook", quantity: "1" },
            { item: "pens", quantity: "2" },
          ],
        },
      });
      const { fields, move } = useFieldArray<DirtyLines, "lines">({ name: "lines", form });
      return <>
        {fields.map((line, index) => <label key={line.item}>{line.item}
          <input aria-label={`strict-quantity-${index}`} {...form.register(`lines.${index}.quantity`)} />
        </label>)}
        <button onClick={() => move(1, 0)}>strict-move</button>
      </>;
    }

    render(<React.StrictMode><App /></React.StrictMode>);
    fireEvent.change(screen.getByLabelText("strict-quantity-1"), { target: { value: "draft" } });
    fireEvent.click(screen.getByText("strict-move"));
    expect(form.formState.dirtyFields).toEqual({ lines: true, "lines.0.quantity": true });
  });

  it("composes dirty-path remaps across two array operations in one StrictMode event", () => {
    let form!: ReturnType<typeof useForm<DirtyLines>>;

    function App() {
      form = useForm<DirtyLines>({
        defaultValues: {
          lines: [
            { item: "notebook", quantity: "1" },
            { item: "pens", quantity: "2" },
          ],
        },
      });
      const { fields, prepend, move } = useFieldArray<DirtyLines, "lines">({ name: "lines", form });
      return <>
        {fields.map((line, index) => <label key={line.item}>{line.item}
          <input aria-label={`batch-quantity-${index}`} {...form.register(`lines.${index}.quantity`)} />
        </label>)}
        <button onClick={() => { prepend({ item: "new", quantity: "0" }); move(2, 0); }}>strict-batch</button>
      </>;
    }

    render(<React.StrictMode><App /></React.StrictMode>);
    fireEvent.change(screen.getByLabelText("batch-quantity-1"), { target: { value: "draft" } });
    fireEvent.click(screen.getByText("strict-batch"));
    expect(form.formState.values.lines?.map(line => line.item)).toEqual(["pens", "new", "notebook"]);
    expect(form.formState.dirtyFields).toEqual({ lines: true, "lines.0.quantity": true });
  });
});

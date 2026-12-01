import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FormProvider, useForm } from "el-form-react-hooks";
import { createFormCase, FormSwitch } from "../Form";
import { z } from "zod";

type MethodForm = {
  method: "card" | "cash";
  note: string;
};

const MethodCase = createFormCase<MethodForm, "method">();
const selectMethod = (values: Partial<MethodForm>) => values.method;
let cardRenders = 0;

function CardPane() {
  cardRenders += 1;
  return <output aria-label="card branch">Card</output>;
}

const methodCases = [
  <MethodCase key="card" value="card">{() => <CardPane />}</MethodCase>,
  <MethodCase key="cash" value="cash">{() => <output aria-label="cash branch">Cash</output>}</MethodCase>,
];

type CountForm = { count: 0 | 1 };
const CountCase = createFormCase<CountForm, "count">();
const selectCount = (values: Partial<CountForm>) => values.count;

afterEach(cleanup);

describe("FormSwitch anchored selectors", () => {
  it("subscribes to a selected primitive while memoizing unrelated changes", () => {
    cardRenders = 0;
    function App() {
      const form = useForm<MethodForm>({ defaultValues: { method: "card", note: "first" } });
      return (
        <FormProvider form={form}>
          <button type="button" onClick={() => form.setValue("note", "second")}>Update note</button>
          <button type="button" onClick={() => form.setValue("method", "cash")}>Choose cash</button>
          <FormSwitch<MethodForm> field="method" select={selectMethod}>
            {methodCases}
          </FormSwitch>
        </FormProvider>
      );
    }

    render(<App />);
    expect(screen.getByLabelText("card branch")).toBeTruthy();
    const initialRenders = cardRenders;
    fireEvent.click(screen.getByRole("button", { name: "Update note" }));
    expect(cardRenders).toBe(initialRenders);
    expect(screen.getByLabelText("card branch")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Choose cash" }));
    expect(screen.queryByLabelText("card branch")).toBeNull();
    expect(screen.getByLabelText("cash branch")).toBeTruthy();
  });

  it("keeps zero as a matching selected case", () => {
    function App() {
      const form = useForm<CountForm>({ defaultValues: { count: 0 } });
      return (
        <FormProvider form={form}>
          <button type="button" onClick={() => form.setValue("count", 1)}>Set one</button>
          <FormSwitch<CountForm> field="count" select={selectCount}>
            <CountCase value={0}>{() => <output aria-label="zero case">Zero</output>}</CountCase>
            <CountCase value={1}>{() => <output aria-label="one case">One</output>}</CountCase>
          </FormSwitch>
        </FormProvider>
      );
    }

    render(<App />);
    expect(screen.getByLabelText("zero case")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Set one" }));
    expect(screen.queryByLabelText("zero case")).toBeNull();
    expect(screen.getByLabelText("one case")).toBeTruthy();
  });

  it("uses a new selector when its prop changes", () => {
    const selectPrimary = (values: Partial<{ primary: "card" | "cash"; secondary: "card" | "cash" }>) => values.primary;
    const selectSecondary = (values: Partial<{ primary: "card" | "cash"; secondary: "card" | "cash" }>) => values.secondary;
    const SelectorCase = createFormCase<{ primary: "card" | "cash"; secondary: "card" | "cash" }, "primary">();
    const cases = [
      <SelectorCase key="card" value="card">{() => <output>Card</output>}</SelectorCase>,
      <SelectorCase key="cash" value="cash">{() => <output>Cash</output>}</SelectorCase>,
    ];
    function App({ secondary }: { secondary: boolean }) {
      const form = useForm({ defaultValues: { primary: "card" as const, secondary: "cash" as const } });
      return <FormProvider form={form}><FormSwitch field="primary" select={secondary ? selectSecondary : selectPrimary}>{cases}</FormSwitch></FormProvider>;
    }

    const page = render(<App secondary={false} />);
    expect(screen.getByText("Card")).toBeTruthy();
    page.rerender(<App secondary />);
    expect(screen.getByText("Cash")).toBeTruthy();
  });

  it("honors an explicit selector inside a discriminated-union FormProvider", () => {
    const schema = z.discriminatedUnion("method", [
      z.object({ method: z.literal("card"), cardNumber: z.string() }),
      z.object({ method: z.literal("cash"), receiptEmail: z.string() }),
    ]);
    type SchemaPayment = z.input<typeof schema>;
    const SchemaPaymentCase = createFormCase<SchemaPayment, "method">();

    function App() {
      const form = useForm<SchemaPayment>({
        defaultValues: { method: "card", cardNumber: "" },
      });
      return (
        <FormProvider form={form} schema={schema}>
          <FormSwitch<SchemaPayment> field="method" select={() => "cash"}>
            <SchemaPaymentCase value="card">{() => <output>Card</output>}</SchemaPaymentCase>
            <SchemaPaymentCase value="cash">{() => <output>Cash</output>}</SchemaPaymentCase>
          </FormSwitch>
        </FormProvider>
      );
    }

    render(<App />);
    expect(screen.queryByText("Card")).toBeNull();
    expect(screen.getByText("Cash")).toBeTruthy();
  });
});

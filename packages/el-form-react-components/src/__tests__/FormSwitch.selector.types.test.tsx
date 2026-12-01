import { describe, expect, expectTypeOf, it } from "vitest";
import { FormProvider, useForm } from "el-form-react-hooks";
import { z } from "zod";
import { createFormCase, FormSwitch, SchemaFormCase } from "../Form";

type Payment =
  | { method: "card"; cardNumber: string }
  | { method: "cash"; receiptEmail: string };

const PaymentCase = createFormCase<Payment, "method">();

type Shipping =
  | { country: "us"; hasExpressAccess: boolean; note: string; stateCode: string }
  | { country: "es"; hasExpressAccess: boolean; note: string; province: string };

const ShippingCase = createFormCase<Shipping, "country">();
const visibleCountry = (values: Partial<Shipping>) =>
  values.hasExpressAccess ? values.country : undefined;

describe("FormSwitch anchored selector types", () => {
  it("compiles the documented createFormCase recipe with a typed selector", () => {
    function PaymentFields() {
      const form = useForm<Payment>({
        defaultValues: { method: "card", cardNumber: "" },
      });

      return (
        <FormProvider form={form}>
          <FormSwitch<Payment> field="method">
            <PaymentCase value="card">
              {cardForm => {
                expectTypeOf(cardForm.register("cardNumber").value).toEqualTypeOf<string>();
                cardForm.handleSubmit(output => {
                  expectTypeOf(output).toEqualTypeOf<{ method: "card"; cardNumber: string }>();
                });
                return <input {...cardForm.register("cardNumber")} aria-label="Card number" />;
              }}
            </PaymentCase>
            <PaymentCase value="cash">
              {cashForm => {
                expectTypeOf(cashForm.register("receiptEmail").value).toEqualTypeOf<string>();
                return <input {...cashForm.register("receiptEmail")} aria-label="Receipt email" />;
              }}
            </PaymentCase>
          </FormSwitch>
        </FormProvider>
      );
    }

    expect(PaymentFields).toBeTypeOf("function");
  });

  it("compiles the documented schema recipe", () => {
    const paymentSchema = z.discriminatedUnion("method", [
      z.object({ method: z.literal("card"), cardNumber: z.string() }),
      z.object({ method: z.literal("cash"), receiptEmail: z.string().email() }),
    ]);

    const recipe = (
      <FormSwitch schema={paymentSchema}>
        <SchemaFormCase<typeof paymentSchema, "method", "card">
          discriminatorField="method"
          value="card"
        >
          {form => <input {...form.register("cardNumber")} />}
        </SchemaFormCase>
        <SchemaFormCase<typeof paymentSchema, "method", "cash">
          discriminatorField="method"
          value="cash"
        >
          {form => <input {...form.register("receiptEmail")} />}
        </SchemaFormCase>
      </FormSwitch>
    );

    expect(recipe).toBeTruthy();
  });

  it("compiles the documented derived shipping branch recipe", () => {
    function ShippingFields() {
      const form = useForm<Shipping>({
        defaultValues: { country: "us", hasExpressAccess: false, note: "", stateCode: "" },
      });

      return (
        <FormProvider form={form}>
          <FormSwitch<Shipping> field="country" select={visibleCountry}>
            <ShippingCase value="us">
              {shippingForm => {
                expectTypeOf(shippingForm.register("stateCode").value).toEqualTypeOf<string>();
                // @ts-expect-error Spain-only fields stay unavailable in the US case.
                shippingForm.register("province");
                shippingForm.handleSubmit(output => {
                  expectTypeOf(output).toEqualTypeOf<Extract<Shipping, { country: "us" }>>();
                });
                return <input {...shippingForm.register("stateCode")} aria-label="State code" />;
              }}
            </ShippingCase>
            <ShippingCase value="es">
              {shippingForm => {
                expectTypeOf(shippingForm.register("province").value).toEqualTypeOf<string>();
                // @ts-expect-error US-only fields stay unavailable in the Spain case.
                shippingForm.register("stateCode");
                return <input {...shippingForm.register("province")} aria-label="Province" />;
              }}
            </ShippingCase>
          </FormSwitch>
        </FormProvider>
      );
    }

    expect(ShippingFields).toBeTypeOf("function");
  });

  it("keeps ordinary forms with union-valued fields available inside each case", () => {
    type LocaleForm = { language: "en" | "es"; displayName: string };
    const LocaleCase = createFormCase<LocaleForm, "language">();
    const recipe = <LocaleCase value="es">{form => {
      expectTypeOf(form.register("displayName").value).toEqualTypeOf<string>();
      form.handleSubmit(output => {
        expectTypeOf(output).toEqualTypeOf<LocaleForm>();
      });
      return null;
    }}</LocaleCase>;
    expect(recipe).toBeTruthy();
  });

  it("rejects generated branch props alongside an explicit selector", () => {
    const recipe = (
      // @ts-expect-error an explicit selector renders FormCase children, not generated branches.
      <FormSwitch<Payment>
        field="method"
        select={values => values.method}
        unionOptions={{ card: [] }}
      >
        <PaymentCase value="card">{() => null}</PaymentCase>
      </FormSwitch>
    );

    expect(recipe).toBeTruthy();
  });
});

import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { createFormCase, SchemaFormCase } from "../Form";

const paymentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cash"), amount: z.string().transform(Number) }),
  z.object({ kind: z.literal("card"), last4: z.string() }),
]);

type RawPayment = z.input<typeof paymentSchema>;
type ParsedPayment = z.output<typeof paymentSchema>;

const CashCase = createFormCase<RawPayment, "kind", ParsedPayment>();
const identitySchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("cash"), amount: z.string() }),
  z.object({ type: z.literal("card"), last4: z.string() }),
]);
type IdentityPayment = z.input<typeof identitySchema>;
const IdentityCashCase = createFormCase<IdentityPayment, "type">();

describe("FormCase transformed schema types", () => {
  it("keeps branch fields raw and submit data parsed", () => {
    const schemaCase = (
      <SchemaFormCase<typeof paymentSchema, "kind", "cash">
        discriminatorField="kind"
        value="cash"
      >
        {(form) => {
          const rawAmount: string = form.register("amount").value;
          void rawAmount;
          form.handleSubmit((output) => {
            const parsedAmount: number = output.amount;
            void parsedAmount;
          });
          return null;
        }}
      </SchemaFormCase>
    );

    const manualCase = (
      <CashCase value="cash">
        {(form) => {
          const rawAmount: string = form.register("amount").value;
          void rawAmount;
          form.handleSubmit((output) => {
            if (output.kind === "cash") {
              const parsedAmount: number = output.amount;
              void parsedAmount;
            }
          });
          return null;
        }}
      </CashCase>
    );

    const defaultTypeCase = (
      <SchemaFormCase<typeof identitySchema, "cash"> value="cash">
        {(form) => {
          const rawAmount: string = form.register("amount").value;
          void rawAmount;
          form.handleSubmit((output) => {
            const branchAmount: string = output.amount;
            void branchAmount;
          });
          return null;
        }}
      </SchemaFormCase>
    );

    const defaultManualCase = (
      <IdentityCashCase value="cash">
        {(form) => {
          const rawAmount: string = form.register("amount").value;
          void rawAmount;
          form.handleSubmit((output) => {
            const branchAmount: string = output.amount;
            void branchAmount;
          });
          return null;
        }}
      </IdentityCashCase>
    );

    const renamed = paymentSchema.transform(payment =>
      payment.kind === "cash"
        ? { kind: "card" as const, converted: payment.amount }
        : { kind: "cash" as const, token: payment.last4 }
    );
    const transformedCase = (
      <SchemaFormCase<typeof renamed, "kind", "cash"> discriminatorField="kind" value="cash">
        {form => {
          form.handleSubmit(output => {
            expectTypeOf(output).toEqualTypeOf<z.output<typeof renamed>>();
          });
          return null;
        }}
      </SchemaFormCase>
    );
    expect(identitySchema.parse({ type: "cash", amount: "2" })).toEqual({ type: "cash", amount: "2" });
    expect(renamed.parse({ kind: "cash", amount: "2" })).toEqual({ kind: "card", converted: 2 });
    expect(transformedCase).toBeTruthy();

    expect(schemaCase).toBeTruthy();
    expect(manualCase).toBeTruthy();
    expect(defaultTypeCase).toBeTruthy();
    expect(defaultManualCase).toBeTruthy();
  });
});

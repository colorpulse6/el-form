import React from "react";
import type { UseFormReturn, Path } from "el-form-react-hooks";
import type { CaseOf, Allowed } from "./types";
import type { z } from "zod";

type SchemaInput<T extends z.ZodTypeAny> = Extract<
  T["_input"],
  Record<string, any>
>;

type SchemaInputValue<
  T extends z.ZodTypeAny,
  D extends PropertyKey
> = SchemaInput<T> extends Record<D, infer Value> ? Value : never;

type SchemaCaseInput<
  T extends z.ZodTypeAny,
  D extends PropertyKey,
  V
> = Extract<SchemaInput<T>, Record<D, V>>;

type BranchOutput<Branch, D extends PropertyKey, V> =
  Branch extends { _input: Record<D, V>; _output: infer Output } ? Output : never;

// A plain discriminated union knows which schema parsed the selected input.
// A transform wrapping the union can replace its discriminator or return a scalar.
type SchemaCaseOutput<T extends z.ZodTypeAny, D extends PropertyKey, V> =
  T extends { options: readonly (infer Branch)[] }
    ? BranchOutput<Branch, D, V>
    : z.output<T>;

type OmittedOutput = { readonly omitted: unique symbol };

type CaseOutput<
  T extends Record<string, any>,
  P extends Path<T>,
  V,
  Output
> = [Output] extends [OmittedOutput] ? CaseOf<T, P, V> : Output;

// Overloaded SchemaFormCase to maintain backward compatibility
// while supporting any discriminator field name

// Version 1: Backward compatible - assumes "type" as discriminator field
export function SchemaFormCase<
  T extends z.ZodTypeAny,
  V extends SchemaInputValue<T, "type">
>(_props: {
  value: V;
  children: (
    form: UseFormReturn<
      SchemaCaseInput<T, "type", V>,
      SchemaCaseOutput<T, "type", V>
    >
  ) => React.ReactNode;
}): null;

// Version 2: New flexible API - explicit discriminator field
export function SchemaFormCase<
  T extends z.ZodTypeAny,
  D extends string,
  V extends SchemaInputValue<T, D>
>(_props: {
  discriminatorField: D;
  value: V;
  children: (
    form: UseFormReturn<SchemaCaseInput<T, D, V>, SchemaCaseOutput<T, D, V>>
  ) => React.ReactNode;
}): null;

// Implementation
export function SchemaFormCase(_props: any) {
  // Shell component: intentionally renders nothing.
  // The render function (children) is invoked by FormSwitch when its value matches.
  return null;
}

// Utility for creating type-safe FormCase components
export function createFormCase<
  T extends Record<string, any>,
  P extends Path<T>,
  Output = OmittedOutput
>() {
  return function FormCase<V extends Allowed<T, P>>(_props: {
    value: V;
    children: (
      form: UseFormReturn<CaseOf<T, P, V>, CaseOutput<T, P, V, Output>>
    ) => React.ReactNode;
  }) {
    // Shell component: intentionally renders nothing.
    // The render function (children) is invoked by FormSwitch when its value matches.
    return null;
  };
}

// Legacy FormCase for backward compatibility
export interface FormCaseProps<
  T extends Record<string, any>,
  P extends Path<T>,
  V extends Allowed<T, P>,
  Output = OmittedOutput
> {
  value: V;
  children: (
    form: UseFormReturn<CaseOf<T, P, V>, CaseOutput<T, P, V, Output>>
  ) => React.ReactNode;
}

export function FormCase<
  T extends Record<string, any>,
  P extends Path<T>,
  const V extends Allowed<T, P>,
  Output = OmittedOutput
>(_props: FormCaseProps<T, P, V, Output>) {
  // Shell component: intentionally renders nothing.
  // The render function (children) is invoked by FormSwitch when its value matches.
  return null;
}

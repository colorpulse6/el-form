// Backward compatibility utilities for migrating from zod-only validation
import { SchemaAdapter } from "./validators";
import { ValidationResult } from "./validators/types";

type SchemaValidationEvent = "onChange" | "onBlur" | "onSubmit";
type SchemaValidationEvents = readonly SchemaValidationEvent[];

type TupleIndices<Values extends readonly unknown[]> = Exclude<
  keyof Values,
  keyof readonly unknown[]
>;

// The tuple mapping below must tell a fixed ["onBlur", "onChange"] apart
// from ["onBlur" | "onChange"]. Keep this distributive check local to one
// tuple entry; mapping tuple indices avoids recursive expansion for long lists.
type IsUnion<Value, Whole = Value> = Value extends unknown
  ? [Whole] extends [Value]
    ? false
    : true
  : never;

type GuaranteedTupleEvents<Events extends SchemaValidationEvents> = {
  [Index in TupleIndices<Events>]: Events[Index] extends SchemaValidationEvent
    ? IsUnion<Events[Index]> extends true
      ? never
      : Events[Index]
    : never;
}[TupleIndices<Events>];

type Simplify<Shape> = { [Key in keyof Shape]: Shape[Key] };

/**
 * Preserves the schema's concrete type at every selected validation event.
 * A dynamic array can be empty at runtime, so its event properties remain
 * optional. A literal tuple keeps exactly the keys that the caller selected.
 */
export type SchemaValidatorConfig<
  Schema,
  Events extends SchemaValidationEvents,
> = number extends Events["length"]
  ? Partial<Record<Events[number], Schema>>
  : Simplify<
      Record<GuaranteedTupleEvents<Events>, Schema> &
        Partial<Record<Exclude<Events[number], GuaranteedTupleEvents<Events>>, Schema>>
    >;

/**
 * @deprecated Use SchemaAdapter.validate instead
 * Validates form data using a zod schema (backward compatibility)
 */
export function validateForm<T>(
  schema: any,
  data: T
): { success: boolean; data?: T; errors?: Record<string, string> } {
  const result = SchemaAdapter.validate(schema, data);

  if (result.isValid) {
    return { success: true, data };
  } else {
    return { success: false, errors: result.errors };
  }
}

/** Creates a typed validator config from a schema for incremental migration. */
export function createValidatorFromSchema<Schema>(
  schema: Schema
): { onSubmit: Schema };
export function createValidatorFromSchema<
  Schema,
>(schema: Schema, events: undefined): { onSubmit: Schema };
export function createValidatorFromSchema<
  Schema,
  const Events extends SchemaValidationEvents,
>(schema: Schema, events: Events): SchemaValidatorConfig<Schema, Events>;
export function createValidatorFromSchema<Schema>(
  schema: Schema,
  events: SchemaValidationEvents = ["onSubmit"]
) {
  const config: Partial<Record<SchemaValidationEvent, Schema>> = {};
  for (const event of events) config[event] = schema;
  return config;
}

/**
 * Utility to check if a validation result has errors
 */
export function hasValidationErrors(result: ValidationResult): boolean {
  return !result.isValid && Object.keys(result.errors).length > 0;
}

/**
 * Utility to get the first validation error message
 */
export function getFirstValidationError(
  result: ValidationResult
): string | undefined {
  if (result.isValid) return undefined;

  const firstKey = Object.keys(result.errors)[0];
  return firstKey ? result.errors[firstKey] : undefined;
}

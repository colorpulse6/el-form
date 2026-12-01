import { getNestedValue, setNestedValue } from "el-form-core";

/** Schema issue paths use dotted array indices, even when the input registered a bracket path. */
export function dottedFieldName(name: string): string {
  return name.replace(/\[(\d+)\]/g, ".$1");
}

export function readFieldMetadata(record: object, name: PropertyKey) {
  const fields = record as Record<PropertyKey, unknown>;
  if (fields[name] !== undefined) return fields[name];
  if (typeof name !== "string") return undefined;
  const dotted = dottedFieldName(name);
  return fields[dotted] ?? getNestedValue(record, dotted);
}

export function deleteFlatFieldError(errors: object, name: PropertyKey) {
  const fields = errors as Record<PropertyKey, unknown>;
  delete fields[name];
  if (typeof name === "string") delete fields[dottedFieldName(name)];
}

export function clearFieldError<T extends object>(errors: T, name: PropertyKey): T {
  const result = { ...errors };
  deleteFlatFieldError(result, name);
  if (typeof name !== "string") return result;
  const dotted = dottedFieldName(name);
  // Older local state can also hold a nested error object.
  return dotted.includes(".") && getNestedValue(result, dotted) !== undefined
    ? setNestedValue(result, dotted, undefined)
    : result;
}

/** Write nested metadata in one canonical place, replacing stale flat submit flags. */
export function setFieldMetadata<T extends object>(record: T, name: PropertyKey, value: unknown): T {
  const result = { ...record };
  deleteFlatFieldError(result, name);
  if (typeof name !== "string") return { ...result, [name]: value } as T;
  const dotted = dottedFieldName(name);
  return dotted.includes(".")
    ? setNestedValue(result, dotted, value) as T
    : { ...result, [name]: value } as T;
}

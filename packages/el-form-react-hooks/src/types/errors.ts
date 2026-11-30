/**
 * Flat validation errors for a form input.
 *
 * Top-level field names remain discoverable, while nested validator paths and
 * the form-level error use flat string keys. This avoids expanding recursive
 * path types every time form state is referenced.
 */
export type FormErrors<T> = Partial<
  Record<keyof T | "form" | `${string}.${string}`, string>
>;

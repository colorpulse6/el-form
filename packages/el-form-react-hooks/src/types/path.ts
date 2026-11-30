// Type utilities for dot/bracket path access in nested objects and arrays

type Primitive =
  | string
  | number
  | boolean
  | symbol
  | null
  | undefined
  | Date
  | bigint
  | ((...args: any[]) => any);

// (reserved) Tuple detection helper – left for potential future refinement
// type IsTuple<T> = T extends readonly [...infer _R] ? true : false;

// Array element type helper
type ArrayElem<T> = T extends readonly (infer E)[]
  ? E
  : T extends (infer E)[]
  ? E
  : never;

// Build paths for arrays using dot-number notation only.
// Bracket notation (`items[0]`) is intentionally NOT emitted: it doubled the
// array-path union at every level (the dominant cost for nested/array-heavy
// schemas). Bracket strings still work at runtime — `getNestedValue` normalizes
// `[0]`->`.0` — and `PathValue` below still resolves them; they're just no
// longer offered as typed paths. Use dot notation (`items.0.name`) for typing.
type ArrayPaths<K extends string, V> =
  | K
  | `${K}.${number}`
  | (V extends object ? `${K}.${number}.${Path<V>}` : never);

// Core Path builder for objects, including arrays
export type Path<T, Prev extends string = never> = T extends Primitive
  ? never
  : {
      [K in Extract<keyof T, string>]: T[K] extends Primitive
        ? K | Prev
        : NonNullable<T[K]> extends readonly any[] | any[]
        ? ArrayPaths<K, ArrayElem<T[K]>> | Prev
        : K | `${K}.${Path<T[K], Prev>}` | Prev;
    }[Extract<keyof T, string>];

// Lookup the value type at a given Path
export type PathValue<
  T,
  P extends string
> = P extends `${infer K}.${infer Rest}`
  ? K extends `${infer Key}[${number}]`
    ? Key extends keyof T
      ? NonNullable<T[Key]> extends readonly any[] | any[]
        ? PathValue<ArrayElem<T[Key]>, Rest>
        : never
      : never
    : K extends `${number}`
    ? T extends readonly any[] | any[]
      ? PathValue<ArrayElem<T>, Rest>
      : never
    : K extends keyof T
    ? PathValue<T[K], Rest>
    : never
  : P extends `${infer K}[${number}]`
  ? K extends keyof T
    ? NonNullable<T[K]> extends readonly any[] | any[]
      ? ArrayElem<T[K]>
      : never
    : never
  : P extends `${number}`
  ? T extends readonly any[] | any[]
    ? ArrayElem<T>
    : never
  : P extends keyof T
  ? T[P]
  : unknown;

// Register return type based on the field's value type
export type RegisterReturn<Value> = {
  name: string;
  onChange: (e: React.ChangeEvent<any>) => void;
  onBlur: (e: React.FocusEvent<any>) => void;
  ref: (
    el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null
  ) => void;
} & (Value extends boolean
  ? { checked: boolean; value?: never; files?: never }
  : Value extends File | FileList | (File | null)[] | File[] | null | undefined
  ? { files: FileList | File | File[] | null; value?: never; checked?: never }
  : { value: Value; checked?: never; files?: never });

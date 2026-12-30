---
sidebar_position: 4
title: Performance
description: How El Form minimizes re-renders, debounces validation, and provides selective subscriptions for high-performance form state management.
keywords:
  - form performance
  - react form performance
  - el form optimization
  - minimal re-renders
---

# Performance

For most forms you can read `formState` directly and never think about
performance. The thing to know for large forms: reading `formState` re-renders a
component on **any** state change. El Form gives you selective subscriptions so a
component only re-renders when the slice it cares about changes.

## Memoize the field components

The component that calls `useForm` re-renders on every edit, and React then
re-renders its children too. A subscription hook cannot prevent that. Put fields
in child components under a `FormProvider` and wrap them in `React.memo`:

```tsx
import { memo } from "react";
import { FormProvider, useField, useForm, useFormContext } from "el-form-react-hooks";

type Values = { email: string; plan: string };

const EmailField = memo(function EmailField() {
  const { form } = useFormContext<Values>();
  const { error, touched } = useField<Values, "email">("email");
  return (
    <label>
      Email <input {...form.register("email")} />
      {touched && error && <span role="alert">{error}</span>}
    </label>
  );
});

const PlanField = memo(function PlanField() {
  const { form } = useFormContext<Values>();
  useField<Values, "plan">("plan");
  return <label>Plan <input {...form.register("plan")} /></label>;
});

export function AccountForm({ save }: { save: (data: Values) => void }) {
  const form = useForm<Values>({ defaultValues: { email: "", plan: "" } });
  return (
    <FormProvider form={form}>
      <form onSubmit={form.handleSubmit(save)}>
        <EmailField />
        <PlanField />
      </form>
    </FormProvider>
  );
}
```

Typing in `plan` now re-renders `AccountForm` and `PlanField`, but not
`EmailField`. A memoized field that calls `form.register` must also subscribe to
its own path, as both fields do here. Otherwise its input does not show new values.

## `useField` — subscribe to one field

`useField(path)` returns `{ value, error, touched }` for a single field. In a
memoized component, it triggers a re-render only when that field changes:

```tsx
import { memo } from "react";
import { useField } from "el-form-react-hooks";

const EmailStatus = memo(function EmailStatus() {
  const { value, error, touched } = useField("email");
  // re-renders only when "email" value/error/touched changes
  return <p>{touched && error ? error : `We will write to ${value}`}</p>;
});
```

It needs a `FormProvider` above it.

## `useFormSelector` — subscribe to a derived slice

When you need something more specific than one field — a computed value, or a
couple of fields together — use `useFormSelector(selector, equality?)`. The
component re-renders only when the selected value changes:

```tsx
import { useFormSelector, shallowEqual } from "el-form-react-hooks";

// single derived value
const email = useFormSelector((s) => s.values.email);

// multiple values — pass shallowEqual so a new object each render
// doesn't force a re-render
const { first, last } = useFormSelector(
  (s) => ({ first: s.values.firstName, last: s.values.lastName }),
  shallowEqual
);
```

`shallowEqual` is exported for exactly this case: selectors that return a fresh
object/array each call but whose contents usually haven't changed.

## Why this matters

A form that reads `formState` in 50 field components will re-render all 50 on
every keystroke. The same form built with memoized `useField` components
re-renders only the parent and the field being typed into. The difference is invisible on a login form and very visible
on a large settings page.

## Other tips

- **Validate on the right event.** `mode: "onSubmit"` (the default) does the
  least work; `"onChange"` validates every keystroke. Use `onChange` only where
  live feedback matters.
- **Debounce async validation.** Server checks should use `asyncDebounceMs` so
  you don't fire a request per keystroke — see
  [Async Validation](../guides/async-validation.md).
- **Keep props stable.** `React.memo` only helps when a field's props do not change
  on each parent render, so avoid passing new objects or inline functions.

## Next steps

- [Form State](./form-state.md) — what's in `formState`
- [Component Reusability](./component-reusability.md) — building field components
- [Async Validation](../guides/async-validation.md) — debouncing server checks

---
sidebar_position: 2
title: useForm API
description: Full API reference for the useForm hook—options, return values, validation, arrays, files, snapshots and utility methods.
keywords:
  - useform api
  - react form hook api
  - el form useform reference
  - form validation hook
---

# useForm API

The `useForm` hook is the core of El Form, providing comprehensive form state management with schema-agnostic validation support.

## Function Signature

With a Zod or Standard Schema v1 schema, the hook can infer the editable input and the parsed output. A form with no schema uses one type for both.

```tsx
const schema = z.object({
  seats: z.string().regex(/^[1-9]\d*$/).transform(Number),
});
const form = useForm({ schema, defaultValues: { seats: "2" } });

form.setValue("seats", "3"); // input is a string
form.handleSubmit(({ seats }) => console.log(seats.toFixed(0))); // output is a number
```

You can also declare both types with `useForm<z.input<typeof schema>, z.output<typeof schema>>({ schema })`. Existing forms with identical input and output can use `useForm<Values>({ ... })`.

## Parameters

### UseFormOptions

| Option | Accepts |
| --- | --- |
| `schema` | A Zod or Standard Schema v1 schema with object input. Its output can be any type. |
| `defaultValues`, `values` | Partial input values. |
| `validators`, `fieldValidators`, `fileValidators` | Form, field and file validation rules. |
| `onSubmit` | A function receiving the output, optionally returning a promise. |
| `mode`, `validateOn`, `reValidateMode` | Validation timing, described below. |
| `shouldFocusError`, `keepDirtyValues` | Focus and synchronization behavior, described below. |

#### schema

The selected schema parses one submission. `handleSubmit(onValid)`, the configured `onSubmit`, and the `data` of a successful `await submitAsync()` receive its output. The fields, `watch()`, snapshots, and other validation rules retain the editable input. A parse failure blocks the callback and exposes errors by input path. Root issues use `errors.form`. Nested issues use a flat key such as `errors["items.0.name"]`. Both are optional strings in the public `FormErrors<T>` type. Async transforms and refinements are awaited.

You may retain `handleSubmit`, `submit`, or `submitAsync` for a keyboard shortcut or external control. When invoked after a later committed render, they use that latest committed form values and schema. Call retained callbacks from event handlers or passive effects when you need the current committed configuration. A submission that has already started keeps the values and schema it captured at its own invocation.

Set `schema` explicitly when you have multiple schemas. For a form configured only with `validators`, El Form selects the first Zod schema in this order: `onSubmit`, `onSubmitAsync`, `onChange`, `onBlur`, `onChangeAsync`, `onBlurAsync`. Other configured rules still gate submission. Choose `mode: "onChange"` or `mode: "onBlur"` for live checks with an explicit schema. Use `trigger("field")` to check one field on demand.

#### Standard Schema parsed output

Yup, Valibot, and other [Standard Schema v1](https://standardschema.dev) implementations can be selected explicitly when their parsed output should reach the submit callback. El Form awaits `~standard.validate`, maps its issue paths to `FormErrors`, and passes its `value` through unchanged.

```tsx
import * as v from "valibot";

const schema = v.object({
  seats: v.pipe(v.string(), v.transform(Number)),
});

const form = useForm({ schema, defaultValues: { seats: "2" } });
form.handleSubmit(({ seats }) => console.log(seats.toFixed(0))); // number
```

Yup and Valibot under `validators` check the editable input. Select them with `schema` to submit their parsed output. AutoForm reads Zod's field metadata to generate controls.

Use dot paths for nested checks: `await form.trigger("payment.amount")`. Arrays use a numeric segment such as `await form.trigger("items.0.name")`.

#### defaultValues

**Type:** `Partial<T>`  
**Optional:** Yes  
**Default:** `{}`

Initial values for form fields.

```typescript
const form = useForm({
  defaultValues: {
    name: "",
    email: "",
    age: 18,
    preferences: {
      theme: "light",
      notifications: true,
    },
  },
});
```

#### validators

**Type:** `ValidatorConfig`  
**Optional:** Yes

Form-level validation configuration. Supports multiple validation libraries and custom functions.

```typescript
// With Zod
import { z } from "zod";
const form = useForm({
  validators: {
    onChange: z.object({
      email: z.string().email(),
      password: z.string().min(8),
    }),
  },
});

// With custom functions
const form = useForm({
  validators: {
    onChange: (values) => {
      const errors = {};
      if (!values.email?.includes("@")) {
        errors.email = "Invalid email";
      }
      return Object.keys(errors).length > 0 ? { errors } : { isValid: true };
    },
  },
});

// Multiple validation stages
const form = useForm({
  validators: {
    onChange: quickValidation,
    onBlur: detailedValidation,
    onSubmit: serverValidation,
  },
});
```

#### fieldValidators

**Type:** `Partial<Record<keyof T, ValidatorConfig>>`  
**Optional:** Yes

Field-specific validation that runs in addition to form-level validation.

```typescript
const form = useForm({
  fieldValidators: {
    username: {
      onChange: (value) =>
        value?.includes("admin")
          ? { errors: { username: 'Username cannot contain "admin"' } }
          : { isValid: true },
      onChangeAsync: async (value) => {
        const available = await checkUsername(value);
        return available
          ? { isValid: true }
          : { errors: { username: "Username taken" } };
      },
      asyncDebounceMs: 500,
    },
  },
});
```

#### fileValidators

**Type:** `Partial<Record<keyof T, FileValidationOptions>>`  
**Optional:** Yes

File-specific validation for file upload fields.

```typescript
const form = useForm({
  fileValidators: {
    avatar: {
      maxSize: 5 * 1024 * 1024, // 5MB
      allowedTypes: ["image/jpeg", "image/png"],
      maxFiles: 1,
    },
    documents: {
      maxSize: 10 * 1024 * 1024, // 10MB
      allowedTypes: ["application/pdf", "application/msword"],
      maxFiles: 5,
    },
  },
});
```

#### mode

**Type:** `"onChange" | "onBlur" | "onTouched" | "onSubmit" | "all"`  
**Optional:** Yes  
**Default:** `"onSubmit"`

When validation first runs for a field, matching React Hook Form's `mode`:

- `"onChange"` — validate on every change.
- `"onBlur"` — validate when a field loses focus.
- `"onTouched"` — validate on a field's **first blur**, then on **every change**
  once it has been touched.
- `"onSubmit"` — validate only on submit (the default).
- `"all"` — validate on both change and blur.

Use `validateOn` for more granular control over the trigger event.

#### reValidateMode

**Type:** `"onChange" | "onBlur" | "onSubmit"`  
**Optional:** Yes — **default `undefined`** (behavior unchanged)

Opt-in. Once the form has been submitted at least once, `reValidateMode` pins all
post-submit re-validation to the single chosen event (React Hook Form's
`reValidateMode`). Leaving it `undefined` keeps the existing behavior.

> **Precedence:** `validateOn` takes priority. If you set both `validateOn` and
> `reValidateMode`, `validateOn` wins and `reValidateMode` is ignored.

```typescript
const form = useForm({
  validators: { onChange: schema },
  reValidateMode: "onBlur", // after the first submit, re-validate only on blur
});
```

**Transient-clear nuance:** el-form's `register` `onChange` handler eagerly clears a
field's error _before_ the `reValidateMode` gate is applied. So with
`reValidateMode: "onBlur"`, a post-submit **keystroke visibly clears** the field's
error immediately, and a later **blur re-adds** it if the value is still invalid.
This is expected — the error reappears on the next gated event rather than on the
keystroke itself.

#### validateOn

**Type:** `"onChange" | "onBlur" | "onSubmit" | "manual"`  
**Optional:** Yes

When validation should run:

- `"onChange"` - Validate on every input change
- `"onBlur"` - Validate when field loses focus
- `"onSubmit"` - Validate only on form submission
- `"manual"` - Only validate when explicitly triggered

#### onSubmit

**Type:** `(values: Output) => void | Promise<void>`
**Optional:** Yes

Default submit handler. Can be overridden by `handleSubmit`.

```typescript
const form = useForm({
  onSubmit: async (data) => {
    await saveUser(data);
    console.log("User saved!");
  },
});
```

#### shouldFocusError

**Type:** `boolean`  
**Optional:** Yes — **default `true`**

When a submit fails validation, automatically move focus to the **first invalid
field**. This improves keyboard and screen-reader UX (the user lands directly on what
needs fixing) and only fires on an invalid submit. Set to `false` to opt out.

```typescript
const form = useForm({
  validators: { onSubmit: schema },
  shouldFocusError: false, // don't auto-focus the first error
});
```

Focus-on-error relies on the `ref` that `register` returns — make sure each field is
registered with `{...register("name")}` so its DOM node can be focused.

#### values

**Type:** `Partial<T>`  
**Optional:** Yes

Reactive external values for forms backed by **props or server data**. When this
object's _content_ changes, the form re-syncs to it. The comparison is a deep
compare, so re-rendering with a brand-new object of the same content is a no-op — you
don't have to memoize it. When present, `values` takes precedence over
`defaultValues` for the form's initial state.

This is the el-form equivalent of React Hook Form's `values` prop and Formik's
`enableReinitialize`.

```typescript
const form = useForm({
  values: serverData, // re-syncs whenever serverData's content changes
});
```

**Caveats:**

- `values` replaces the **whole** value object — provide the full shape, not a
  partial patch. Omitted keys are dropped.
- `isDirty` is still measured against the original `defaultValues`, not the latest
  synced `values`.
- Don't put `File`/`Blob` instances in reactive `values`; the deep compare can't tell
  two files apart, so a file swap won't trigger a re-sync.

#### keepDirtyValues

**Type:** `boolean`  
**Optional:** Yes — **default `false`**

Pairs with reactive [`values`](#values). When the `values` object changes, fields the
user is **mid-editing** (dirty) are preserved instead of being overwritten; untouched
fields still sync to the incoming data. The default (`false`) overwrites everything,
matching React Hook Form's default.

```typescript
const form = useForm({
  values: serverData,
  keepDirtyValues: true, // don't clobber what the user is typing
});
```

This is the equivalent of React Hook Form's `values` prop combined with
`resetOptions: { keepDirtyValues: true }`.

#### validationDebounceMs

**Type:** `number`  
**Optional:** Yes — **default `0`** (no debounce)

Debounce **synchronous** validation (e.g. an expensive schema, or just to reduce error
flicker while typing). Works at both the form and field level, and is the synchronous
counterpart to [`asyncDebounceMs`](../guides/async-validation.md#debouncing). Set on a
`ValidatorConfig` (either `validators` or a `fieldValidators` entry):

```typescript
const form = useForm({
  validators: {
    onChange: schema,
    validationDebounceMs: 200, // coalesce sync validation while typing
  },
});
```

Error _clearing_ stays immediate — only the _setting_ of a new error is delayed — so a
field that becomes valid never lingers with a stale error during the quiet period.

## Return Value

### UseFormReturn&lt;T&gt;

The `useForm` hook returns an object with the following properties and methods:

#### Core Methods

##### register

**Type:**

```ts
register<Name extends Path<T>>(name: Name): RegisterReturn<PathValue<T, Name>>
```

Registers a field with the form and returns props to spread on input elements.

```typescript
const { register } = useForm();

// Basic usage
<input {...register('email')} />

// With TypeScript and field name validation
<input {...register('email')} type="email" placeholder="Email" />
<textarea {...register('bio')} placeholder="Tell us about yourself" />
<input {...register('age')} type="number" min={0} max={120} />

// Checkbox fields
<input {...register('terms')} type="checkbox" />

// File fields
<input {...register('avatar')} type="file" accept="image/*" />
```

**Return Type (conditional for typed paths):**

```typescript
{
  name: string;
  onChange: (e: React.ChangeEvent<any>) => void;
  onBlur: (e: React.FocusEvent<any>) => void;
} & (
  | { checked: boolean; value?: never; files?: never }                      // Checkbox
  | { value: any; checked?: never; files?: never }                          // Text/Number/etc
  | { files: FileList | File | File[] | null; value?: never; checked?: never } // File
)
```

Note: `register` is strictly typed. It only accepts valid paths defined by your form type `T`. Array paths are supported (e.g., `skills.0.name` or template strings like `skills.${i}.name`) as long as they resolve to valid paths. Invalid paths will produce TypeScript errors.

###### Typed usage examples

```typescript
interface ProfileForm {
  name: string;
  terms: boolean;
  avatar: File | null;
}

const { register } = useForm<ProfileForm>({
  defaultValues: { name: "", terms: false, avatar: null },
});

// Boolean fields → `checked`
<input type="checkbox" {...register("terms")} />
//            ^ returns { checked: boolean, name, onChange, onBlur }

// File fields → `files`
<input type="file" {...register("avatar")} />
//          ^ returns { files: File | FileList | File[] | null, name, onChange, onBlur }

// Text/number/etc → `value`
<input type="text" {...register("name")} />
//         ^ returns { value: string, name, onChange, onBlur }

// Array paths (including template strings) are supported when they resolve
// to valid paths in your form type. Invalid paths will error at compile time.
```

##### handleSubmit

**Type:** `(onValid: (data: Output) => void, onError?: (errors: FormErrors<T>) => void) => (e: React.FormEvent) => void`

Creates a form submission handler with validation.

```typescript
const { handleSubmit } = useForm();

// Basic usage
const onSubmit = handleSubmit(
  (data) => console.log("Success:", data),
  (errors) => console.log("Errors:", errors)
);

<form onSubmit={onSubmit}>{/* form fields */}</form>;

// Async submission
const onSubmit = handleSubmit(async (data) => {
  try {
    await submitToAPI(data);
    showSuccessMessage();
  } catch (error) {
    showErrorMessage(error.message);
  }
});

// With error handling
const onSubmit = handleSubmit(
  (data) => saveData(data),
  (errors) => {
    // Handle validation errors
    Object.entries(errors).forEach(([field, message]) => {
      showFieldError(field, message);
    });
  }
);
```

#### Form State

##### formState

**Type:** `FormState<T>`

Current form state object.

```typescript
interface FormState<T> {
  values: Partial<T>; // Current form values
  errors: Partial<Record<keyof T, string>>; // Validation errors
  touched: Partial<Record<keyof T, boolean>>; // Fields user has interacted with
  isSubmitting: boolean; // Form submission in progress
  isValid: boolean; // Overall form validity
  isDirty: boolean; // Form has been modified
  isValidating: boolean; // Validation in flight (esp. async); reset by reset()
  isSubmitted: boolean; // True after the first submit attempt; reset by reset()
  isSubmitSuccessful: boolean; // True when the last submit passed validation and the handler ran without throwing; reset by reset()
  submitCount: number; // Number of submit attempts; reset by reset()
  dirtyFields: Partial<Record<string, boolean>>; // Reactive, path-keyed map of dirty fields; reset by reset()
}
```

**Usage:**

```typescript
const { formState } = useForm();

// Access form state
console.log(formState.values); // Current field values
console.log(formState.errors); // Current validation errors
console.log(formState.touched); // Which fields have been touched
console.log(formState.isValid); // Is the entire form valid?
console.log(formState.isDirty); // Has the form been modified?
console.log(formState.isSubmitting); // Is submission in progress?
console.log(formState.isValidating); // Is async validation in flight?
console.log(formState.isSubmitted); // Has a submit been attempted?
console.log(formState.isSubmitSuccessful); // Did the last submit succeed?
console.log(formState.submitCount); // How many submit attempts?
console.log(formState.dirtyFields); // { "profile.name": true, ... } reactive, path-keyed

// Conditional rendering based on state
{
  formState.errors.email && formState.touched.email && (
    <span className="error">{formState.errors.email}</span>
  );
}

{
  formState.isSubmitting && <LoadingSpinner />;
}

<button type="submit" disabled={!formState.isValid || formState.isSubmitting}>
  {formState.isSubmitting ? "Saving..." : "Save"}
</button>;
```

#### Value Management

##### setValue

**Type:** `<Name extends Path<T>>(path: Name, value: PathValue<T, Name>) => void`

Set the value of a specific field, including nested fields.

```typescript
const { setValue } = useForm();

// Set simple field values
setValue("email", "user@example.com");
setValue("age", 25);

// Set nested field values
setValue("profile.name", "John Doe");
setValue("preferences.theme", "dark");

// Set array values
setValue("hobbies.0", "reading");
setValue("users.2.email", "admin@example.com");

// Programmatic form updates
useEffect(() => {
  if (userRole === "admin") {
    setValue("permissions", ["read", "write", "admin"]);
  }
}, [userRole, setValue]);
```

##### setValues

**Type:** `(values: Partial<T>) => void`

Set multiple field values at once.

```typescript
const { setValues } = useForm();

// Set multiple values
setValues({
  name: "John Doe",
  email: "john@example.com",
  age: 30,
});

// Merge with existing values
setValues({
  preferences: {
    theme: "dark",
    notifications: false,
  },
});

// Load data from API
useEffect(() => {
  async function loadUserData() {
    const userData = await fetchUser(userId);
    setValues(userData);
  }
  loadUserData();
}, [userId, setValues]);
```

##### updateValue

**Type:** `<Name extends Path<T>>(path: Name, updater: (current: PathValue<T, Name>) => PathValue<T, Name>) => void`

Apply a **functional update** to a field, computed against the **latest** form state.
Unlike `setValue` (which takes a precomputed value), `updateValue` passes you the current
value and uses your return value — so several updates in the same event handler all apply
correctly instead of clobbering each other.

```typescript
const { updateValue } = useForm({ defaultValues: { items: [] as string[] } });

// Safe even when called multiple times synchronously:
updateValue("items", (prev) => [...prev, "a"]);
updateValue("items", (prev) => [...prev, "b"]); // sees ["a"], appends "b"
```

Use `updateValue` instead of `setValue` whenever the next value depends on the current
one (appending to an array, incrementing a counter, toggling). `useFieldArray` uses it
internally so its operations are safe to batch.

##### watch

**Type:** Overloaded function for watching form values

Watch form values and re-render when they change.

```typescript
const { watch } = useForm();

// Watch all values
const allValues = watch();

// Watch specific field
const email = watch("email");

// Watch multiple fields
const [name, age] = watch(["name", "age"]);

// Use in effects
useEffect(() => {
  console.log("Email changed:", email);
}, [email]);

// Conditional logic based on watched values
const country = watch("country");
const showStateField = country === "US";

// Watch for form changes
const values = watch();
useEffect(() => {
  console.log("Form changed:", values);
}, [values]);
```

### useWatch

`useWatch` is a standalone hook (exported from `el-form-react-hooks`) that reactively
subscribes to form value(s) by path — a reactive mirror of `form.watch()`. It is built
on the selector store, so each watcher re-renders in isolation. **It must be used
inside a `<FormProvider>`** and returns **values only** (use
[`useField`](../concepts/performance.md#usefield--subscribe-to-one-field) when you
also need `error` + `touched`, or
[`useFormSelector`](../concepts/performance.md#useformselector--subscribe-to-a-derived-slice)
for an arbitrary derived slice).

```typescript
import { useWatch } from "el-form-react-hooks";

// Single path — returns that value
useWatch<T, Name extends Path<T>>(name: Name): PathValue<T, Name>;

// Multiple paths — returns an object keyed by each path
useWatch<T, Names extends Path<T>>(names: Names[]): { [K in Names]: PathValue<T, K> };

// No argument — returns all values
useWatch<T>(): Partial<T>;
```

**Example:**

```tsx
import { FormProvider, useForm, useWatch } from "el-form-react-hooks";

function CountryFields() {
  // Re-renders only when `country` changes
  const country = useWatch<FormValues, "country">("country");
  return country === "US" ? <StateSelect /> : null;
}

function App() {
  const form = useForm<FormValues>({ defaultValues: { country: "" } });
  return (
    <FormProvider form={form}>
      <CountryFields />
    </FormProvider>
  );
}
```

```tsx
// Multiple paths -> object keyed by path name
const { firstName, lastName } = useWatch<FormValues, "firstName" | "lastName">([
  "firstName",
  "lastName",
]);

// All values
const all = useWatch<FormValues>(); // Partial<FormValues>
```

Use `useWatch` to react to value changes in a child component **without** calling
`register` there. The imperative `form.watch()` is unchanged and still works for reading
values inside the component that owns the form.

#### Reset Operations

##### reset

**Type:** `(options?: ResetOptions<T>) => void`

Reset the form to its default state or new values.

```typescript
interface ResetOptions<T> {
  values?: Partial<T>;
  keepErrors?: boolean;
  keepDirty?: boolean;
  keepTouched?: boolean;
}

const { reset } = useForm({
  defaultValues: { name: "", email: "" },
});

// Reset to original defaults
reset();

// Reset to new values
reset({ values: { name: "John", email: "john@example.com" } });

// Reset but keep certain state
reset({
  values: newValues,
  keepTouched: true, // Don't reset touched state
});

// Reset form after successful submission
const handleSubmit = async (data) => {
  await saveData(data);
  reset(); // Clear form
};

// Reset specific aspects
reset({ keepErrors: true }); // Reset values but keep errors
```

##### acceptValues

Use `form.acceptValues(saved, keepPaths?)` after a server acknowledges a save. Pass the complete editable record returned by the server. The form uses it as the baseline for future edits and for `reset()`. The optional typed paths keep newer values entered while the request was pending. Only a retained value that differs from the server value remains dirty. The method preserves the current submission count, validation result and touched state.

```tsx
form.acceptValues({ name: "Elena", address: { city: "Madrid" } }, ["address.city"]);
```

The [TanStack Query integration](../guides/react-query.md) identifies the fields edited during the save automatically.

##### resetValues

**Type:** `(values?: Partial<T>) => void`

Reset only form values without affecting errors or touched state.

```typescript
const { resetValues } = useForm();

// Reset all values to defaults
resetValues();

// Reset to specific values
resetValues({ name: "Default Name", email: "" });
```

##### resetField

**Type:** `<Name extends Path<T>>(name: Name) => void`

Reset a specific field to its default value.

```typescript
const { resetField } = useForm();

// Reset individual fields
resetField("email");
resetField("password");

// Reset field on error
if (apiError) {
  resetField("password"); // Clear password on login error
}
```

#### Field State Queries

##### getFieldState

**Type:** `<Name extends keyof T>(name: Name) => FieldState`

Get detailed state information for a specific field.

```typescript
interface FieldState {
  isDirty: boolean;
  isTouched: boolean;
  error?: string;
}

const { getFieldState } = useForm();

const emailState = getFieldState("email");
console.log(emailState.isDirty); // Has field been modified?
console.log(emailState.isTouched); // Has field been interacted with?
console.log(emailState.error); // Current field error
```

##### isDirty

**Type:** `<Name extends keyof T>(name?: Name) => boolean`

Check if the form or a specific field has been modified.

```typescript
const { isDirty } = useForm();

// Check if entire form is dirty
const formIsDirty = isDirty();

// Check if specific field is dirty
const emailIsDirty = isDirty("email");

// Show unsaved changes warning
useEffect(() => {
  const handleBeforeUnload = (e) => {
    if (isDirty()) {
      e.preventDefault();
      e.returnValue = "You have unsaved changes";
    }
  };

  window.addEventListener("beforeunload", handleBeforeUnload);
  return () => window.removeEventListener("beforeunload", handleBeforeUnload);
}, [isDirty]);
```

##### Field State Utilities

```typescript
const form = useForm();

// Get dirty and touched fields
const dirtyFields = form.getDirtyFields(); // { email: true, name: false }
const touchedFields = form.getTouchedFields(); // { email: true, password: true }

// Individual field checks
const isEmailDirty = form.isFieldDirty("email");
const isEmailTouched = form.isFieldTouched("email");
const isEmailValid = form.isFieldValid("email");

// Form-wide checks
const hasAnyErrors = form.hasErrors();
const errorCount = form.getErrorCount();
```

#### Touched State Management

##### markAllTouched

**Type:** `() => void`

Mark all fields as touched (useful for showing all errors).

```typescript
const { markAllTouched } = useForm();

// Show all validation errors
const handleShowAllErrors = () => {
  markAllTouched();
};

// Mark all touched before submit
const handleSubmit = (data) => {
  markAllTouched(); // Show all errors if validation fails
  // ... submit logic
};
```

##### markFieldTouched / markFieldUntouched

**Type:** `(name: string) => void`

Mark specific fields as touched or untouched.

```typescript
const { markFieldTouched, markFieldUntouched } = useForm();

// Mark field as touched
markFieldTouched("email");

// Mark field as untouched (hide errors)
markFieldUntouched("email");

// Touch field programmatically
const handleFieldFocus = (fieldName) => {
  markFieldTouched(fieldName);
};
```

#### Error Management

##### setError

**Type:** `<Name extends keyof T>(name: Name, error: string) => void`

Manually set an error for a specific field.

```typescript
const { setError } = useForm();

// Set field-specific errors
setError("email", "This email is already taken");
setError("username", "Username must be unique");

// Set general form errors
setError("general", "Something went wrong. Please try again.");

// API error handling
const handleSubmit = async (data) => {
  try {
    await submitForm(data);
  } catch (apiError) {
    if (apiError.fieldErrors) {
      Object.entries(apiError.fieldErrors).forEach(([field, message]) => {
        setError(field, message);
      });
    } else {
      setError("general", "Submission failed");
    }
  }
};
```

##### clearErrors

**Type:** `(name?: keyof T) => void`

Clear errors for a specific field or all fields.

```typescript
const { clearErrors } = useForm();

// Clear specific field error
clearErrors("email");

// Clear all errors
clearErrors();

// Clear errors when user starts fixing them
const email = watch("email");
useEffect(() => {
  if (email) {
    clearErrors("email");
  }
}, [email, clearErrors]);
```

##### trigger

**Type:** Overloaded function for manual validation

Manually trigger validation for fields.

```typescript
const { trigger } = useForm();

// Validate all fields
const isFormValid = await trigger();

// Validate specific field
const isEmailValid = await trigger("email");

// Validate multiple fields
const areFieldsValid = await trigger(["email", "password"]);

// Trigger validation on blur
const handleEmailBlur = async () => {
  const isValid = await trigger("email");
  if (!isValid) {
    setFocus("email");
  }
};

// Validate before proceeding to next step
const handleNextStep = async () => {
  const isCurrentStepValid = await trigger(["email", "password"]);
  if (isCurrentStepValid) {
    setCurrentStep(currentStep + 1);
  }
};
```

#### Focus Management

##### setFocus

**Type:** `<Name extends keyof T>(name: Name, options?: SetFocusOptions) => void`

Set focus to a specific field.

```typescript
interface SetFocusOptions {
  shouldSelect?: boolean;
}

const { setFocus } = useForm();

// Focus field
setFocus("email");

// Focus and select text
setFocus("email", { shouldSelect: true });

// Focus first error field
const handleSubmit = async (data) => {
  const isValid = await trigger();
  if (!isValid) {
    const firstErrorField = Object.keys(formState.errors)[0];
    setFocus(firstErrorField);
  }
};

// Focus field after async validation
const validateEmail = async () => {
  const isValid = await trigger("email");
  if (!isValid) {
    setFocus("email");
  }
};
```

#### Array Operations

##### addArrayItem

**Type:** `(path: string, item: any) => void`

Add an item to an array field.

```typescript
const { addArrayItem } = useForm();

// Add item to array
addArrayItem("hobbies", "reading");
addArrayItem("users", { name: "", email: "" });

// Add item to nested array
addArrayItem("profile.skills", "JavaScript");

// Dynamic list management
const handleAddUser = () => {
  addArrayItem("users", {
    name: "",
    email: "",
    role: "user",
  });
};
```

##### removeArrayItem

**Type:** `(path: string, index: number) => void`

Remove an item from an array field.

```typescript
const { removeArrayItem } = useForm();

// Remove item by index
removeArrayItem("hobbies", 0);
removeArrayItem("users", 2);

// Remove item from nested array
removeArrayItem("profile.skills", 1);

// Dynamic list management
const handleRemoveUser = (index) => {
  removeArrayItem("users", index);
};
```

#### Advanced Form Control

##### submit

**Type:** `() => Promise<void>`

Submit the form programmatically (bypasses form element submission).

```typescript
const { submit } = useForm();

// Submit form programmatically
const handleSave = async () => {
  await submit();
};

// Submit with custom logic
const handleSaveAndContinue = async () => {
  try {
    await submit();
    navigateToNextPage();
  } catch (error) {
    console.error("Submission failed:", error);
  }
};
```

##### submitAsync

**Type:** `() => Promise<{ success: true; data: Output } | { success: false; errors: FormErrors<T> }>`

Submit the form and return detailed result information.

```typescript
const { submitAsync } = useForm();

const handleSubmit = async () => {
  const result = await submitAsync();

  if (result.success) {
    console.log("Form submitted successfully:", result.data);
    showSuccessMessage();
  } else {
    console.log("Validation errors:", result.errors);
    showErrorSummary(result.errors);
  }
};
```

##### canSubmit

**Type:** `boolean`

Computed property indicating whether the form can be submitted.

```typescript
const { canSubmit } = useForm();

// Enable/disable submit button
<button type="submit" disabled={!canSubmit}>
  Submit
</button>;

// Conditional submission logic
const handleKeyPress = (e) => {
  if (e.key === "Enter" && canSubmit) {
    handleSubmit();
  }
};
```

#### Form History & Persistence

##### getSnapshot

**Type:** `() => FormSnapshot<T>`

Get a snapshot of the current form state for history/undo functionality.

```typescript
interface FormSnapshot<T> {
  values: Partial<T>;
  errors: Partial<Record<keyof T, string>>;
  touched: Partial<Record<keyof T, boolean>>;
  timestamp: number;
  isDirty: boolean;
}

const { getSnapshot } = useForm();

// Save form state
const snapshot = getSnapshot();
localStorage.setItem("formBackup", JSON.stringify(snapshot));

// Create undo functionality
const [history, setHistory] = useState([]);

const saveToHistory = () => {
  const snapshot = getSnapshot();
  setHistory((prev) => [...prev, snapshot]);
};
```

##### restoreSnapshot

**Type:** `(snapshot: FormSnapshot<T>) => void`

Restore form state from a snapshot.

```typescript
const { restoreSnapshot } = useForm();

// Restore from localStorage
const savedSnapshot = localStorage.getItem("formBackup");
if (savedSnapshot) {
  restoreSnapshot(JSON.parse(savedSnapshot));
}

// Implement undo
const handleUndo = () => {
  if (history.length > 0) {
    const lastSnapshot = history[history.length - 1];
    restoreSnapshot(lastSnapshot);
    setHistory((prev) => prev.slice(0, -1));
  }
};
```

##### hasChanges / getChanges

**Type:** `() => boolean` / `() => Partial<T>`

Check for changes or get changed values since form initialization.

```typescript
const { hasChanges, getChanges } = useForm();

// Check if form has any changes
const unsavedChanges = hasChanges();

// Get only the changed values
const changedValues = getChanges();
console.log("Changed fields:", changedValues);

// Show unsaved changes warning
useEffect(() => {
  if (hasChanges()) {
    const handler = (e) => {
      e.preventDefault();
      e.returnValue = "You have unsaved changes";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }
}, [hasChanges]);
```

#### File Operations

##### File Management Methods

```typescript
const form = useForm();

// Add file to field
form.addFile("avatar", selectedFile);

// Remove file from field
form.removeFile("avatar", 0); // Remove by index
form.removeFile("avatar"); // Remove all files

// Clear all files from field
form.clearFiles("avatar");

// Get file information
const fileInfo = form.getFileInfo(file);
console.log(fileInfo.size, fileInfo.type, fileInfo.lastModified);

// Read a preview: a data URL for images, null for other files
const previewUrl = await form.getFilePreview(file);

// Previews of files picked through a registered input
console.log(form.filePreview); // { avatar: 'data:image/png;base64,...', document: null }
```

`filePreview` holds an entry only while its file is the field's value. The entry is
`null` while an image loads. Files added with `addFile` or `setValue` get no
automatic preview, so call `getFilePreview` for those.

## Usage Examples

### Basic Form

```typescript
import { useForm } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

function LoginForm() {
  const { register, handleSubmit, formState } = useForm({
    validators: { onChange: schema },
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(
    (data) => console.log("Login successful:", data),
    (errors) => console.log("Validation errors:", errors)
  );

  return (
    <form onSubmit={onSubmit}>
      <div>
        <input {...register("email")} placeholder="Email" />
        {formState.errors.email && (
          <span className="error">{formState.errors.email}</span>
        )}
      </div>

      <div>
        <input
          {...register("password")}
          type="password"
          placeholder="Password"
        />
        {formState.errors.password && (
          <span className="error">{formState.errors.password}</span>
        )}
      </div>

      <button
        type="submit"
        disabled={!formState.isValid || formState.isSubmitting}
      >
        {formState.isSubmitting ? "Signing in..." : "Sign In"}
      </button>
    </form>
  );
}
```

### Advanced Form with Async Validation

```typescript
function RegistrationForm() {
  const { register, handleSubmit, formState, setError, clearErrors } = useForm({
    validators: { onChange: registrationSchema },
    fieldValidators: {
      username: {
        onChangeAsync: async (value) => {
          if (!value) return { isValid: true };

          const available = await checkUsernameAvailability(value);
          return available
            ? { isValid: true }
            : { errors: { username: "Username already taken" } };
        },
        asyncDebounceMs: 500,
      },
    },
    defaultValues: {
      username: "",
      email: "",
      password: "",
      confirmPassword: "",
    },
  });

  const onSubmit = handleSubmit(async (data) => {
    try {
      await registerUser(data);
      console.log("Registration successful!");
    } catch (apiError) {
      if (apiError.fieldErrors) {
        Object.entries(apiError.fieldErrors).forEach(([field, message]) => {
          setError(field, message);
        });
      }
    }
  });

  return (
    <form onSubmit={onSubmit}>
      <div>
        <input {...register("username")} placeholder="Username" />
        {formState.errors.username && (
          <span className="error">{formState.errors.username}</span>
        )}
      </div>

      {/* Other fields... */}

      <button
        type="submit"
        disabled={!formState.isValid || formState.isSubmitting}
      >
        {formState.isSubmitting ? "Creating Account..." : "Create Account"}
      </button>
    </form>
  );
}
```

## TypeScript Integration

### Type-Safe Form Definition

```typescript
interface UserProfile {
  personal: {
    firstName: string;
    lastName: string;
    email: string;
  };
  preferences: {
    theme: "light" | "dark";
    notifications: boolean;
  };
  hobbies: string[];
}

const form = useForm<UserProfile>({
  defaultValues: {
    personal: { firstName: "", lastName: "", email: "" },
    preferences: { theme: "light", notifications: true },
    hobbies: [],
  },
});

// TypeScript provides full autocomplete and type checking
form.setValue("personal.firstName", "John"); // ✅ Type-safe
form.setValue("personal.age", 25); // ❌ TypeScript error
form.register("preferences.theme"); // ✅ Type-safe
```

### Generic Form Component

```typescript
interface FormProps<T extends Record<string, any>> {
  schema: z.ZodType<T>;
  defaultValues: Partial<T>;
  onSubmit: (data: T) => void;
}

function GenericForm<T extends Record<string, any>>({
  schema,
  defaultValues,
  onSubmit,
}: FormProps<T>) {
  const form = useForm<T>({
    validators: { onChange: schema },
    defaultValues,
  });

  return (
    <form onSubmit={form.handleSubmit(onSubmit)}>
      {/* Render fields based on schema */}
    </form>
  );
}
```

## Best Practices

### 1. Use TypeScript for Type Safety

```typescript
// Define your form data interface
interface ContactForm {
  name: string;
  email: string;
  message: string;
}

// Use it with useForm for full type safety
const form = useForm<ContactForm>({
  defaultValues: { name: "", email: "", message: "" },
});
```

### 2. Optimize Re-renders with Selector Subscriptions

```typescript
import {
  FormProvider,
  useFormSelector,
  useField,
  shallowEqual,
} from "el-form-react-hooks";

const form = useForm<{ items: Array<{ id: number }>; email: string }>({
  defaultValues: { items: [{ id: 1 }], email: "" },
});

// Subscribe to a specific field's slice (value/error/touched)
function EmailField() {
  const { value, error, touched } = useField<any, any>("email" as any);
  const props = form.register("email");
  return (
    <div>
      <input {...(props as any)} />
      {touched && error && <span className="error">{error}</span>}
    </div>
  );
}

// Subscribe to a selected slice with custom equality
function ItemsList() {
  const items = useFormSelector((s) => s.values.items ?? [], shallowEqual);
  return (
    <ul>
      {items.map((it) => (
        <li key={it.id}>{it.id}</li>
      ))}
    </ul>
  );
}

function App() {
  return (
    <FormProvider form={form}>
      <EmailField />
      <ItemsList />
    </FormProvider>
  );
}
```

Notes:

- `useField(path)` re-renders only when that field’s value, error, or touched changes.
- `useFormSelector(selector, equality?)` re-renders when the selector result changes; pass `shallowEqual` for arrays/objects to avoid unnecessary updates.
- SSR: the server snapshot matches the client’s initial selector result to avoid hydration mismatches.

### 3. Handle Loading States Properly

```typescript
const form = useForm();

// Show loading during async operations
{
  form.formState.isSubmitting && <LoadingSpinner />;
}

// Disable form during submission
<fieldset disabled={form.formState.isSubmitting}>{/* form fields */}</fieldset>;
```

### 4. Implement Proper Error Handling

```typescript
const handleSubmit = async (data) => {
  try {
    await submitData(data);
  } catch (error) {
    if (error.fieldErrors) {
      // Handle field-specific errors
      Object.entries(error.fieldErrors).forEach(([field, message]) => {
        setError(field, message);
      });
    } else {
      // Handle general errors
      setError("general", error.message || "Something went wrong");
    }
  }
};
```

## See Also

- **[useForm Guide](../guides/use-form.md)** - Comprehensive guide with examples
- **[Error Handling Guide](../guides/error-handling.md)** - Error management patterns
- **[Async Validation Guide](../guides/async-validation.md)** - Server-side validation
- **[FormProvider API](./form-provider.md)** - Context-based form sharing

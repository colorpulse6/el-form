---
sidebar_position: 5
title: Component Reusability
description: Patterns for reusable form components in El Form—context, prop-passing, and hybrid approaches with trade-offs and examples.
keywords:
  - reusable form components
  - form context pattern
  - prop passing pattern
  - hybrid form components
  - el form reusability
---

# Component Reusability

One of El Form's key strengths is supporting multiple patterns for building reusable form components. Different teams have different preferences, and El Form accommodates them all.

## Three Patterns

El Form supports three distinct patterns for component reusability:

1. **Context Pattern** - Components get form instance from React context
2. **Prop-Passing Pattern** - Form instance is passed explicitly as props
3. **Hybrid Pattern** - A wrapper chooses a prop-based component or a separate
   context consumer.

`useFormContext()` deliberately throws outside `FormProvider`, so a hybrid must
keep its provider consumer in a separate component.

## Context Pattern

This pattern uses React Context to provide the form instance to child components. It's similar to how libraries like TanStack Query work.

### Basic Usage

```typescript
import { FormProvider, useFormContext } from "el-form-react-hooks";

function EmailField() {
  const { form } = useFormContext<{ email: string; password: string }>();
  const { register, formState } = form;

  return (
    <div>
      <label htmlFor="email">Email</label>
      <input id="email" {...register("email")} placeholder="Enter your email" />
      {formState.errors.email && (
        <span className="error">{formState.errors.email}</span>
      )}
    </div>
  );
}

function PasswordField() {
  const { form } = useFormContext<{ email: string; password: string }>();
  const { register, formState } = form;

  return (
    <div>
      <label htmlFor="password">Password</label>
      <input
        id="password"
        type="password"
        {...register("password")}
        placeholder="Enter your password"
      />
      {formState.errors.password && (
        <span className="error">{formState.errors.password}</span>
      )}
    </div>
  );
}

// Usage
function LoginForm() {
  const form = useForm({
    validators: { onChange: loginSchema },
    defaultValues: { email: "", password: "" },
  });

  return (
    <FormProvider form={form}>
      <form onSubmit={form.handleSubmit(handleLogin)}>
        <EmailField />
        <PasswordField />
        <button type="submit">Sign In</button>
      </form>
    </FormProvider>
  );
}
```

### Advanced Context Components

You can build more sophisticated components with the context pattern:

```typescript
interface FieldProps {
  name: string;
  label: string;
  type?: string;
  placeholder?: string;
  required?: boolean;
}

function FormField({
  name,
  label,
  type = "text",
  placeholder,
  required,
}: FieldProps) {
  const { form } = useFormContext();
  const { register, formState } = form;
  const error = formState.errors[name];
  const isTouched = formState.touched[name];

  return (
    <div className={`field ${error && isTouched ? "field-error" : ""}`}>
      <label htmlFor={name}>
        {label}
        {required && <span className="required">*</span>}
      </label>

      <input
        id={name}
        type={type}
        {...register(name)}
        placeholder={placeholder}
        aria-invalid={error && isTouched ? "true" : "false"}
        aria-describedby={error && isTouched ? `${name}-error` : undefined}
      />

      {error && isTouched && (
        <span id={`${name}-error`} className="error-message">
          {error}
        </span>
      )}
    </div>
  );
}

// Usage becomes very clean
<FormProvider form={form}>
  <form onSubmit={form.handleSubmit(handleSubmit)}>
    <FormField name="email" label="Email" type="email" required />
    <FormField name="password" label="Password" type="password" required />
    <FormField
      name="confirmPassword"
      label="Confirm Password"
      type="password"
      required
    />
    <button type="submit">Create Account</button>
  </form>
</FormProvider>;
```

### Pros and Cons

**Pros:**

- Clean, declarative component usage
- No prop drilling
- Components are lightweight (no form prop needed)
- Easy to add new fields without changing parent components
- Similar to popular libraries like TanStack Query

**Cons:**

- Components are coupled to the context (harder to test in isolation)
- Must be wrapped in FormProvider to work
- Can be harder to trace data flow in large components
- Context changes cause re-renders for all consuming components

## Prop-Passing Pattern

This pattern explicitly passes the form instance as a prop to each component. It's similar to how libraries like Conform work.

### Basic Usage

```typescript
interface FormFieldProps {
  name: string;
  label: string;
  form: UseFormReturn<Record<string, any>>;
  type?: string;
  placeholder?: string;
}

function EmailField({
  form,
  label = "Email",
}: {
  form: UseFormReturn<Record<string, any>>;
  label?: string;
}) {
  const { register, formState } = form;

  return (
    <div>
      <label htmlFor="email">{label}</label>
      <input id="email" {...register("email")} placeholder="Enter your email" />
      {formState.errors.email && (
        <span className="error">{formState.errors.email}</span>
      )}
    </div>
  );
}

function PasswordField({
  form,
  label = "Password",
}: {
  form: UseFormReturn<Record<string, any>>;
  label?: string;
}) {
  const { register, formState } = form;

  return (
    <div>
      <label htmlFor="password">{label}</label>
      <input
        id="password"
        type="password"
        {...register("password")}
        placeholder="Enter your password"
      />
      {formState.errors.password && (
        <span className="error">{formState.errors.password}</span>
      )}
    </div>
  );
}

// Usage
function LoginForm() {
  const form = useForm({
    validators: { onChange: loginSchema },
    defaultValues: { email: "", password: "" },
  });

  return (
    <form onSubmit={form.handleSubmit(handleLogin)}>
      <EmailField form={form} />
      <PasswordField form={form} />
      <button type="submit">Sign In</button>
    </form>
  );
}
```

### Generic Reusable Components

The prop-passing pattern works well for generic components:

```typescript
import type { Path, UseFormReturn } from "el-form-react-hooks";

interface FormFieldProps<T extends Record<string, any> = Record<string, any>> {
  name: Path<T>;
  label: string;
  form: UseFormReturn<T>;
  type?: string;
  placeholder?: string;
  required?: boolean;
}

function FormField<T extends Record<string, any>>({
  name,
  label,
  form,
  type = 'text',
  placeholder,
  required
}: FormFieldProps<T>) {
  const { register, formState } = form;
  const error = formState.errors[name];
  const isTouched = formState.touched[name];

  return (
    <div className={`field ${error && isTouched ? 'field-error' : ''}`}>
      <label htmlFor={name}>
        {label}
        {required && <span className="required">*</span>}
      </label>

      <input
        id={name}
        type={type}
        {...register(name)}
        placeholder={placeholder}
        aria-invalid={error && isTouched ? 'true' : 'false'}
        aria-describedby={error && isTouched ? `${name}-error` : undefined}
      />

      {error && isTouched && (
        <span id={`${name}-error`} className="error-message">
          {error}
        </span>
      )}
    </div>
  );
}

// Usage with full type safety
interface LoginForm {
  email: string;
  password: string;
}

const form = useForm<LoginForm>({ /* ... */ });

<FormField<LoginForm> name="email" label="Email" form={form} />
<FormField<LoginForm> name="password" label="Password" form={form} type="password" />
```

### Pros and Cons

**Pros:**

- Explicit data flow (easy to trace where form comes from)
- Components are easy to test (just pass a mock form)
- No context dependencies
- Better TypeScript inference with generic types
- Components can work with multiple forms simultaneously

**Cons:**

- More verbose (every component needs the form prop)
- Prop drilling for nested components
- Larger component API surface
- Need to thread form prop through component trees

## Hybrid Pattern

### One call site, unconditional hooks

Use a shared prop-based field plus a separate provider consumer. The outer
wrapper chooses which component to render before either one calls a hook:

```tsx
import { useFormContext, type UseFormReturn } from "el-form-react-hooks";

type LoginValues = { email: string };
type FieldProps = { name: "email"; label: string; form: UseFormReturn<LoginValues> };

function FieldView({ name, label, form }: FieldProps) {
  return (
    <label>
      {label}
      <input {...form.register(name)} />
      {form.formState.errors[name] && <span>{form.formState.errors[name]}</span>}
    </label>
  );
}

function ContextField(props: Omit<FieldProps, "form">) {
  const { form } = useFormContext<LoginValues>();
  return <FieldView {...props} form={form} />;
}

type HybridFieldProps = Omit<FieldProps, "form"> & { form?: UseFormReturn<LoginValues> };

function HybridField({ form, ...props }: HybridFieldProps) {
  return form ? <FieldView {...props} form={form} /> : <ContextField {...props} />;
}

// Works under a provider.
<FormProvider form={form}><HybridField name="email" label="Email" /></FormProvider>

// Works without a provider.
<HybridField name="email" label="Email" form={form} />
```

The shared call site remains useful, while the context hook always runs inside
`ContextField`, where a provider is required.

## Choosing the Right Pattern

### Use Context Pattern When:

- Your team prefers declarative, clean component usage
- You have many nested form components
- You're building forms with lots of fields
- Your team is familiar with libraries like TanStack Query
- You prefer minimal boilerplate in component usage

### Use Prop-Passing Pattern When:

- Your team values explicit data flow
- You need components that work with multiple forms
- You prioritize testability and isolation
- You're building a component library for other teams
- Your team is familiar with libraries like Conform

## Best Practices

### Type Safety

Always provide good TypeScript interfaces:

```typescript
import type { UseFormReturn } from "el-form-react-hooks";

interface FormFieldProps<T extends Record<string, any> = Record<string, any>> {
  name: keyof T;
  form: UseFormReturn<T>;
  // ... other props
}
```

### Error Handling

Provide clear error messages for missing context:

```typescript
const { form } = useFormContext<MyValues>();
// useFormContext throws when this component is not under FormProvider.
```

### Testing

Different patterns require different testing approaches:

```typescript
// Testing context pattern
test("context pattern component", () => {
  const mockForm = createMockForm();
  render(
    <FormProvider form={mockForm}>
      <EmailField />
    </FormProvider>
  );
  // assertions...
});

// Testing prop-passing pattern
test("prop-passing pattern component", () => {
  const mockForm = createMockForm();
  render(<EmailField form={mockForm} />);
  // assertions...
});

```

## Migration Between Patterns

### From Context to Prop-Passing

```typescript
// Before (context only)
function EmailField() {
  const { form } = useFormContext();
  const { register, formState } = form;
  // ...
}

// After (prop-passing)
function EmailField({ form }: { form: UseFormReturn<{ email: string }> }) {
  const { register, formState } = form;
  // ...
}

```

### From Prop-Passing to Context

```typescript
// Before (prop-passing only)
function EmailField({ form }: { form: UseFormReturn<{ email: string }> }) {
  const { register, formState } = form;
  // ...
}

// After (context only)
function EmailField() {
  const { form } = useFormContext();
  const { register, formState } = form;
  // ...
}
```

## Real-World Examples

### Complex Form with Separate Forms

```typescript
function UserProfileForm() {
  const personalForm = useForm({
    /* personal info schema */
  });
  const addressForm = useForm({
    /* address schema */
  });

  return (
    <div>
      {/* Context pattern for personal info */}
      <FormProvider form={personalForm}>
        <fieldset>
          <legend>Personal Information</legend>
          <FormField name="firstName" label="First Name" />
          <FormField name="lastName" label="Last Name" />
          <FormField name="email" label="Email" />
        </fieldset>
      </FormProvider>

      {/* Prop-passing for address (different form) */}
      <fieldset>
        <legend>Address</legend>
        <FormField name="street" label="Street" form={addressForm} />
        <FormField name="city" label="City" form={addressForm} />
        <FormField name="zipCode" label="ZIP Code" form={addressForm} />
      </fieldset>
    </div>
  );
}
```

Use a context component for one form tree and a prop-based component when an
explicit form reference is clearer.

## Next Steps

- [Form State Concepts](./form-state.md) - Understand how form state flows through these patterns
- [useForm Guide](../guides/use-form.md) - Build custom forms with your preferred pattern
- [Custom Components Guide](../guides/custom-components.md) - Create your own reusable form components

// Reference topics bundled in the local MCP server.
export interface Topic {
  key: string;
  title: string;
  content: string;
}

export const OVERVIEW = `El Form is a TypeScript-first React form library. AutoForm generates a form from a schema. useForm gives a custom layout access to the same validation engine.
Install el-form-react for the React library, or el-form-react-components for AutoForm and el-form-react-hooks for a custom form.
Discover available topics with el_form_list_topics or el_form_search. Use el_form_get_topic for agent-workflow, then el_form_scaffold_form, el_form_validate_schema and el_form_explain_validation_error.
Docs: https://elform.dev/docs/intro
Machine-readable reference: https://elform.dev/llms-full.txt`;

export const KNOWLEDGE: Topic[] = [
  {
    key: "installation",
    title: "Installation",
    content: `Install the package you import.
  npm install el-form-react-components zod    # AutoForm
  npm install el-form-react-hooks zod         # useForm with Zod
  npm install el-form-react                  # umbrella, hooks and components
Import "el-form-react-components/styles.css" when using built-in component styles. Use the zod version in your application. The generated examples target Zod 3.22+ or 4. El Form also accepts Yup, Valibot and custom validation rules. Install the adapter library you use.

## First form setup
For a first schema-driven React form, install the components package and Zod, define one object schema, then start with AutoForm. Install the hooks package when the first form needs a manual layout.

## Hooks imports and the application wrapper
Import useForm and FormProvider from el-form-react-hooks. Create the form in an application component, then wrap child fields in a FormProvider with the form prop. The umbrella el-form-react package exports both hooks and components when one package is preferred.`,
  },
  {
    key: "autoform",
    title: "AutoForm",
    content: `AutoForm renders fields from an object schema. Supply a typed submit callback to deliver the validated result to your application.

  import { AutoForm } from "el-form-react-components";
  import "el-form-react-components/styles.css";
  import { z } from "zod";

  const schema = z.object({ email: z.string().email() });
  type Props = { save: (data: z.output<typeof schema>) => Promise<void> };
  export function ContactForm({ save }: Props) {
    return <AutoForm schema={schema} onSubmit={save}
      fields={[{ name: "email", label: "Email address", type: "email" }]} />;
  }

## Generated automatic layout versus manual custom controls
Choose AutoForm when a schema can describe the controls and a generated layout is useful. Choose useForm when the page needs a custom layout, custom controls, or interaction that generated fields do not describe. Both paths use the same form state model.

## Zod schemas, JSON Schema, and conditional generated fields
AutoForm reads Zod object metadata to generate React controls. A plain JSON Schema for a customer record is portable validation input, not an AutoForm schema that can produce a complete React form automatically. Model the form with Zod instead. AutoForm can render a Zod discriminated union's configured branches; for arbitrary conditional questions, wire the condition and branch UI explicitly with FormSwitch or a custom layout.

## Share a theme and component mapping
AutoForm supports the default, minimal, dark, card, inline and dense presets. Pass a named theme when scaffolding AutoForm. For your own design, pass theme, classNames and componentMap together. Use a typed AutoFormDesign object to share the same styling and field mapping across forms. AutoForm also accepts layout, columns, fieldValidators and customErrorComponent. Use the schema for constraints such as minimum length. See field-types and schema-transforms.`,
  },
  {
    key: "useform",
    title: "useForm for custom layouts",
    content: `Use useForm for a custom layout. Pass a primary schema to get separate input and output types.

  const schema = z.object({ email: z.string().email() });
  const form = useForm({ schema, defaultValues: { email: "" } });
  const onSubmit = form.handleSubmit(save);

Use <form onSubmit={onSubmit}> with an associated label, <input {...form.register("email")} />, and a submit button. Display form.formState.errors.email as a string. Use form.watch() to read current editable values, form.setValue() to change one and form.reset() to restore defaults. Await form.submit() for a programmatic submission. See schema-transforms for parsed output.

## Manual layouts, bespoke controls, and custom interaction
Use useForm when you choose the markup and layout yourself. It is the route for a first custom React form, reusable controls, conditional UI, and an editor whose values or interaction do not match a generated layout. Keep the library's form state, register and handleSubmit while rendering your own grid, columns, sidebar, page structure, dialog, button, or other third-party UI primitives.

validators and fieldValidators configure additional checks on change, blur or submit.`,
  },
  {
    key: "validation",
    title: "Validation and asynchronous checks",
    content: `An explicit schema validates and parses input at submit. Use Zod 3 or 4, or select a Standard Schema v1 provider such as Yup or Valibot with useForm({ schema }). Yup and Valibot under validators check editable values. Choose the explicit schema option for their parsed output. Supply a fieldValidators entry for asynchronous validation of one field.

  const form = useForm({
    defaultValues: { email: "" },
    validators: {
      onSubmit: ({ value }: { value: { email: string } }) =>
        value.email.includes("@") ? undefined : { fields: { email: "Enter an email" } }
    }
  });

## Async availability checks
Use a field validator for an asynchronous availability check such as an email or username lookup. Keep the check in your application, return its field message, and test pending and rejected states before allowing a save. handleSubmit awaits async validation; disable a submit control from form.formState.isValidating while a change or blur check is in flight when that is the desired UI.

## Immediate checks and debounced remote checks
Use an onChange schema or field validator for immediate checks such as password confirmation. Use onChangeAsync with asyncDebounceMs for a remote coupon or availability request after typing pauses. Async checks run after sync checks pass unless configured otherwise.

## Portable JSON Schema is not a React form schema
The form-level validator receives the whole form under value. For state management without rules, use useForm({ defaultValues: { email: "" } }). The el_form_validate_schema tool checks portable JSON Schema against examples. JSON Schema is useful for portable validation, but it does not automatically become a React schema, generated React fields, or an AutoForm input. Supply the Zod or Standard Schema used by the application to useForm or AutoForm. Run the actual application schema to test transforms or custom callbacks.`,
  },
  {
    key: "error-handling",
    title: "Error handling",
    content: `El Form exposes field errors as strings. A form-level schema issue appears at errors.form. To show an error returned by your server, put it on the field with form.setError and a typed field key. Call form.setFocus("email") to move focus to a registered input after a failed server request.

  const form = useForm({ defaultValues: { email: "" } });
  form.setError("email", "This email is already taken");
  form.clearErrors("email");
  form.clearErrors();

## Render field errors and an accessible error summary
In custom forms, render each string from form.formState.errors below its matching input and connect that element with aria-describedby. A summary banner can list the same invalid fields at the top; keep the per-input linked message so assistive technology announces the local error. AutoForm handles field errors and accepts a customErrorComponent with errors and touched for a summary. To inspect an error map over MCP, call el_form_explain_validation_error with {"errors":{"items.0.name":"Enter a name"}}. Its structured result includes the path ["items",0,"name"].`,
  },
  {
    key: "reusability",
    title: "Reusable field components",
    content: `Use FormProvider to share a form with nested child components. useFormContext returns an object with a form property. Call the hook inside a component rendered under that provider.

  import { FormProvider, useFormContext } from "el-form-react-hooks";
  function EmailField() {
    const { form } = useFormContext<{ email: string }>();
    return <label>Email <input type="email" {...form.register("email")} /></label>;
  }

  <FormProvider form={form}><EmailField /></FormProvider>

## Share labeled fields, error styling, and appearance
For a reactive value, error and touched state, use useField inside the provider. Create an application field component when several forms need the same label, input, error styling, and dark or brand appearance; share it below FormProvider. A component intended to work outside a provider should receive its form or field props explicitly.

## Conditional fields and drag-and-drop need application wiring
Render conditional fields from current values and define branch rules in the application. For repeated rows, connect a drag-and-drop library event to the field-array move operation; El Form does not supply drag-and-drop behavior by itself.`,
  },
  {
    key: "field-arrays",
    title: "Repeating rows and order line items with useFieldArray",
    content: `To add, remove, reorder or edit repeated rows, use a custom form and useFieldArray under a FormProvider. The scaffold tool generates a starting point: describe the rows with an array field and set api to useform for editable markup. It adds and removes rows. Add reordering yourself. Call useForm({ schema, defaultValues }) so input rows can hold strings while the submit callback receives parsed numbers.

Use fields.map((field, index) => ...) with key={field.id}. Register the current index as a dotted path, for example "lines.0.quantity". Use a text input with inputMode="numeric" to retain "003" in the editor. Place a useField subscription at the row input to read its value, touched state and error.

Acceptance example: add a line with quantity "00", move it before a line containing "003", and submit. Expect quantities [0, 3] in order and a total of 3. Reject "three" at the correct row, focus its input and verify the corrected submission. In MCP diagnostics an issue for the first quantity has path ["lines", 0, "quantity"].
Example: https://elform.dev/docs/guides/array-fields#submit-parsed-line-items`,
  },
  {
    key: "field-types",
    title: "Field types",
    content: `The scaffold tool supports text, email, password, number, textarea, checkbox, select, date, url, tel, object and array. Names are unique within their list and contain no dots. Supply select choices as an array of strings in the options property. Generated passwords require eight Unicode code points. A required checkbox accepts either boolean value. Add a consent rule in your application when it must be true.

  { "name": "role", "type": "select", "options": ["owner", "member"] }

## Rules
A number takes min, max and integer. A text, textarea, password or tel takes minLength and maxLength, counted in Unicode code points. An array takes minItems and maxItems. The generated Zod schema, JSON Schema and test all apply the same rules.

  { "name": "seats", "type": "number", "integer": true, "min": 1, "max": 50 }

## Nested objects and repeating rows
An object groups its fields. An array repeats one row of its fields. Objects and arrays nest up to three levels, and a row cannot contain another array. A form can have 100 fields in total.

  { "name": "billing", "type": "object", "fields": [{ "name": "city" }] }
  { "name": "lines", "type": "array", "minItems": 1, "fields": [
    { "name": "sku" }, { "name": "quantity", "type": "number", "min": 1 }] }

A generated AutoForm with an array needs el-form-react-components 5.0.2 or later.

AutoForm's React fields prop uses label/value option objects. The generator converts the tool input into React props.

  { name: "role", type: "select", label: "Role",
    options: [{ label: "Owner", value: "owner" }, { label: "Member", value: "member" }] }

Additional field config keys include label, placeholder, colSpan, required, className and component. In your own AutoForm, put numeric and length constraints in the schema.`,
  },
  {
    key: "schema-transforms",
    title: "Schema input and parsed output",
    content: `register, watch, setValue and defaultValues use the schema input type. handleSubmit, AutoForm onSubmit and the data in a successful submitAsync() result use the parsed output.

  const schema = z.object({ seats: z.string().regex(/^\\d+$/).transform(Number) });
  const form = useForm({ schema, defaultValues: { seats: "2" } });
  const input: z.input<typeof schema> = { seats: "3" };
  form.setValue("seats", input.seats);
  form.handleSubmit(({ seats }) => { seats.toFixed(0); });

## Convert editable strings into API values at submit
Keep dates, booleans, currency and prices in the input shape the controls can edit, then validate and transform them in the schema. For example, validate a price string before transforming it to cents, and explicitly map an empty optional string to null. The submit callback receives that parsed output while the editor keeps its string value.

A schema can add or remove keys, return a scalar, or transform asynchronously. The editable state keeps its original shape after submission. An invalid parse calls the error path. useForm also accepts an explicit Standard Schema v1 parser, including Yup and Valibot, for transformed output. AutoForm reads Zod field metadata. Use a real submit test to verify the parsed result.`,
  },
  {
    key: "form-state",
    title: "Form state: dirty, touched and submit status",
    content: `form.formState holds values, errors, touched, dirtyFields, isDirty, isValid, isValidating, isSubmitting, isSubmitted, isSubmitSuccessful and submitCount. Errors are strings. Nested errors and dirtyFields use flat path keys, for example dirtyFields["profile.name"]. For one field, call form.getFieldState("profile.name") to get isDirty, isTouched and error.

## Unsaved changes and saving a new baseline
isDirty compares the current values with the defaults. After a save, call form.acceptValues(saved) to make the saved record the new default. form.reset() returns to the defaults. form.reset({ values }) shows other values, but later edits are still compared with the original defaults.

\`\`\`tsx
import { useForm } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.object({
  profile: z.object({ name: z.string().min(1, "Enter a name") }),
});
type Profile = z.output<typeof schema>;

export function ProfileForm({ save }: { save: (data: Profile) => Promise<Profile> }) {
  const form = useForm({ schema, defaultValues: { profile: { name: "Ada" } } });
  const { formState } = form;
  const name = form.getFieldState("profile.name");

  return (
    <form onSubmit={form.handleSubmit(async (data) => form.acceptValues(await save(data)))} noValidate>
      <label>Name <input {...form.register("profile.name")} /></label>
      {name.error && <p role="alert">{name.error}</p>}
      {formState.isDirty && <p>Unsaved changes</p>}
      <button type="button" onClick={() => form.reset()}>Discard</button>
      <button type="submit" disabled={!formState.isDirty || formState.isSubmitting}>Save</button>
    </form>
  );
}
\`\`\`

## Why a submit button stays disabled
isValid and canSubmit start as false, because nothing has been checked yet. In the default onSubmit mode they stay false until a submit or form.trigger() passes. Do not disable the submit button with !isValid or !canSubmit in that mode. Use isSubmitting. After a check on one field, isValid means that there are no known errors, not that every field was checked.

## Snapshots and changed values
form.getChanges() returns only the changed values. form.getSnapshot() and form.restoreSnapshot(snapshot) save and restore values, errors and touched state for undo or a draft. Files do not survive JSON storage.`,
  },
  {
    key: "performance",
    title: "Performance: useWatch, useField and useFormSelector",
    content: `The component that calls useForm re-renders on every edit. For a large form, put fields in child components under a FormProvider and wrap them in React.memo. Each child subscribes to only what it reads. Without React.memo, the parent still re-renders the children.

## Choose a subscription hook
useWatch<Values, "plan">("plan") returns a value. useWatch also takes an array of paths, or no argument for all values.
useField<Values, "email">("email") returns value, error and touched for one path.
useFormSelector((state) => state.isDirty) returns any derived slice of form state. Pass shallowEqual as the second argument when the selector builds a new object or array.
All three need a FormProvider. Outside a provider, use form.watch("plan"), which re-renders with the component that calls useForm.

\`\`\`tsx
import { memo } from "react";
import { FormProvider, useField, useForm, useFormContext, useFormSelector, useWatch } from "el-form-react-hooks";

type Values = { email: string; plan: string };

export const EmailField = memo(function EmailField() {
  const { form } = useFormContext<Values>();
  const { error } = useField<Values, "email">("email");
  return (
    <label>Email <input {...form.register("email")} />
      {error && <span role="alert">{error}</span>}
    </label>
  );
});

const PlanField = memo(function PlanField() {
  const { form } = useFormContext<Values>();
  useField<Values, "plan">("plan");
  return <label>Plan <input {...form.register("plan")} /></label>;
});

const Summary = memo(function Summary() {
  const plan = useWatch<Values, "plan">("plan");
  const isDirty = useFormSelector((state) => state.isDirty);
  return <output>{plan}{isDirty ? " (edited)" : ""}</output>;
});

export function AccountForm({ save }: { save: (data: Values) => void }) {
  const form = useForm<Values>({ defaultValues: { email: "", plan: "starter" } });
  return (
    <FormProvider form={form}>
      <form onSubmit={form.handleSubmit(save)}>
        <EmailField /><PlanField /><Summary />
        <button type="submit">Save</button>
      </form>
    </FormProvider>
  );
}
\`\`\`

A memoized field that calls form.register must also subscribe to its own path with useField or useWatch. Otherwise the input does not show new values.`,
  },
  {
    key: "validation-modes",
    title: "Validation modes: onBlur, onTouched, onChange and reValidateMode",
    content: `A schema always runs on submit. The mode option decides whether it also runs while the user edits.

- "onSubmit" (default): checks on submit only. Editing a field clears its error. The field is not checked again until the next submit.
- "onBlur": checks a field when the user leaves it.
- "onTouched": checks a field on its first blur, then on every change.
- "onChange": checks on every change.
- "all": checks on change and on blur.

reValidateMode applies after the first submit and takes over from mode for edits. To check on submit first and then on every change, keep the default mode and set reValidateMode: "onChange".

\`\`\`tsx
import { useForm } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.object({ email: z.string().email("Enter a valid email") });

export function SignupForm({ save }: { save: (data: z.output<typeof schema>) => void }) {
  const form = useForm({ schema, mode: "onTouched", defaultValues: { email: "" } });
  return (
    <form onSubmit={form.handleSubmit(save)} noValidate>
      <label>Email <input {...form.register("email")} /></label>
      {form.formState.errors.email && <p role="alert">{form.formState.errors.email}</p>}
      <button type="submit">Sign up</button>
    </form>
  );
}
\`\`\`

## Timing for a single event
validators: { onBlur: check } and fieldValidators run on the named event, whatever the mode is. validateOn: "manual" turns off checks while editing. Call form.trigger("email") to check a field, or form.trigger() to check the whole form. Both resolve to a boolean.

## Fields that depend on each other
An edit reports only the edited field's own error. If a new start date puts the end date out of range, the end date's error appears when that field is checked or on submit.`,
  },
  {
    key: "file-upload",
    title: "File upload inputs",
    content: `Use useForm for a file upload. The scaffold and the built-in AutoForm fields have no file type. Register the input and take name, ref, onChange and onBlur from the result. A file input cannot be controlled, so do not pass it a value. A single input stores a File or null. An input with the multiple attribute stores a File[].

## Check size, type and count
fileValidators accepts maxSize and minSize in bytes, maxFiles, minFiles, acceptedTypes (MIME types) and acceptedExtensions (lowercase, without a dot). These rules run when the user picks a file. They do not run on submit, so use the schema to make a file required. Check files again on the server.

\`\`\`tsx
import { useForm } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.object({
  title: z.string().min(1, "Enter a title"),
  attachment: z.custom<File | null>().refine((file) => file !== null, "Choose a file"),
});

export function UploadForm({ upload }: { upload: (body: FormData) => Promise<void> }) {
  const form = useForm({
    schema,
    defaultValues: { title: "", attachment: null },
    fileValidators: {
      attachment: { maxSize: 2 * 1024 * 1024, acceptedTypes: ["application/pdf"] },
    },
  });
  const { name, ref, onChange, onBlur } = form.register("attachment");
  const selected = form.watch("attachment");
  const { errors, isSubmitting } = form.formState;

  const submit = form.handleSubmit(async ({ title, attachment }) => {
    const body = new FormData();
    body.append("title", title);
    if (attachment) body.append("attachment", attachment);
    await upload(body);
  });

  return (
    <form onSubmit={submit} noValidate>
      <label>Title <input {...form.register("title")} /></label>
      <label>PDF <input type="file" accept="application/pdf" name={name} ref={ref} onChange={onChange} onBlur={onBlur} /></label>
      {selected && <p>Selected: {selected.name}</p>}
      {errors.attachment && <p role="alert">{errors.attachment}</p>}
      <button type="submit" disabled={isSubmitting}>Upload</button>
    </form>
  );
}
\`\`\`

## Rejected, removed and previewed files
A rejected file is not stored. The previous file stays in the form and is still submitted, so show the stored file's name. form.clearFiles("attachment") removes the stored file, and form.removeFile("photos", 0) removes one of several. Neither empties the browser input, so change the input's key to let the user pick the same file again. After an image is picked, form.filePreview.attachment holds a data URL. It is null for other types.`,
  },
  {
    key: "multi-step-forms",
    title: "Multi-step forms and wizards",
    content: `Keep one useForm call above all the steps. Values stay in the form when a step's inputs unmount. Before moving on, call form.trigger with the paths in the current step. It checks those fields against the full schema and resolves to a boolean.

List every leaf path, such as "address.city". A parent path such as "address" does not report the errors of the fields inside it.

\`\`\`tsx
import { useState } from "react";
import { useForm, type Path } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  address: z.object({ city: z.string().min(1, "Enter a city") }),
});
type Values = z.input<typeof schema>;
const steps: Path<Values>[][] = [["email"], ["address.city"]];

export function OnboardingWizard({ finish }: { finish: (data: z.output<typeof schema>) => void }) {
  const [step, setStep] = useState(0);
  const form = useForm({ schema, defaultValues: { email: "", address: { city: "" } } });
  const isLast = step === steps.length - 1;
  const cityError = form.getFieldState("address.city").error;

  const submit = form.handleSubmit(finish, (errors) => {
    const failed = steps.findIndex((paths) => paths.some((path) => path in errors));
    if (failed >= 0) setStep(failed);
  });

  return (
    <form
      noValidate
      onSubmit={async (event) => {
        if (isLast) return submit(event);
        event.preventDefault();
        if (await form.trigger(steps[step])) setStep(step + 1);
      }}
    >
      {step === 0 && (
        <label key="email">Email <input type="email" {...form.register("email")} />
          {form.formState.errors.email && <span role="alert">{form.formState.errors.email}</span>}
        </label>
      )}
      {step === 1 && (
        <label key="city">City <input {...form.register("address.city")} />
          {cityError && <span role="alert">{cityError}</span>}
        </label>
      )}
      {step > 0 && <button type="button" onClick={() => setStep(step - 1)}>Back</button>}
      <button type="submit">{isLast ? "Finish" : "Next"}</button>
    </form>
  );
}
\`\`\`

The Enter key submits the form, so the submit handler moves to the next step until the last one. The error callback returns the user to the first step with an error. To keep a draft across page loads, store form.watch() and pass it back as defaultValues.`,
  },
  {
    key: "migration",
    title: "Migrate from React Hook Form or Formik",
    content: `register, handleSubmit, formState, watch, setValue, reset, trigger and setFocus have the same names as in React Hook Form. These parts differ:

- resolver: zodResolver(schema) becomes schema. No resolver package is needed.
- errors.email.message becomes formState.errors.email, which is a string. A nested error uses a flat key: errors["address.city"].
- touchedFields becomes touched. dirtyFields uses flat path keys.
- register takes only a path. Move required, min and other rules into the schema. A number input returns a number without valueAsNumber.
- getValues() becomes form.watch().
- reset(values) becomes reset({ values }).
- setError("email", { message }) becomes setError("email", "message").
- setValue(path, value) does not validate or clear an error. Call clearErrors, or trigger after the update has rendered.
- There is no control object. useFieldArray({ name }) and useWatch(name) read the form from FormProvider. useFieldArray also accepts { name, form }.
- Controller has no equivalent. Pass form.watch(path) and form.setValue(path, value) to the controlled component.
- React Hook Form checks again on every change after a submit. El Form does not by default. Set reValidateMode: "onChange" to keep that behavior.

\`\`\`tsx
import { useForm } from "el-form-react-hooks";
import { z } from "zod";

const schema = z.object({ email: z.string().email("Enter a valid email") });

export function MigratedForm({ save }: { save: (data: z.output<typeof schema>) => void }) {
  const { register, handleSubmit, formState } = useForm({
    schema,
    reValidateMode: "onChange",
    defaultValues: { email: "" },
  });
  return (
    <form onSubmit={handleSubmit(save)} noValidate>
      <label>Email <input {...register("email")} /></label>
      {formState.errors.email && <p role="alert">{formState.errors.email}</p>}
      <button type="submit">Save</button>
    </form>
  );
}
\`\`\`

## From Formik
initialValues becomes defaultValues. validationSchema becomes schema, and Yup schemas work. getFieldProps or the value, onChange and onBlur props become {...register("email")}. enableReinitialize becomes the reactive values option, with keepDirtyValues: true to protect edits. Field and FieldArray components become register and useFieldArray, or AutoForm.
Full guide: https://elform.dev/docs/guides/migration`,
  },
  {
    key: "react-query",
    title: "Edit a TanStack Query record",
    content: `Install the adapter with TanStack Query v5.
  npm install el-form-react-query @tanstack/react-query
Import QueryForm from el-form-react-query and render it inside a TanStack Query v5 QueryClientProvider. Supply query options, schema, toValues and save. toValues maps the server record to schema input. The save callback receives parsed output and returns the complete saved record.
## Map a server record to editable values before saving
Render a native form with the provided handleSubmit and form.register. toValues maps a fetched server record, including server-only fields, into editable schema input before the user edits it. The save callback receives parsed output and returns the canonical saved record after the mutation. The query key identifies the record being edited. Refreshes preserve dirty fields by default. Display a save failure from mutation.error and allow the user to retry.
Test a failing parse, a successful parsed save, and a refetch during editing. See the runnable reservation example at https://elform.dev/docs/guides/react-query.`,
  },
  {
    key: "agent-workflow",
    title: "Using AI agents to generate and test forms",
    content: `1. Discover the installed server with tools/list. Read this workflow or request the prompt el_form_build_and_verify with a task.
2. Call el_form_scaffold_form with {fields, api, theme, includeTest: true}. Omit theme for useform. In an SDK client, read response.structuredContent. Its code, schema and verification properties hold the TSX, portable schema and optional test. The text content is a fenced source preview. Save code and verification.testSource using the returned filenames and pass a typed onSubmit callback.
3. Call el_form_validate_schema with {schema, sample}. Check valid, stage, and issues. Test a valid example and a failing example. Omit sample to check only the schema document.
4. Send {issues} or a flat {errors} map to el_form_explain_validation_error. Follow each path, fix the value or rule, and rerun the same example.
5. Run the generated submission test and the consumer's TypeScript checker. Render the component, submit the invalid case, then correct it and assert the callback receives the expected parsed data.

The portable schema describes the scaffold's data. Check custom transforms, business rules and application integration in the actual React form. See https://elform.dev/docs/guides/ai-agents.`,
  },
  {
    key: "faq",
    title: "FAQ",
    content: `Choose AutoForm when the schema describes the form. Use useForm for custom controls and layouts. Both use El Form's validation engine. useForm exposes register, handleSubmit and formState.
A required numeric control accepts zero unless its schema sets a higher minimum. An empty number input is missing. In a custom renderer use value ?? "" to keep zero visible and assert that the submit callback receives the number 0.
AutoForm can use the built-in styles, named themes and per-slot classes. For external user interfaces, supply a component or componentMap. The MCP only returns documentation, code text and in-memory check results. The host application chooses what to write, compile and run.`,
  },
];

export function listTopics(): { key: string; title: string }[] {
  return KNOWLEDGE.map((t) => ({ key: t.key, title: t.title }));
}

export function getTopic(key: string): Topic | undefined {
  return KNOWLEDGE.find((t) => t.key === key.trim().toLowerCase());
}

export interface SearchHit {
  key: string;
  title: string;
  snippet: string;
  score: number;
}

// Queries often contain punctuation from copied calls, such as useFormContext().
// Match full words and identifiers.
const ignoredWords = new Set(
  (
    "a an and are as at be by can do does for from how i in is it my of on or should that the their to what when where which with " +
    "also am any been being both but could did each had has have if into its just me more most must need no not only other our " +
    "same so some still such than them then there these they this those us use used using was we were while will would you your"
  ).split(" ")
);

function normalizeWord(word: string): string {
  // Continue after removing "ly", so asynchronously matches asynchronous.
  if (word.length > 5 && word.endsWith("ly")) word = word.slice(0, -2);
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9_]+/g) ?? [])
    .filter(word => word.length > 1 && !ignoredWords.has(word))
    .map(normalizeWord);
}

// BM25 with its usual constants. Title and heading words count as repeated
// body words, and long topics do not win by containing more words.
const SATURATION = 1.2;
const LENGTH_WEIGHT = 0.75;

const index = KNOWLEDGE.map(topic => {
  // Example components are full of generic words such as label, save and name.
  // The prose around them names the APIs they show.
  const prose = topic.content.replace(/```[\s\S]*?```/g, "");
  const title = words(topic.key + " " + topic.title);
  const headings = [...prose.matchAll(/^#{1,3}\s+(.+)$/gm)].flatMap(([, heading]) => words(heading));
  const body = words(prose);
  const counts = new Map<string, number>();
  for (const word of [...title, ...title, ...title, ...headings, ...body]) {
    counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const length = [...counts.values()].reduce((sum, count) => sum + count, 0);
  return { topic, counts, length, body: new Set(body) };
});
const averageLength = index.reduce((sum, { length }) => sum + length, 0) / index.length;
const documentCount = new Map<string, number>();
for (const { counts } of index) {
  for (const word of counts.keys()) documentCount.set(word, (documentCount.get(word) ?? 0) + 1);
}

export function searchKnowledge(query: string): SearchHit[] {
  const key = query.trim().toLowerCase();
  const terms = [...new Set(words(query))].filter(word => documentCount.has(word));

  const hits: SearchHit[] = [];
  for (const { topic, counts, length, body } of index) {
    let score = 0;
    let bestWord = "";
    let bestWeight = 0;
    for (const word of terms) {
      const count = counts.get(word);
      if (!count) continue;
      const matches = documentCount.get(word)!;
      const weight = Math.log(1 + (index.length - matches + 0.5) / (matches + 0.5));
      score += weight * count * (SATURATION + 1) /
        (count + SATURATION * (1 - LENGTH_WEIGHT + LENGTH_WEIGHT * length / averageLength));
      if (body.has(word) && weight > bestWeight) {
        bestWord = word;
        bestWeight = weight;
      }
    }
    if (score > 0) {
      if (topic.key === key || topic.title.toLowerCase() === key) score += 10;
      hits.push({ key: topic.key, title: topic.title, snippet: makeSnippet(topic.content, bestWord), score });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 4);
}

function makeSnippet(content: string, word: string): string {
  const first = word ? content.toLowerCase().indexOf(word) : -1;
  const start = Math.max(0, first - 80);
  const end = Math.min(content.length, start + 400);
  return (start > 0 ? "..." : "") + content.slice(start, end) + (end < content.length ? "..." : "");
}

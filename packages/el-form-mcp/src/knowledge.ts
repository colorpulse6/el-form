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
    content: `El Form exposes field errors as strings. A form-level schema issue appears at errors.form. Use a typed field key when assigning a server-side error. Call form.setFocus("email") to move focus to a registered input after a failed server request.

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
    content: `To add, remove, reorder or edit repeated rows, use a custom form and useFieldArray under a FormProvider. The scaffold accepts flat field descriptions. For nested line items define the object and array schema directly. Call useForm({ schema, defaultValues }) so input rows can hold strings while the submit callback receives parsed numbers.

Use fields.map((field, index) => ...) with key={field.id}. Register the current index as a dotted path, for example "lines.0.quantity". Use a text input with inputMode="numeric" to retain "003" in the editor. Place a useField subscription at the row input to read its value, touched state and error.

Acceptance example: add a line with quantity "00", move it before a line containing "003", and submit. Expect quantities [0, 3] in order and a total of 3. Reject "three" at the correct row, focus its input and verify the corrected submission. In MCP diagnostics an issue for the first quantity has path ["lines", 0, "quantity"].
Example: https://elform.dev/docs/guides/array-fields#submit-parsed-line-items`,
  },
  {
    key: "field-types",
    title: "Field types",
    content: `The scaffold tool supports text, email, password, number, textarea, checkbox, select, date, url and tel. Each field has a unique flat name. Supply select choices as an array of strings in the options property. Generated passwords require eight Unicode code points. A required checkbox accepts either boolean value. Add a consent rule in your application when it must be true.

  { "name": "role", "type": "select", "options": ["owner", "member"] }

AutoForm's React fields prop uses label/value option objects. The generator converts the tool input into React props.

  { name: "role", type: "select", label: "Role",
    options: [{ label: "Owner", value: "owner" }, { label: "Member", value: "member" }] }

Additional field config keys include label, placeholder, colSpan, required, className and component. Put numeric and length constraints in your schema.`,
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
5. Run the consumer's TypeScript checker. Render the component, submit the invalid case, then correct it and assert the callback receives the expected parsed data.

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
// Match full words and identifiers, then give rarer terms more weight.
const ignoredWords = new Set(
  "a an and are as at be by can do does for from how i in is it my of on or should that the their to what when where which with".split(" ")
);

function normalizeWord(word: string): string {
  if (word.length > 5 && word.endsWith("ly")) return word.slice(0, -2);
  if (word.length > 4 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

function words(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9_]+/g) ?? [])
    .filter(word => word.length > 1 && !ignoredWords.has(word))
    .map(normalizeWord);
}

const index = KNOWLEDGE.map(topic => ({
  topic,
  heading: new Set(words(topic.key + " " + topic.title)),
  conceptualHeading: new Set(
    [...topic.content.matchAll(/^#{1,3}\s+(.+)$/gm)].flatMap(([, heading]) => words(heading))
  ),
  body: new Set(words(topic.content)),
}));
const documentCount = new Map<string, number>();
for (const { heading, body } of index) {
  for (const word of new Set([...heading, ...body])) {
    documentCount.set(word, (documentCount.get(word) ?? 0) + 1);
  }
}

export function searchKnowledge(query: string): SearchHit[] {
  const key = query.trim().toLowerCase();
  const terms = [...new Set(words(query))].filter(word => documentCount.has(word));
  if (!terms.length) return [];

  const hits: SearchHit[] = [];
  for (const { topic, heading, conceptualHeading, body } of index) {
    let score = 0;
    let bestWord = "";
    let bestWeight = 0;
    for (const word of terms) {
      if (!heading.has(word) && !conceptualHeading.has(word) && !body.has(word)) continue;
      const weight = 1 + Math.log((index.length + 1) / (documentCount.get(word)! + 1));
      score += weight * (heading.has(word) ? 3 : conceptualHeading.has(word) ? 2 : 1);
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

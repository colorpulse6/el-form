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
Import "el-form-react-components/styles.css" when using built-in component styles. Use the zod version in your application. The generated examples target Zod 3.22+ or 4. El Form also accepts Yup, Valibot and custom validation rules. Install the adapter library you use.`,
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

AutoForm supports the default, minimal, dark, card, inline and dense presets. Pass a named theme when scaffolding AutoForm. For your own design, pass theme, classNames and componentMap together. Use a typed AutoFormDesign object to share the same styling across forms. AutoForm also accepts layout, columns, fieldValidators and customErrorComponent. Use the schema for constraints such as minimum length. See field-types and schema-transforms.`,
  },
  {
    key: "useform",
    title: "useForm",
    content: `Use useForm for a custom layout. Pass a primary schema to get separate input and output types.

  const schema = z.object({ email: z.string().email() });
  const form = useForm({ schema, defaultValues: { email: "" } });
  const onSubmit = form.handleSubmit(save);

Use <form onSubmit={onSubmit}> with an associated label, <input {...form.register("email")} />, and a submit button. Display form.formState.errors.email as a string. Use form.watch() to read current editable values, form.setValue() to change one and form.reset() to restore defaults. Await form.submit() for a programmatic submission. See schema-transforms for parsed output.

validators and fieldValidators configure additional checks on change, blur or submit.`,
  },
  {
    key: "validation",
    title: "Validation",
    content: `An explicit Zod schema validates and parses input at submit. Zod 3 and 4 are supported. For field or form checks, validators can also use Yup or Valibot schemas. Supply a fieldValidators entry for asynchronous validation of one field.

  const form = useForm({
    defaultValues: { email: "" },
    validators: {
      onSubmit: ({ value }: { value: { email: string } }) =>
        value.email.includes("@") ? undefined : { fields: { email: "Enter an email" } }
    }
  });

The form-level validator receives the whole form under value. For state management without rules, use useForm({ defaultValues: { email: "" } }). The el_form_validate_schema tool checks portable JSON Schema against examples. Run the actual application schema to test transforms or custom callbacks.`,
  },
  {
    key: "error-handling",
    title: "Error handling",
    content: `El Form exposes field errors as strings. A form-level schema issue appears at errors.form. Use a typed field key when assigning a server-side error.

  const form = useForm({ defaultValues: { email: "" } });
  form.setError("email", "This email is already taken");
  form.clearErrors("email");
  form.clearErrors();

In custom forms, associate the error element with its input using aria-describedby. AutoForm handles field errors and accepts a customErrorComponent with errors and touched. To inspect an error map over MCP, call el_form_explain_validation_error with {"errors":{"items.0.name":"Enter a name"}}. Its structured result includes the path ["items",0,"name"].`,
  },
  {
    key: "reusability",
    title: "Reusable field components",
    content: `FormProvider shares a form. useFormContext returns an object with a form property. Call the hook inside a component rendered under that provider.

  import { FormProvider, useFormContext } from "el-form-react-hooks";
  function EmailField() {
    const { form } = useFormContext<{ email: string }>();
    return <label>Email <input type="email" {...form.register("email")} /></label>;
  }

  <FormProvider form={form}><EmailField /></FormProvider>

For a reactive value, error and touched state, use useField inside the provider. For a component intended to work outside a provider, pass its form or field props explicitly.`,
  },
  {
    key: "field-types",
    title: "Field types",
    content: `The scaffold tool supports text, email, password, number, textarea, checkbox, select, date, url and tel. Each field has a unique flat name. Supply select options as an array of strings in the tool request.

  { "name": "role", "type": "select", "options": ["owner", "member"] }

AutoForm's React fields prop uses label/value option objects. The generator converts the tool input into React props.

  { name: "role", type: "select", label: "Role",
    options: [{ label: "Owner", value: "owner" }, { label: "Member", value: "member" }] }

Additional field config keys include label, placeholder, colSpan, required, className and component. Put numeric and length constraints in your schema.`,
  },
  {
    key: "schema-transforms",
    title: "Schema input and parsed output",
    content: `With P8, register, watch, setValue and defaultValues use the schema input type. handleSubmit, AutoForm onSubmit and the data in a successful submitAsync() result use the parsed output.

  const schema = z.object({ seats: z.string().regex(/^\\d+$/).transform(Number) });
  const form = useForm({ schema, defaultValues: { seats: "2" } });
  const input: z.input<typeof schema> = { seats: "3" };
  form.setValue("seats", input.seats);
  form.handleSubmit(({ seats }) => { seats.toFixed(0); });

A schema can add or remove keys, return a scalar, or transform asynchronously. The editable state keeps its original shape after submission. An invalid parse calls the error path. Use a real submit test to verify the parsed result.`,
  },
  {
    key: "react-query",
    title: "Edit a TanStack Query record",
    content: `In the local workspace, import QueryForm from el-form-react-query and render it inside a TanStack Query v5 QueryClientProvider. Supply query options, schema, toValues and save. toValues maps the server record to schema input. The save callback receives parsed output and returns the complete saved record.
Render a native form with the provided handleSubmit and form.register. The query key identifies the record being edited. Refreshes preserve dirty fields by default. Display a save failure from mutation.error and allow the user to retry.
Test a failing parse, a successful parsed save, and a refetch during editing. See the runnable reservation example in docs/docs/guides/react-query.md. This package is available on the local roadmap branch.`,
  },
  {
    key: "agent-workflow",
    title: "Using El Form with AI agents",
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

export function searchKnowledge(query: string): SearchHit[] {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const hits: SearchHit[] = [];
  for (const topic of KNOWLEDGE) {
    const haystack = (topic.title + "\n" + topic.content).toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      let idx = haystack.indexOf(tok);
      while (idx !== -1) {
        score += 1;
        idx = haystack.indexOf(tok, idx + tok.length);
      }
    }
    if (score > 0) {
      hits.push({
        key: topic.key,
        title: topic.title,
        score,
        snippet: makeSnippet(topic.content, tokens),
      });
    }
  }
  return hits.sort((a, b) => b.score - a.score).slice(0, 4);
}

function makeSnippet(content: string, tokens: string[]): string {
  const lower = content.toLowerCase();
  let first = -1;
  for (const tok of tokens) {
    const i = lower.indexOf(tok);
    if (i !== -1 && (first === -1 || i < first)) first = i;
  }
  if (first === -1) return content.slice(0, 320);
  const start = Math.max(0, first - 80);
  const end = Math.min(content.length, first + 320);
  return (start > 0 ? "..." : "") + content.slice(start, end) + (end < content.length ? "..." : "");
}

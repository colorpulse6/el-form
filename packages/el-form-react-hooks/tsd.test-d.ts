import { expectAssignable, expectNotAssignable, expectError, expectType } from "tsd";
import type { ComponentProps, FormEvent } from "react";
import { z } from "zod";
import * as v from "valibot";
import * as yup from "yup";
import {
  FormProvider,
  type FormErrors,
  useForm,
  useFieldArray,
  useWatch,
  type UseFormOptions,
  type UseFormReturn,
} from "./src";

// Compile-time assertions for Path and register typings
// Intentionally in module scope so tsd executes checks
{
  const form = useForm<{
    prefs: { notify: boolean };
    files: File[];
    user: { name: string; age?: number };
    skills: { name: string; projects?: { title: string }[] }[];
  }>({
    defaultValues: {
      prefs: { notify: false },
      files: [],
      user: { name: "" },
      skills: [],
    },
  });

  // boolean path ⇒ checked
  const chk = form.register("prefs.notify");
  expectType<boolean>(chk.checked);

  // files ⇒ files prop
  const f = form.register("files");
  expectType<FileList | File | File[] | null>(f.files);

  // string ⇒ value
  const name = form.register("user.name");
  expectType<string>(name.value);

  // dot-number array indexing supported
  const skillName = form.register("skills.0.name");
  expectType<string>(skillName.value);
  expectType<string>(form.register("skills.0.projects.0.title").value);
  expectError(form.setValue("skills.0.projects.0.title", 5));

  // bracket indexing is NO LONGER a typed path (perf trim — dropped from Path<T>
  // to halve array-path unions). It still works at runtime (getNestedValue
  // normalizes [0]->.0); use dot notation for type-checking.
  expectError(form.register("skills[0].name"));

  // invalid path should error (which it does)
  // form.register("user.nonexistent");
}

{
  const form = useForm<{ email: string; age: number; user: { name: string } }>({
    defaultValues: { email: "", age: 0, user: { name: "" } },
  });

  // valid paths typed correctly
  expectType<string>(form.register("email").value);
  expectType<string>(form.register("user.name").value);

  // trigger accepts top-level and nested dot paths, but not misspellings.
  expectType<Promise<boolean>>(form.trigger("user.name"));
  expectType<Promise<boolean>>(form.trigger(["email", "user.name"]));
  expectError(form.trigger("user.nonexistent"));

  type NumericKey = { 0: string; nested: { label: string } };
  const numericForm = useForm<NumericKey>({ defaultValues: { 0: "", nested: { label: "" } } });
  expectType<Promise<boolean>>(numericForm.trigger(0));
  const genericKey = <T extends Record<string, any>, K extends keyof T>(form: UseFormReturn<T>, key: K) =>
    form.trigger(key);
  expectType<Promise<boolean>>(genericKey(numericForm, 0));

  // setValue rejects unknown path
  expectError(form.setValue("nope", "x"));

  // setValue rejects wrong value type for a known path
  expectError(form.setValue("age", "not-a-number"));

  // watch rejects unknown path
  expectError(form.watch("nope"));

  // handleSubmit data is exactly T
  form.handleSubmit((data) => {
    expectType<{ email: string; age: number; user: { name: string } }>(data);
  });
}

{
  // object-item array: fields rows are TItem & { id: string }
  const fa = useFieldArray<{ skills: { name: string }[]; tags: string[] }, "skills">({ name: "skills" });
  expectType<string>(fa.fields[0].id);
  expectType<string>(fa.fields[0].name);
  fa.append({ name: "x" });
  expectError(fa.append({ wrong: 1 }));

  // primitive-item array ⇒ { id, value }
  const tagFa = useFieldArray<{ skills: { name: string }[]; tags: string[] }, "tags">({ name: "tags" });
  expectType<string>(tagFa.fields[0].id);
  expectType<string>(tagFa.fields[0].value);

  // name restricted to array-valued paths: a non-array path must be a type error
  expectError(
    useFieldArray<{ a: string; list: number[] }, "a">({ name: "a" })
  );
}

{
  // useWatch overload return types
  type W = { email: string; age: number; user: { name: string }; skills: { name: string }[] };

  // single path ⇒ value (both type args, like useField<T, Name>)
  expectType<string>(useWatch<W, "email">("email"));
  expectType<string>(useWatch<W, "user.name">("user.name"));

  // array-index path (a distinct PathValue branch)
  expectType<string>(useWatch<W, "skills.0.name">("skills.0.name"));

  // multiple paths ⇒ keyed object
  expectType<{ email: string; age: number }>(
    useWatch<W, "email" | "age">(["email", "age"])
  );

  // no args ⇒ all values
  expectType<Partial<W>>(useWatch<W>());

  // invalid path is a type error
  expectError(useWatch<W, "nope">("nope"));

  // mirror: the existing imperative form.watch(names[]) keyed-object overload
  // (previously untested at the type level — locks the shared inference)
  const wf = useForm<W>({ defaultValues: { email: "", age: 0, user: { name: "" }, skills: [] } });
  expectType<{ email: string; age: number }>(wf.watch(["email", "age"]));
}

{
  // A schema transform has two public shapes: fields and defaults use the raw
  // input, while submit callbacks receive the parsed output.
  const schema = z.object({
    quantity: z.string().transform((value) => Number(value)),
    tags: z.array(z.string().transform((value) => value.trim())),
  });

  const form = useForm({
    schema,
    defaultValues: { quantity: "2", tags: [" first "] },
    onSubmit: (data) => {
      expectType<{ quantity: number; tags: string[] }>(data);
    },
  });

  // All state and field operations remain on the schema input side.
  expectType<string>(form.register("quantity").value);
  expectType<string>(form.watch("quantity"));
  expectType<Partial<{ quantity: string; tags: string[] }>>(form.formState.values);
  form.setValue("quantity", "3");
  expectError(form.setValue("quantity", 3));

  form.handleSubmit((data) => {
    expectType<{ quantity: number; tags: string[] }>(data);
  });
  form.submitAsync().then((result) => {
    if (result.success) {
      expectType<{ quantity: number; tags: string[] }>(result.data);
    }
  });

  // The input side is not widened by the parsed output.
  expectError(
    useForm({
      schema,
      defaultValues: { quantity: 2, tags: [" first "] },
    })
  );
  expectError(
    useForm({
      schema,
      defaultValues: { quantity: "2", tags: [" first "] },
      onSubmit: (data: { quantity: string; tags: string[] }) => data,
    })
  );

  // FormProvider must accept the input/output form without collapsing it to
  // one value type. This is the same prop shape used by server-rendered trees.
  type ProviderProps = ComponentProps<
    typeof FormProvider<{ quantity: string; tags: string[] }, { quantity: number; tags: string[] }>
  >;
  expectAssignable<ProviderProps>({ children: null, form });

  // Field arrays bind to the input array and retain the input item type.
  const tags = useFieldArray({ form, name: "tags" });
  expectType<string>(tags.fields[0].value);
  tags.append(" second ");
  expectError(tags.append(2));
}

{
  type Input = { payment: { amount: string } };
  const errors: FormErrors<Input> = {
    form: "Conversion unavailable",
    "payment.amount": "Amount required",
  };
  expectType<string | undefined>(errors.form);
  expectType<string | undefined>(errors["payment.amount"]);

  const form = useForm<Input>({ defaultValues: { payment: { amount: "" } } });
  form.handleSubmit(
    () => {},
    (submitErrors) => {
      expectType<string | undefined>(submitErrors.form);
      expectType<string | undefined>(submitErrors["payment.amount"]);
    }
  );
  form.submitAsync().then((result) => {
    if (!result.success) {
      expectType<string | undefined>(result.errors.form);
      expectType<string | undefined>(result.errors["payment.amount"]);
    }
  });
}

{
  // Validators-only Zod configuration must infer the same input/output split.
  const schema = z.object({
    quantity: z.string().transform((value) => Number(value)),
  });
  const form = useForm({
    validators: { onChange: schema, onSubmit: schema },
    defaultValues: { quantity: "2" },
  });

  expectType<string>(form.register("quantity").value);
  form.handleSubmit((data) => {
    expectType<{ quantity: number }>(data);
  });
}

{
  // Inference must retain output-only properties, even when the output is
  // structurally assignable to the raw input.
  const schema = z
    .object({ x: z.string() })
    .transform(({ x }) => ({ x, normalized: true as const }));
  const form = useForm({
    validators: { onSubmit: schema },
    defaultValues: { x: " Ada " },
  });

  expectType<string>(form.register("x").value);
  form.handleSubmit((data) => {
    expectType<{ x: string; normalized: true }>(data);
  });
  expectError(
    useForm({
      validators: { onSubmit: schema },
      defaultValues: { x: 1 },
    })
  );
}

{
  // Schema-agnostic legacy validators remain supported when no output parser
  // is selected. These match common Yup and Standard Schema adapter shapes.
  type Raw = { email: string };
  interface YupAdapter {
    __isYupSchema__: true;
    validate(value: unknown): Promise<Raw>;
  }
  const yupLike: YupAdapter = {} as YupAdapter;
  const standardSchema: {
    "~standard": {
      validate(value: unknown): { value?: Raw; issues?: readonly unknown[] };
    };
  } = {} as any;
  const safeParseAdapter: {
    safeParse(value: unknown): { success: boolean; data?: Raw };
  } = {} as any;

  for (const validator of [yupLike, standardSchema, safeParseAdapter]) {
    const form = useForm<Raw>({
      validators: { onSubmit: validator },
      defaultValues: { email: "ada@example.com" },
    });
    form.handleSubmit((data) => expectType<Raw>(data));
  }
}

{
  // An explicitly selected Standard Schema can expose a separate editable
  // input and parsed output. Valibot publishes both through ~standard.types.
  const schema = v.object({
    quantity: v.pipe(v.string(), v.transform(Number)),
  });
  const form = useForm({
    schema,
    defaultValues: { quantity: "2" },
  });

  expectType<string>(form.register("quantity").value);
  form.handleSubmit((data) => {
    expectType<{ quantity: number }>(data);
  });
  expectError(form.setValue("quantity", 2));
}

{
  // Yup publishes its own actual Standard Schema input/output declarations.
  // Its object shape here has the same input and output type.
  const schema = yup.object({ quantity: yup.number().required() });
  const form = useForm({ schema, defaultValues: { quantity: 2 } });
  expectType<number>(form.register("quantity").value);
  form.handleSubmit((data) => expectType<{ quantity: number }>(data));
}

{
  // Output need not be a record: form state is still the object input, while
  // an object-level transform may submit a scalar.
  const scalarSchema = z
    .object({ quantity: z.string() })
    .transform(({ quantity }) => Number(quantity));
  const form = useForm({
    schema: scalarSchema,
    defaultValues: { quantity: "4" },
  });

  expectType<string>(form.register("quantity").value);
  form.handleSubmit((data) => {
    expectType<number>(data);
  });
  form.submitAsync().then((result) => {
    if (result.success) expectType<number>(result.data);
  });
}

{
  // Two explicit type parameters remain available for callers that choose to
  // declare both sides instead of relying on schema inference.
  type Input = { quantity: string };
  type Output = { quantity: number };
  const schema = z.object({
    quantity: z.string().transform((value) => Number(value)),
  });
  const form = useForm<Input, Output>({
    schema,
    defaultValues: { quantity: "5" },
  });

  expectType<string>(form.register("quantity").value);
  form.handleSubmit((data) => {
    expectType<Output>(data);
  });

  // Public options annotations retain the input/output schema relationship.
  const options: UseFormOptions<Input, Output> = {
    schema,
    defaultValues: { quantity: "5" },
  };
  expectType<UseFormReturn<Input, Output>>(useForm<Input, Output>(options));
}

{
  // Existing one-generic call sites continue to use that type on both sides.
  type LegacyValues = { email: string; count: number };
  const form = useForm<LegacyValues>({
    defaultValues: { email: "", count: 0 },
    onSubmit: (data) => {
      expectType<LegacyValues>(data);
    },
  });

  const handleSubmit = form.handleSubmit((data) => {
    expectType<LegacyValues>(data);
  });
  expectType<(event: FormEvent) => Promise<void>>(handleSubmit);
  form.submitAsync().then((result) => {
    if (result.success) expectType<LegacyValues>(result.data);
  });
}

{
  // A one-generic call cannot pair a declared raw input with a transforming
  // validator schema. It would otherwise expose the parsed payload as raw.
  const schema = z.object({
    quantity: z.string().transform((value) => Number(value)),
  });
  expectError(
    useForm<{ quantity: string }>({
      validators: { onSubmit: schema },
      defaultValues: { quantity: "6" },
    })
  );
  expectNotAssignable<UseFormOptions<{ quantity: string }>>({
    validators: { onSubmit: schema },
    defaultValues: { quantity: "6" },
  });

  // Two types require a parser that establishes their relationship.
  expectError(
    useForm<{ raw: string }, { parsed: number }>({
      defaultValues: { raw: "7" },
    })
  );
}

{
  const form = useForm({ defaultValues: { profile: { name: "Ada" } } });
  form.acceptValues({ profile: { name: "Ada" } }, ["profile.name"]);
  expectError(form.acceptValues({}, ["profile.surname"]));
  expectError(form.acceptValues({ profile: { name: 3 } }));
}

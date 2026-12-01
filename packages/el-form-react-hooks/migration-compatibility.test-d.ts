import { expectError, expectNotAssignable, expectType } from "tsd";
import { z } from "zod";
import { createValidatorFromSchema } from "el-form-core";
import { useForm } from "./src";

const schema = z.object({
  quantity: z.string().transform(Number),
});

{
  const validators = createValidatorFromSchema(schema);
  expectType<{ onSubmit: typeof schema }>(validators);
  const form = useForm({
    validators,
    defaultValues: { quantity: "03" },
  });

  expectType<string>(form.register("quantity").value);
  form.handleSubmit(value => expectType<{ quantity: number }>(value));
  expectError(form.setValue("quantity", 3));
}

{
  // An explicit undefined keeps the runtime default event and its parsed
  // output. This matters to migration wrappers that forward an optional prop.
  const validators = createValidatorFromSchema(schema, undefined);
  expectType<{ onSubmit: typeof schema }>(validators);
  const form = useForm({ validators, defaultValues: { quantity: "03" } });
  form.handleSubmit(value => expectType<{ quantity: number }>(value));
}

{
  // `const` type parameters retain the one-element tuple without requiring
  // consumers to write `as const`.
  const validators = createValidatorFromSchema(schema, ["onSubmit"]);
  expectType<{ onSubmit: typeof schema }>(validators);
  const form = useForm({ validators, defaultValues: { quantity: "03" } });
  form.handleSubmit(value => expectType<{ quantity: number }>(value));
}

{
  const editingEvent = undefined as unknown as "onBlur" | "onChange";
  const validators = createValidatorFromSchema(schema, [editingEvent] as const);
  // A one-element tuple with a runtime-selected member might be either event.
  // Neither property may be guaranteed and it cannot claim a submit parser.
  expectType<Partial<{ onBlur: typeof schema; onChange: typeof schema }>>(validators);
  expectNotAssignable<{ onBlur: typeof schema; onChange: typeof schema }>(validators);
  expectError(useForm({ validators, defaultValues: { quantity: "03" } }));
}

{
  const editingEvent = undefined as unknown as "onBlur" | "onChange";
  const validators = createValidatorFromSchema(schema, [editingEvent, "onSubmit"] as const);
  // The fixed submit entry is guaranteed, while the selected editing entry is
  // still optional. The guaranteed submit parser retains callback output.
  expectNotAssignable<{
    onBlur: typeof schema;
    onChange: typeof schema;
    onSubmit: typeof schema;
  }>(validators);
  const form = useForm({ validators, defaultValues: { quantity: "03" } });
  form.handleSubmit(value => expectType<{ quantity: number }>(value));
}

{
  const validators = createValidatorFromSchema(schema, ["onChange", "onSubmit"] as const);
  expectType<{ onChange: typeof schema; onSubmit: typeof schema }>(validators);
  const form = useForm({
    validators,
    defaultValues: { quantity: "03" },
  });

  expectType<string>(form.watch("quantity"));
  form.handleSubmit(value => expectType<{ quantity: number }>(value));
}

{
  const events: Array<"onChange" | "onSubmit"> = [];
  const validators = createValidatorFromSchema(schema, events);
  expectType<Partial<{ onChange: typeof schema; onSubmit: typeof schema }>>(validators);
  // A runtime-selected list can be empty. Do not infer a parsed output from a
  // schema that might never run. The caller can still use a non-transforming
  // validator or choose an explicit `schema` parser.
  expectError(useForm({ validators, defaultValues: { quantity: "03" } }));
}

{
  const validators = createValidatorFromSchema(schema, [] as const);
  // An intentionally empty literal list contains no parsing schema. The
  // generic fallback retains the editable input rather than claiming output.
  const form = useForm({ validators, defaultValues: { quantity: "03" } });
  form.handleSubmit(value => expectType<{ quantity: string }>(value));
}

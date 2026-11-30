import type {
  AsyncValidatorFunction,
  FormLevelValidator,
  ValidatorConfig,
  ValidatorFunction,
} from "el-form-core";
import type { FormErrors } from "../types/errors";

/** The common Zod 3/4 contract. Only the editable input must be an object. */
export interface FormSchema<Input extends Record<string, any>, Output> {
  readonly _input: Input;
  readonly _output: Output;
  safeParseAsync(value: unknown): PromiseLike<
    | { success: true; data: Output }
    | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } }
  >;
}

type AnyFormSchema = FormSchema<Record<string, any>, unknown>;

// The explicit schema wins. Otherwise prefer a submit rule to an editing rule.
// Both the runtime selection and the inference overload use this order.
const ruleOrder = ["onSubmit", "onSubmitAsync", "onChange", "onBlur", "onChangeAsync", "onBlurAsync"] as const;
type FirstSchema<Config, Keys extends readonly PropertyKey[]> =
  Keys extends readonly [infer Key extends PropertyKey, ...infer Rest extends PropertyKey[]]
    ? Config extends Record<Key, infer S extends AnyFormSchema> ? S : FirstSchema<Config, Rest>
    : never;
export type ValidatorSchema<Config> = FirstSchema<Config, typeof ruleOrder>;

/**
 * Legacy one-generic forms have one value type on both sides of submission.
 * Keep non-Zod validators schema-agnostic, but only admit a Zod-like schema
 * when its input and output are both that legacy value type. A Zod transform
 * therefore cannot silently expose parsed values as raw values.
 */
// Interfaces and class instances from adapter packages need not declare a
// string index signature. Accept their runtime interfaces as well as literals.
type NonZodSchemaRule = { safeParseAsync?: never } & (
  | { readonly "~standard": unknown }
  | { validate: unknown }
  | { safeParse: unknown }
  | { kind: unknown }
  | Record<string, unknown>
);
type LegacySchema<Input extends Record<string, any>> = FormSchema<Input, Input>;
type LegacySyncRule<Input extends Record<string, any>> =
  | ValidatorFunction
  | LegacySchema<Input>
  | NonZodSchemaRule;
type LegacyAsyncRule<Input extends Record<string, any>> =
  | AsyncValidatorFunction
  | LegacySchema<Input>
  | NonZodSchemaRule;
type LegacySubmitRule<Input extends Record<string, any>> =
  | ValidatorFunction
  | FormLevelValidator
  | LegacySchema<Input>
  | NonZodSchemaRule;

export type LegacyValidatorConfig<Input extends Record<string, any>> = Omit<
  ValidatorConfig,
  | "onChange"
  | "onBlur"
  | "onSubmit"
  | "onChangeAsync"
  | "onBlurAsync"
  | "onSubmitAsync"
> & {
  onChange?: LegacySyncRule<Input>;
  onBlur?: LegacySyncRule<Input>;
  onSubmit?: LegacySubmitRule<Input>;
  onChangeAsync?: LegacyAsyncRule<Input>;
  onBlurAsync?: LegacyAsyncRule<Input>;
  onSubmitAsync?: LegacyAsyncRule<Input>;
};

export function submissionSchema<Input extends Record<string, any>, Output>(
  explicit: FormSchema<Input, Output> | undefined,
  validators: ValidatorConfig
): FormSchema<Input, Output> | undefined {
  if (explicit) return explicit;
  for (const key of ruleOrder) {
    const rule = validators[key];
    if (rule && typeof rule.safeParseAsync === "function") return rule;
  }
}

export type SubmissionResult<Input extends Record<string, any>, Output> =
  | { success: true; data: Output }
  | { success: false; errors: FormErrors<Input> };

export async function parseSubmission<Input extends Record<string, any>, Output>(
  schema: FormSchema<Input, Output>, values: Partial<Input>
): Promise<SubmissionResult<Input, Output>> {
  try {
    const result = await schema.safeParseAsync(values);
    if (result.success) return { success: true, data: result.data };
    const errors: Record<string, string> = Object.create(null);
    for (const issue of result.error.issues) {
      const key = issue.path.map(String).join(".") || "form";
      errors[key] ??= issue.message;
    }
    return { success: false, errors: errors as FormErrors<Input> };
  } catch (error) {
    // A rejected async transform still belongs to the failed validation path.
    const errors: FormErrors<Input> = {};
    errors.form = error instanceof Error ? error.message : "Validation failed";
    return { success: false, errors };
  }
}

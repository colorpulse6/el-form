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

/**
 * The Standard Schema v1 contract used for an explicitly selected submission
 * parser. Unlike a validator rule, this contract can carry a distinct output.
 */
export interface StandardFormSchema<Input extends Record<string, any>, Output> {
  readonly "~standard": {
    readonly validate: (value: unknown) =>
      | StandardSchemaResult<Output>
      | PromiseLike<StandardSchemaResult<Output>>;
    readonly types?: {
      readonly input: Input;
      readonly output: Output;
    };
  };
}

interface StandardSchemaIssue {
  readonly message: string;
  readonly path?: readonly (PropertyKey | { readonly key: PropertyKey })[];
}

type StandardSchemaResult<Output> =
  | { readonly value: Output; readonly issues?: undefined }
  | { readonly issues: readonly StandardSchemaIssue[]; readonly value?: unknown };

function isPropertyKey(value: unknown): value is PropertyKey {
  return typeof value === "string" || typeof value === "number" || typeof value === "symbol";
}

function standardIssueErrors<Input extends Record<string, any>>(
  issues: unknown
): FormErrors<Input> {
  if (!Array.isArray(issues) || issues.length === 0) {
    return { form: "Standard Schema returned malformed issues" } as FormErrors<Input>;
  }

  const errors: Record<string, string> = Object.create(null);
  for (const issue of issues) {
    if (!issue || typeof issue !== "object" || typeof (issue as StandardSchemaIssue).message !== "string") {
      return { form: "Standard Schema returned malformed issues" } as FormErrors<Input>;
    }
    const path = (issue as StandardSchemaIssue).path;
    if (path !== undefined && !Array.isArray(path)) {
      return { form: "Standard Schema returned malformed issues" } as FormErrors<Input>;
    }
    const key = path?.map(part => {
      if (isPropertyKey(part)) return String(part);
      if (!part || typeof part !== "object" || !isPropertyKey(part.key)) return undefined;
      return String(part.key);
    });
    if (key?.some(part => part === undefined)) {
      return { form: "Standard Schema returned malformed issues" } as FormErrors<Input>;
    }
    errors[key?.join(".") || "form"] ??= (issue as StandardSchemaIssue).message;
  }
  return errors as FormErrors<Input>;
}

/** A schema that parses the editable input into the value supplied on submit. */
export type SubmissionSchema<Input extends Record<string, any>, Output> =
  | FormSchema<Input, Output>
  | StandardFormSchema<Input, Output>;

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
  explicit: SubmissionSchema<Input, Output> | undefined,
  validators: ValidatorConfig
): SubmissionSchema<Input, Output> | undefined {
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
  schema: SubmissionSchema<Input, Output>, values: Partial<Input>
): Promise<SubmissionResult<Input, Output>> {
  try {
    if ("safeParseAsync" in schema) {
      const result = await schema.safeParseAsync(values);
      if (result.success) return { success: true, data: result.data };
      const errors: Record<string, string> = Object.create(null);
      for (const issue of result.error.issues) {
        const key = issue.path.map(String).join(".") || "form";
        errors[key] ??= issue.message;
      }
      return { success: false, errors: errors as FormErrors<Input> };
    }

    const result = await schema["~standard"].validate(values);
    // Valibot may retain a partial value alongside issues. Any defined issues
    // property is a failure; malformed issue data must not become a callback.
    if (result.issues !== undefined) {
      return { success: false, errors: standardIssueErrors<Input>(result.issues) };
    }
    // Do not truth-test the output: false, null, zero and undefined are all
    // valid parsed values when the result owns the Standard Schema value key.
    if (Object.prototype.hasOwnProperty.call(result, "value")) {
      return { success: true, data: result.value as Output };
    }
    return { success: false, errors: { form: "Standard Schema returned neither value nor issues" } as FormErrors<Input> };
  } catch (error) {
    // A rejected async transform still belongs to the failed validation path.
    const errors: FormErrors<Input> = {};
    errors.form = error instanceof Error ? error.message : "Validation failed";
    return { success: false, errors };
  }
}

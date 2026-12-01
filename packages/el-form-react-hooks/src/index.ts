// Re-export everything from core for convenience
export * from "el-form-core";

// Export React-specific hooks
export { useForm } from "./useForm";
export {
  FormProvider,
  useFormContext,
  useFormState,
  useDiscriminatedUnionContext,
} from "./FormContext";
export { useFormSelector } from "./useFormSelector";
export { useField } from "./useField";
export { useWatch } from "./useWatch";
export { useFieldArray } from "./useFieldArray";
export { shallowEqual, deepEqual } from "./utils/equality";
export type {
  UseFormOptions,
  UseFormReturn,
  FormState,
  FormErrors,
  FieldState,
  ResetOptions,
  SetFocusOptions,
  FormContextValue,
} from "./types";
export type {
  UseFieldArrayProps,
  UseFieldArrayReturn,
  FieldArrayPath,
  FieldArrayRow,
  ArrayElement,
} from "./types";
export type { Path, PathValue, RegisterReturn } from "./types/path";

export type { FormSchema, StandardFormSchema } from "./utils/submissionSchema";

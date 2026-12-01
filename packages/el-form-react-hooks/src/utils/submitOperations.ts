import type { FormErrors, FormState, UseFormReturn } from "../types";
import type { ValidationManager } from "./validation";
import { findFirstErrorElement } from "./focusError";
import type { SubmissionResult } from "./submissionSchema";

export type SubmitOperationsManager<T extends Record<string, any>, Output = T> =
  Pick<UseFormReturn<T, Output>, "handleSubmit" | "submit" | "submitAsync">;

// Reset starts a fresh group. Work from the previous group can settle its
// caller's promise without writing into the newly reset form.
export function createFormActivity() {
  return { pendingValidations: 0, pendingSubmissions: 0, latestSubmission: 0 };
}

export interface SubmitOperationsOptions<T extends Record<string, any>, Output = T> {
  formState: FormState<T>;
  activityRef: React.MutableRefObject<ReturnType<typeof createFormActivity>>;
  setFormState: React.Dispatch<React.SetStateAction<FormState<T>>>;
  validationManager: ValidationManager<T, Output>;
  onSubmit?: (data: Output) => void | Promise<void>;
  fieldRefs: React.MutableRefObject<
    Map<keyof T, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  >;
  shouldFocusError?: boolean;
  runValidating?: <R>(fn: () => Promise<R>) => Promise<R>;
}

export function createSubmitOperationsManager<T extends Record<string, any>, Output = T>(
  options: SubmitOperationsOptions<T, Output>
): SubmitOperationsManager<T, Output> {
  const { formState, setFormState, validationManager, onSubmit, fieldRefs } = options;
  const run = options.runValidating ?? (<R,>(fn: () => Promise<R>) => fn());

  async function validate(values: Partial<T>): Promise<SubmissionResult<T, Output>> {
    const checked = await validationManager.validateForm(values);
    if (!checked.isValid) return { success: false, errors: checked.errors };

    const asyncRules = await validationManager.validateFormAsync(values, "onSubmit");
    if (!asyncRules.isValid) return { success: false, errors: asyncRules.errors };

    // The parser retains a success wrapper even for an undefined output.
    // Schema-free callers use the same type for input and output.
    return { success: true, data: checked.parsed ? checked.parsed.data : values as Output };
  }

  async function execute(
    save: SubmitOperationsOptions<T, Output>["onSubmit"],
    touchErrors = false,
    onError?: (errors: FormErrors<T>) => void
  ): Promise<SubmissionResult<T, Output>> {
    const values = formState.values;
    const activity = options.activityRef.current;
    const attempt = ++activity.latestSubmission;
    activity.pendingSubmissions++;
    const isLatest = () => options.activityRef.current === activity && attempt === activity.latestSubmission;
    setFormState(prev => ({
      ...prev, isSubmitting: true, isSubmitted: true,
      submitCount: prev.submitCount + 1, isSubmitSuccessful: false,
    }));
    try {
      const result = await run(() => validate(values));
      const errors = result.success ? {} : result.errors;
      if (isLatest()) {
        setFormState(prev => ({
          ...prev, errors, isValid: result.success,
          touched: touchErrors && !result.success
            ? { ...prev.touched, ...Object.fromEntries(Object.keys(errors).map(name => [name, true])) }
            : prev.touched,
        }));
      }
      if (result.success) {
        await save?.(result.data);
        if (isLatest()) setFormState(prev => ({ ...prev, isSubmitSuccessful: true }));
      } else if (touchErrors) {
        if (isLatest() && options.shouldFocusError !== false) {
          findFirstErrorElement(errors, name => fieldRefs.current.get(name as keyof T))?.focus();
        }
        onError?.(errors);
      }
      return result;
    } finally {
      activity.pendingSubmissions--;
      if (options.activityRef.current === activity && activity.pendingSubmissions === 0) {
        setFormState(prev => ({ ...prev, isSubmitting: false }));
      }
    }
  }

  return {
    handleSubmit: (onValid, onError) => async event => {
      event.preventDefault();
      await execute(onValid, true, onError);
    },
    submit: async () => {
      if (!onSubmit) {
        console.warn("useForm: No onSubmit handler provided for submit()");
        return;
      }
      await execute(onSubmit);
    },
    submitAsync: () => execute(onSubmit),
  };
}

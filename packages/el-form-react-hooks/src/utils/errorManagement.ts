import { FormState, UseFormReturn } from "../types";
import { ValidationManager } from "./validation";
import { clearFieldError, deleteFlatFieldError, setFieldMetadata } from "./fieldMetadata";
import { getNestedValue } from "el-form-core";
import type { Path } from "../types/path";

type TriggerName<T extends Record<string, any>> = keyof T | Path<T>;

/**
 * Error management utilities
 * Handles error operations and manual validation triggering
 */

export interface ErrorManagementManager<T extends Record<string, any>> {
  clearErrors: (name?: TriggerName<T>) => void;
  setError: <Name extends TriggerName<T>>(name: Name, error: string) => void;
  trigger: UseFormReturn<T>["trigger"];
}

export interface ErrorManagementOptions<T extends Record<string, any>> {
  formState: FormState<T>;
  setFormState: React.Dispatch<React.SetStateAction<FormState<T>>>;
  validationManager: ValidationManager<T>;
  runValidating?: <R>(fn: () => Promise<R>) => Promise<R>;
}

/**
 * Create error management manager for handling errors and validation
 */
export function createErrorManagementManager<T extends Record<string, any>>(
  options: ErrorManagementOptions<T>
): ErrorManagementManager<T> {
  const { formState, setFormState, validationManager } = options;
  // Default to pass-through so directly-constructed test managers are unaffected.
  const run =
    options.runValidating ?? (<R,>(fn: () => Promise<R>) => fn());
  const triggerValue = (name: TriggerName<T>) => {
    if (Object.prototype.hasOwnProperty.call(formState.values, name)) {
      return formState.values[name as keyof T];
    }
    return typeof name === "string" ? getNestedValue(formState.values, name) : undefined;
  };

  return {
    // Clear errors
    clearErrors: (name?: TriggerName<T>) => {
      setFormState((prev) => {
        if (name !== undefined) {
          return { ...prev, errors: clearFieldError(prev.errors, name) };
        }
        return { ...prev, errors: {} };
      });
    },

    // Set error
    setError: <Name extends TriggerName<T>>(name: Name, error: string) => {
      setFormState((prev) => ({
        ...prev,
        errors: setFieldMetadata(prev.errors, name, error),
        isValid: false,
      }));
    },

    // Manual validation trigger
    trigger: ((nameOrNames?: TriggerName<T> | TriggerName<T>[]) =>
      run(async () => {
      // Validate all fields
      if (nameOrNames === undefined) {
        const { isValid, errors } = await validationManager.validateForm(
          formState.values
        );

        // Blocking async pass: only runs when sync validation passed.
        let finalValid = isValid;
        let finalErrors = errors;
        if (finalValid) {
          const asyncResult = await validationManager.validateFormAsync(
            formState.values,
            "onSubmit"
          );
          if (!asyncResult.isValid) {
            finalValid = false;
            finalErrors = { ...finalErrors, ...asyncResult.errors };
          }
        }

        setFormState((prev) => ({
          ...prev,
          errors: finalErrors,
          isValid: finalValid,
        }));
        return finalValid;
      }

      // Validate multiple fields: merge each field's errors, clearing ones now valid
      if (Array.isArray(nameOrNames)) {
        const results = await Promise.all(
          nameOrNames.map(async (name) => {
            const fieldName = name as keyof T;
            const fieldValue = triggerValue(name);
            const r = await validationManager.validateField(
              fieldName,
              fieldValue,
              formState.values,
              "onSubmit"
            );
            // Blocking async pass per field: run all three async event keys.
            if (r.isValid) {
              let asyncValid = true;
              const asyncErrors = { ...r.errors };
              for (const ev of ["onChange", "onBlur", "onSubmit"] as const) {
                const asyncR = await validationManager.validateFieldAsync(
                  fieldName,
                  fieldValue,
                  formState.values,
                  ev
                );
                if (!asyncR.isValid) {
                  asyncValid = false;
                  Object.assign(asyncErrors, asyncR.errors);
                }
              }
              if (!asyncValid) {
                return {
                  name,
                  r: {
                    isValid: false,
                    errors: asyncErrors,
                  },
                };
              }
            }
            return { name, r };
          })
        );
        setFormState((prev) => {
          const errors: Record<string, string | undefined> = { ...prev.errors };
          for (const { name, r } of results) {
            if (!r.isValid) Object.assign(errors, r.errors);
            else deleteFlatFieldError(errors, name);
          }
          return {
            ...prev,
            errors: errors as FormState<T>["errors"],
            isValid: Object.keys(errors).length === 0,
          };
        });
        return results.every(({ r }) => r.isValid);
      }

      // Validate single field
      const fieldName = nameOrNames as keyof T;
      const fieldValue = triggerValue(nameOrNames);
      const result = await validationManager.validateField(
        fieldName,
        fieldValue,
        formState.values,
        "onSubmit"
      );

      // Blocking async pass: run all three async event keys.
      let finalValid = result.isValid;
      let finalErrors = result.errors;
      if (finalValid) {
        for (const ev of ["onChange", "onBlur", "onSubmit"] as const) {
          const asyncResult = await validationManager.validateFieldAsync(
            fieldName,
            fieldValue,
            formState.values,
            ev
          );
          if (!asyncResult.isValid) {
            finalValid = false;
            finalErrors = { ...finalErrors, ...asyncResult.errors };
          }
        }
      }

      setFormState((prev) => {
        const errors: Record<string, string | undefined> = { ...prev.errors };
        if (!finalValid) Object.assign(errors, finalErrors);
        else deleteFlatFieldError(errors, fieldName);
        return {
          ...prev,
          errors: errors as FormState<T>["errors"],
          isValid: Object.keys(errors).length === 0,
        };
      });
      return finalValid;
      })) as UseFormReturn<T>["trigger"],
  };
}

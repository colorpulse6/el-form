import React from "react";
import { clearFieldError, deleteFlatFieldError, dottedFieldName, readFieldMetadata } from "./utils/fieldMetadata";
import type { ValidatorConfig } from "el-form-core";
import {
  submissionSchema,
  type SubmissionSchema,
  type ValidatorSchema,
} from "./utils/submissionSchema";
import type { Path, PathValue, RegisterReturn } from "./types/path";
import { deepEqual } from "./utils/equality";
import {
  FormState,
  UseFormBaseOptions,
  UseFormOptions,
  UseFormReturn,
  ResetOptions,
} from "./types";
import {
  setNestedValue,
  getNestedValue,
  ValidationEngine,
  createFileValidator,
} from "el-form-core";
import {
  createDirtyStateManager,
  createValidationManager,
  createFieldOperationsManager,
  createFormStateManager,
  createSubmitOperationsManager,
  createFormActivity,
  createErrorManagementManager,
  createFormHistoryManager,
  createFocusManager,
  createArrayOperationsManager,
  getFileInfo,
  getFilePreview,
  isNativeFile,
  isNativeFileList,
} from "./utils";
import {
  ARRAY_METADATA_MUTATION,
  type ArrayMutation,
  remapArrayDirtyPaths,
  remapArrayMetadata,
} from "./utils/arrayMetadata";

const { useState, useCallback, useRef, useEffect } = React;
// Layout effects run only for committed browser renders; SSR falls back to a
// passive effect so React 16.8 server rendering does not warn.
const useCommittedEffect = typeof window === "undefined" ? useEffect : React.useLayoutEffect;

// `NoInfer` became a TypeScript intrinsic after the project's supported 5.2
// floor. Keep schema inference stable without emitting that newer global name.
type NoInferValue<T> = [T][T extends any ? 0 : never];

export function useForm<Input extends Record<string, any>, Output>(
  options: UseFormOptions<NoInferValue<Input>, NoInferValue<Output>> & {
    schema: SubmissionSchema<Input, Output>;
  }
): UseFormReturn<Input, Output>;
export function useForm<Rules>(
  options: Rules extends ValidatorConfig
    ? UseFormBaseOptions<
        ValidatorSchema<Rules>["_input"],
        ValidatorSchema<Rules>["_output"]
      > & {
        schema?: undefined;
        validators: Rules & ([ValidatorSchema<Rules>] extends [never] ? never : unknown);
      }
    : never
): UseFormReturn<ValidatorSchema<Rules>["_input"], ValidatorSchema<Rules>["_output"]>;
// Keep one-generic type queries (for example ReturnType<typeof useForm<Values>>)
// on the legacy input-equals-output surface. TypeScript selects the final
// overload when instantiating an overloaded function in a type query.
export function useForm<T extends Record<string, any>>(
  options: UseFormOptions<T>
): UseFormReturn<T>;
export function useForm<T extends Record<string, any>, Output = T>(
  options: UseFormBaseOptions<T, Output> & {
    schema?: SubmissionSchema<T, Output>;
  }
): UseFormReturn<T, Output> {
  const {
    defaultValues: configuredDefaults = {},
    validators = {},
    fieldValidators = {},
    fileValidators = {},
    mode = "onSubmit",
    validateOn,
    reValidateMode,
    onSubmit,
    schema,
    shouldFocusError,
    values: externalValues,
    keepDirtyValues = false,
  } = options;

  // A server acknowledgement can replace the defaults without resetting the
  // history of the submission that produced it. A subsequent change to the
  // caller's own defaults takes precedence.
  const acceptedDefaults = useRef<{ source: Partial<T>; values: Partial<T> }>();
  if (acceptedDefaults.current && !deepEqual(acceptedDefaults.current.source, configuredDefaults)) {
    acceptedDefaults.current = undefined;
  }
  const defaultValues = acceptedDefaults.current?.values ?? configuredDefaults;
  const configuredDefaultsRef = useRef(configuredDefaults);
  configuredDefaultsRef.current = configuredDefaults;

  // Core refs and state
  const validationEngine = useRef(new ValidationEngine());
  const fieldRefs = useRef<
    Map<keyof T, HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  >(new Map());
  const dirtyFieldsRef = useRef<Set<string>>(new Set());
  const formStateRef = useRef<FormState<T>>();

  const [formState, setFormState] = useState<FormState<T>>({
    values: externalValues ?? defaultValues,
    errors: {},
    touched: {},
    isSubmitting: false,
    isValid: false,
    isDirty: false,
    isSubmitted: false,
    isSubmitSuccessful: false,
    submitCount: 0,
    isValidating: false,
    dirtyFields: {},
  });

  // Separate state for file previews
  const [filePreview, setFilePreview] = useState<
    Partial<Record<keyof T, string | null>>
  >({});
  // The file whose preview is still loading, by field path.
  const pendingPreviews = useRef(new Map<string, File>());

  // Tracks in-flight validations. `isValidating` is true while the counter is
  // non-zero. The onChange/onBlur keystroke paths wrap ONLY their async pass
  // (`validateFieldAsync`), so a plain keystroke with no async validator never
  // flips it. The explicit submit/`trigger()` actions wrap their whole
  // validation pass (sync + async), so `isValidating` is briefly true there.
  const activityRef = useRef(createFormActivity());
  const runValidating = useCallback(
    async <R,>(fn: () => Promise<R>): Promise<R> => {
      const activity = activityRef.current;
      if (++activity.pendingValidations === 1) {
        setFormState((prev) =>
          prev.isValidating ? prev : { ...prev, isValidating: true }
        );
      }
      try {
        return await fn();
      } finally {
        if (--activity.pendingValidations === 0 && activityRef.current === activity) {
          setFormState((prev) =>
            prev.isValidating ? { ...prev, isValidating: false } : prev
          );
        }
      }
    },
    []
  );

  // Compute canSubmit directly as a derived value
  const canSubmit = formState.isValid && !formState.isSubmitting;

  // Keep ref current
  formStateRef.current = formState;

  // Create utility managers
  const dirtyManager = createDirtyStateManager<T>(dirtyFieldsRef);

  // Reactive external `values`: re-sync the form when the `values` option's
  // content changes. Deep-compared against the last synced snapshot so a
  // new-object / same-content render does not re-sync or loop. Dirty state is a
  // mutation-driven set, so writing values here doesn't disturb dirty tracking.
  const syncedValuesRef = useRef(externalValues);
  useEffect(() => {
    if (externalValues === undefined) return;
    if (deepEqual(externalValues, syncedValuesRef.current)) return;
    syncedValuesRef.current = externalValues;
    if (keepDirtyValues) {
      // Keep user-edited (dirty) paths; sync everything else from the new data.
      setFormState((prev) => {
        let merged: Partial<T> = { ...externalValues };
        for (const path of dirtyFieldsRef.current) {
          merged = setNestedValue(
            merged as any,
            path,
            getNestedValue(prev.values as any, path)
          ) as Partial<T>;
        }
        return { ...prev, values: merged };
      });
    } else {
      // Overwrite: the form now matches the new source of truth -> nothing dirty.
      // Route through statePatch() (Set is now empty -> { isDirty: false,
      // dirtyFields: {} }) so the reactive dirtyFields clears in lockstep.
      dirtyManager.clearDirtyState();
      setFormState((prev) => ({
        ...prev,
        values: { ...externalValues },
        ...dirtyManager.statePatch(),
      }));
    }
  }, [externalValues, keepDirtyValues]);
  const outputSchema = submissionSchema(schema, validators);
  const validationManager = createValidationManager<T, Output>({
    validationEngine,
    validators,
    fieldValidators,
    mode,
    validateOn,
    reValidateMode,
    schema,
    outputSchema,
  });

  const stateOptions = {
    formState,
    setFormState,
    dirtyManager,
    // Event handlers can accept a record and edit it in one React batch.
    get defaultValues() { return acceptedDefaults.current?.values ?? configuredDefaultsRef.current; },
  };
  const fieldOperations = createFieldOperationsManager<T>(stateOptions);
  const formStateManager = createFormStateManager<T>(stateOptions);

  const submitOperations = createSubmitOperationsManager<T, Output>({
    formState,
    activityRef,
    setFormState,
    validationManager,
    onSubmit,
    fieldRefs,
    shouldFocusError,
    runValidating,
  });
  // Public submit callbacks are often retained by keyboard shortcuts, effects,
  // or external UI. Keep their identities stable while selecting the latest
  // committed manager at invocation time. Once invoked, that manager captures
  // its own values and schema for the whole submission.
  const submitOperationsRef = useRef(submitOperations);
  useCommittedEffect(() => {
    submitOperationsRef.current = submitOperations;
  }, [submitOperations]);
  const handleSubmit: UseFormReturn<T, Output>["handleSubmit"] = useCallback(
    (onValid, onError) => async (event) => {
      await submitOperationsRef.current!.handleSubmit(onValid, onError)(event);
    },
    []
  );
  const submit = useCallback(() => submitOperationsRef.current!.submit(), []);
  const submitAsync = useCallback(() => submitOperationsRef.current!.submitAsync(), []);

  const errorManagement = createErrorManagementManager<T>({
    formState,
    setFormState,
    validationManager,
    runValidating,
  });

  const formHistory = createFormHistoryManager<T>(stateOptions);

  const focusManager = createFocusManager<T>({
    fieldRefs,
  });

  const arrayOperations = createArrayOperationsManager<T>({
    setFormState,
    dirtyManager,
  });

  // Register field function - main registration logic (base implementation)
  const registerImpl = useCallback(
    (name: string) => {
      const fieldName = name as keyof T;
      const dottedName = dottedFieldName(name);
      const fieldValue =
        getNestedValue(formStateRef.current?.values || {}, name) ?? "";
      const isCheckbox = typeof fieldValue === "boolean";

      // Build the latest shouldValidate context (touched + submitted) from the
      // ref so onChange/onBlur read current state, not a stale render closure.
      const validationCtx = (fieldPath: string) => ({
        fieldTouched: !!readFieldMetadata(
          formStateRef.current?.touched ?? {},
          fieldPath
        ),
        isSubmitted: !!formStateRef.current?.isSubmitted,
      });

      // Note: File input detection will be done via event.target.type in onChange

      const handleFileChange = async (
        name: string,
        value: File | FileList | File[] | null
      ) => {
        // File-specific validation using el-form-core
        const fileValidationOptions =
          fileValidators && fieldName in fileValidators
            ? (fileValidators as any)[fieldName]
            : undefined;
        if (fileValidationOptions && value) {
          const fileValidator = createFileValidator(fileValidationOptions);
          const validationError = fileValidator({
            value,
            fieldName: fieldName as string,
            values: formState.values as Record<string, any>,
          });

          if (validationError) {
            setFormState((prev) => ({
              ...prev,
              errors: { ...prev.errors, [fieldName]: validationError },
              isValid: false,
            }));
            return;
          }
        }

        // Store the file before any waiting. Reading a preview or checking a
        // schema takes time, and the user can edit or submit meanwhile.
        dirtyManager.updateFieldDirtyState(name, value, stateOptions.defaultValues);
        setFormState((prev) => ({
          ...prev,
          values: setNestedValue(prev.values, name, value),
          errors: clearFieldError(prev.errors, name),
          ...dirtyManager.statePatch(),
        }));
        setFilePreview((prev) => ({ ...prev, [fieldName]: null }));
        pendingPreviews.current.delete(name);

        if (isNativeFile(value)) {
          pendingPreviews.current.set(name, value);
          void getFilePreview(value).then((preview) => {
            // Another selection, a removal or a reset has replaced this request.
            if (pendingPreviews.current.get(name) !== value) return;
            pendingPreviews.current.delete(name);
            setFilePreview((prev) => ({ ...prev, [fieldName]: preview }));
          });
        }

        // Run Zod validation if configured
        if (validationManager.shouldValidate("onChange", validationCtx(name))) {
          const validationResult = await validationManager.validateField(
            fieldName,
            value,
            setNestedValue(formStateRef.current?.values ?? {}, name, value),
            "onChange"
          );

          if (!validationResult.isValid) {
            setFormState((prev) =>
              getNestedValue(prev.values, name) === value
                ? { ...prev, errors: { ...prev.errors, ...validationResult.errors } }
                : prev
            );
          }
        }
      };

      const baseProps = {
        name,
        ref: (
          el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null
        ) => {
          if (el) fieldRefs.current.set(dottedName as keyof T, el);
          else fieldRefs.current.delete(dottedName as keyof T);
        },
        onChange: async (e: React.ChangeEvent<any>) => {
          const value = (() => {
            // Handle file inputs
            if (e.target.type === "file") {
              const files = e.target.files;
              const fileValue = e.target.multiple
                ? Array.from(files || []) // Convert FileList to array for multiple
                : files?.[0] || null; // Single File or null

              // Handle file change separately
              handleFileChange(name, fileValue);
              return; // Don't continue with regular value processing
            }

            if (isCheckbox) return e.target.checked;
            if (e.target.type === "number") {
              const num = e.target.valueAsNumber;
              // Handle empty number inputs - return undefined instead of empty string
              // This ensures that empty inputs for number fields are treated as `undefined`,
              // which is consistent with how optional fields are typically handled in forms
              // and prevents Zod validation errors for empty optional number fields.
              if (isNaN(num)) {
                return e.target.value === "" ? undefined : e.target.value;
              }
              return num;
            }
            return e.target.value;
          })();

          // Skip regular processing for file inputs as it's handled above
          if (e.target.type === "file") return;

          // Use extracted utility for dirty state
          dirtyManager.updateFieldDirtyState(name, value, stateOptions.defaultValues);

          setFormState((prev) => {
            const newValues = dottedName.includes(".")
              ? setNestedValue(prev.values, name, value)
              : { ...prev.values, [name]: value };

            const newErrors = clearFieldError(prev.errors, name);

            return {
              ...prev,
              values: newValues,
              errors: newErrors,
              ...dirtyManager.statePatch(),
            };
          });

          // Use extracted validation utility
          const shouldValidateResult = validationManager.shouldValidate(
            "onChange",
            validationCtx(name)
          );

          if (shouldValidateResult) {
            // Use formStateRef.current to avoid stale closure in async validation
            const currentValues = formStateRef.current?.values || {};
            const updatedValues = dottedName.includes(".")
              ? setNestedValue(currentValues, name, value)
              : { ...currentValues, [name]: value };

            const result = await validationManager.validateField(
              fieldName,
              value,
              updatedValues,
              "onChange"
            );

            // Always update form state with validation results
            setFormState((prev) => {
              const newErrors = { ...prev.errors };

              if (!result.isValid && Object.keys(result.errors).length > 0) {
                // Set new errors
                Object.assign(newErrors, result.errors);
              } else {
                // Clear errors for this field if validation passed
                deleteFlatFieldError(newErrors, name);
              }

              const isFormValid = Object.values(newErrors).every(
                (error) => !error
              );

              return {
                ...prev,
                errors: newErrors,
                isValid: isFormValid,
              };
            });

            // Non-blocking async validation pass (sync-first; engine handles debounce).
            if (validationManager.shouldRunAsync(fieldName, "onChange", result.isValid)) {
              const syncPassed = result.isValid;
              const latestValues = dottedName.includes(".")
                ? setNestedValue(formStateRef.current?.values ?? {}, name, value)
                : { ...(formStateRef.current?.values ?? {}), [name]: value };
              void runValidating(() =>
                validationManager.validateFieldAsync(fieldName, value, latestValues, "onChange")
              )
                .then((asyncResult) => {
                  // stale guard: drop the result if the field changed since
                  if (getNestedValue(formStateRef.current?.values ?? {}, name) !== value) return;
                  setFormState((prev) => {
                    const newErrors: any = { ...prev.errors };
                    if (syncPassed) deleteFlatFieldError(newErrors, name);
                    Object.assign(newErrors, asyncResult.errors);
                    const isValid = Object.values(newErrors).every((e) => !e);
                    return { ...prev, errors: newErrors, isValid };
                  });
                })
                .catch(() => {}); // rejecting async validator → unhandled-rejection guard; runValidating's finally still resets the flag
            }
          }
        },
        onBlur: async (_e: React.FocusEvent<any>) => {
          setFormState((prev) => {
            const newTouched = dottedName.includes(".")
              ? setNestedValue(prev.touched, name, true)
              : { ...prev.touched, [name]: true };
            return { ...prev, touched: newTouched };
          });

          if (validationManager.shouldValidate("onBlur", validationCtx(name))) {
            const currentState = formStateRef.current!;
            const blurValue = getNestedValue(currentState.values, name);
            const result = await validationManager.validateField(
              fieldName,
              blurValue,
              currentState.values,
              "onBlur"
            );
            if (!result.isValid) {
              setFormState((prev) => ({
                ...prev,
                errors: { ...prev.errors, ...result.errors },
                isValid: false,
              }));
            }

            // Non-blocking async validation pass on blur.
            if (validationManager.shouldRunAsync(fieldName, "onBlur", result.isValid)) {
              const syncPassed = result.isValid;
              const latestValues = dottedName.includes(".")
                ? setNestedValue(formStateRef.current?.values ?? {}, name, blurValue)
                : { ...(formStateRef.current?.values ?? {}), [name]: blurValue };
              void runValidating(() =>
                validationManager.validateFieldAsync(fieldName, blurValue, latestValues, "onBlur")
              )
                .then((asyncResult) => {
                  // stale guard: drop the result if the field changed since
                  if (getNestedValue(formStateRef.current?.values ?? {}, name) !== blurValue) return;
                  setFormState((prev) => {
                    const newErrors: any = { ...prev.errors };
                    if (syncPassed) deleteFlatFieldError(newErrors, name);
                    Object.assign(newErrors, asyncResult.errors);
                    const isValid = Object.values(newErrors).every((e) => !e);
                    return { ...prev, errors: newErrors, isValid };
                  });
                })
                .catch(() => {}); // rejecting async validator → unhandled-rejection guard; runValidating's finally still resets the flag
            }
          }
        },
      };

      // Return different props for file inputs based on the current value type
      const currentValue = getNestedValue(formState.values, name);
      if (
        isNativeFile(currentValue) ||
        isNativeFileList(currentValue) ||
        (Array.isArray(currentValue) &&
          currentValue.length > 0 &&
          isNativeFile(currentValue[0]))
      ) {
        return {
          ...baseProps,
          files: currentValue,
        };
      }

      return isCheckbox
        ? { ...baseProps, checked: Boolean(fieldValue) }
        : { ...baseProps, value: fieldValue };
    },
    [
      defaultValues,
      dirtyManager,
      validationManager,
      fileValidators,
      formState.values,
      runValidating,
    ]
  );

  // Provide typed overload surface for consumers
  const register = registerImpl as unknown as {
    <Name extends Path<T>>(name: Name): RegisterReturn<PathValue<T, Name>>;
  };

  // File management methods
  const addFile = useCallback(
    (name: string, file: File) => {
      const currentValue = getNestedValue(formState.values, name);

      if (isNativeFileList(currentValue) || Array.isArray(currentValue)) {
        // Add to existing files
        const newFiles = [...Array.from(currentValue), file];
        formStateManager.setValue(name, newFiles);
      } else {
        // Replace single file or set new file
        formStateManager.setValue(name, file);
      }
    },
    [formStateManager, formState.values]
  );

  const removeFile = useCallback(
    (name: string, index?: number) => {
      const currentValue = getNestedValue(formState.values, name);
      const fieldName = name as keyof T;

      if (
        typeof index === "number" &&
        (isNativeFileList(currentValue) || Array.isArray(currentValue))
      ) {
        // Remove specific file by index
        const files = Array.from(currentValue);
        files.splice(index, 1);
        formStateManager.setValue(name, files);

        // Clear preview for the removed file
        setFilePreview((prev) => {
          const currentPreviews = prev[fieldName];
          if (Array.isArray(currentPreviews)) {
            const updatedPreviews = [...currentPreviews];
            updatedPreviews.splice(index, 1);
            return { ...prev, [fieldName]: updatedPreviews };
          }
          return prev;
        });
      } else {
        // Clear all files
        pendingPreviews.current.delete(name);
        formStateManager.setValue(name, null);

        // Clear all previews for this field
        setFilePreview((prev) => {
          const updated = { ...prev };
          delete updated[fieldName];
          return updated;
        });
      }
    },
    [formStateManager, formState.values]
  );

  const clearFiles = useCallback(
    (name: string) => {
      const fieldName = name as keyof T;
      pendingPreviews.current.delete(name);
      formStateManager.setValue(name, null);

      setFilePreview((prev) => {
        const updated = { ...prev };
        delete updated[fieldName];
        return updated;
      });
    },
    [formStateManager]
  );

  const acceptValues = useCallback<UseFormReturn<T, Output>["acceptValues"]>(
    (values, keepPaths = []) => {
      acceptedDefaults.current = { source: configuredDefaultsRef.current, values };
      setFormState(prev => {
        let merged = values;
        const dirty = new Set<string>();
        for (const path of keepPaths) {
          const draft = getNestedValue(prev.values, path);
          if (!deepEqual(draft, getNestedValue(values, path))) {
            merged = setNestedValue(merged, path, draft);
            dirty.add(path);
          }
        }
        dirtyFieldsRef.current = dirty;
        return {
          ...prev,
          values: merged,
          isDirty: dirty.size > 0,
          dirtyFields: Object.fromEntries(Array.from(dirty, path => [path, true])),
        };
      });
    },
    []
  );

  // Reset form - simplified with dirty manager
  const reset = useCallback(
    (options?: ResetOptions<T>) => {
      activityRef.current = createFormActivity();
      const newValues = options?.values ?? stateOptions.defaultValues;

      if (!options?.keepDirty) {
        dirtyManager.clearDirtyState();
      }

      const dirtyPatch = options?.keepDirty
        ? dirtyManager.statePatch()
        : { isDirty: false, dirtyFields: {} };

      setFormState({
        values: newValues,
        errors: options?.keepErrors ? formState.errors : {},
        touched: options?.keepTouched ? formState.touched : {},
        isSubmitting: false,
        isValid: false,
        isSubmitted: false,
        isSubmitSuccessful: false,
        submitCount: 0,
        isValidating: false,
        ...dirtyPatch,
      });

      // Clear file previews on reset
      pendingPreviews.current.clear();
      setFilePreview({});
    },
    [defaultValues, formState, dirtyManager]
  );

  // Private bridge for useFieldArray. Keeping value, errors and touched in the
  // same updater prevents array operations from leaving a parsed error on the
  // row now occupying an old index. The symbol is deliberately absent from the
  // public UseFormReturn surface.
  const mutateArrayWithMetadata = useCallback((path: string, mutation: ArrayMutation) => {
    setFormState(prev => {
      const result = mutation(getNestedValue(prev.values, path));
      const values = setNestedValue(prev.values, path, result.values) as Partial<T>;
      // State updaters can be replayed by StrictMode. Derive the remap from
      // `prev`, not the mutable ref, so the same updater is idempotent while
      // sequential array operations still see the prior updater's result.
      const dirtyPaths = remapArrayDirtyPaths(
        new Set(
          Object.entries(prev.dirtyFields)
            .filter(([, isDirty]) => isDirty)
            .map(([dirtyPath]) => dirtyPath)
        ),
        path,
        result.mapIndex
      );
      if (deepEqual(getNestedValue(stateOptions.defaultValues, path), result.values)) {
        dirtyPaths.delete(path);
      } else {
        dirtyPaths.add(path);
      }
      dirtyFieldsRef.current = dirtyPaths;
      return {
        ...prev,
        values,
        errors: remapArrayMetadata(prev.errors as Record<string, unknown>, path, result.mapIndex) as FormState<T>["errors"],
        touched: remapArrayMetadata(prev.touched as Record<string, unknown>, path, result.mapIndex) as FormState<T>["touched"],
        isDirty: dirtyPaths.size > 0,
        dirtyFields: Object.fromEntries(Array.from(dirtyPaths, dirtyPath => [dirtyPath, true])),
      };
    });
  }, [stateOptions]);

  const form = {
    register,
    handleSubmit,
    formState,
    reset,
    acceptValues,
    setValue: formStateManager.setValue,
    updateValue: formStateManager.updateValue,
    [ARRAY_METADATA_MUTATION]: mutateArrayWithMetadata,
    setValues: formStateManager.setValues,
    watch: formStateManager.watch,
    resetValues: formStateManager.resetValues,
    getFieldState: fieldOperations.getFieldState,
    isDirty: fieldOperations.isDirty,
    getDirtyFields: fieldOperations.getDirtyFields,
    getTouchedFields: fieldOperations.getTouchedFields,
    isFieldDirty: fieldOperations.isFieldDirty,
    isFieldTouched: fieldOperations.isFieldTouched,
    isFieldValid: fieldOperations.isFieldValid,
    hasErrors: fieldOperations.hasErrors,
    getErrorCount: fieldOperations.getErrorCount,
    markAllTouched: fieldOperations.markAllTouched,
    markFieldTouched: fieldOperations.markFieldTouched,
    markFieldUntouched: fieldOperations.markFieldUntouched,
    trigger: errorManagement.trigger,
    clearErrors: errorManagement.clearErrors,
    setError: errorManagement.setError,
    setFocus: focusManager.setFocus,
    addArrayItem: arrayOperations.addArrayItem,
    removeArrayItem: arrayOperations.removeArrayItem,
    resetField: fieldOperations.resetField,
    submit,
    submitAsync,
    canSubmit,
    getSnapshot: formHistory.getSnapshot,
    restoreSnapshot: formHistory.restoreSnapshot,
    hasChanges: formHistory.hasChanges,
    getChanges: formHistory.getChanges,
    // File-specific methods
    addFile,
    removeFile,
    clearFiles,
    getFileInfo,
    getFilePreview,
    filePreview,
  } satisfies UseFormReturn<T, Output> & { [ARRAY_METADATA_MUTATION]: typeof mutateArrayWithMetadata };
  return form;
}

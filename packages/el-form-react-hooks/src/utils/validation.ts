import {
  ValidationEngine,
  ValidatorConfig,
  ValidatorEvent,
} from "el-form-core";
import { dottedFieldName, readFieldMetadata } from "./fieldMetadata";
import { parseSubmission, type SubmissionSchema } from "./submissionSchema";
import type { FormErrors } from "../types/errors";

/**
 * Form validation utilities and managers
 * Handles field-level and form-level validation logic
 */

type FormValidation<T, Output> = {
  isValid: boolean;
  errors: FormErrors<T>;
  parsed?: { data: Output };
};

export interface ValidationManager<T extends Record<string, any>, Output = unknown> {
  validateField: (
    fieldName: keyof T,
    fieldValue: any,
    formValues: Partial<T>,
    eventType: "onChange" | "onBlur" | "onSubmit"
  ) => Promise<{ isValid: boolean; errors: Record<string, string> }>;

  validateForm: (
    values: Partial<T>,
    eventType?: "onChange" | "onBlur" | "onSubmit"
  ) => Promise<FormValidation<T, Output>>;

  shouldValidate: (
    eventType: "onChange" | "onBlur" | "onSubmit",
    ctx?: { fieldTouched?: boolean; isSubmitted?: boolean }
  ) => boolean;

  hasAsyncValidator: (
    fieldName: keyof T,
    eventType: "onChange" | "onBlur" | "onSubmit"
  ) => boolean;

  shouldRunAsync: (
    fieldName: keyof T,
    eventType: "onChange" | "onBlur" | "onSubmit",
    syncPassed: boolean
  ) => boolean;

  validateFieldAsync: (
    fieldName: keyof T,
    fieldValue: any,
    formValues: Partial<T>,
    eventType: "onChange" | "onBlur" | "onSubmit"
  ) => Promise<{ isValid: boolean; errors: Record<string, string> }>;

  validateFormAsync: (
    values: Partial<T>,
    eventType?: "onChange" | "onBlur" | "onSubmit"
  ) => Promise<{ isValid: boolean; errors: FormErrors<T> }>;
}

export interface ValidationManagerOptions<T extends Record<string, any>, Output = unknown> {
  validationEngine: React.MutableRefObject<ValidationEngine>;
  validators: ValidatorConfig;
  fieldValidators: Partial<Record<keyof T, ValidatorConfig>>;
  mode: "onChange" | "onBlur" | "onSubmit" | "all" | "onTouched";
  validateOn?: "onChange" | "onBlur" | "onSubmit" | "manual";
  reValidateMode?: "onChange" | "onBlur" | "onSubmit";
  schema?: SubmissionSchema<T, Output>;
  outputSchema?: SubmissionSchema<T, Output>;
}

/**
 * Create a validation manager for handling form and field validation
 */
export function createValidationManager<T extends Record<string, any>, Output = unknown>(
  options: ValidationManagerOptions<T, Output>
): ValidationManager<T, Output> {
  const {
    validationEngine,
    validators,
    fieldValidators,
    mode,
    validateOn,
    reValidateMode,
    schema,
    outputSchema = schema,
  } = options;

  // ---------------------------------------------------------------------------
  // Async gate helpers (defined before the returned object so they can close
  // over fieldValidators / validators without capturing a stale reference).
  // ---------------------------------------------------------------------------

  const hasAsyncValidator = (
    fieldName: keyof T,
    eventType: "onChange" | "onBlur" | "onSubmit"
  ): boolean => {
    const key = `${eventType}Async`;
    const fc = (fieldValidators as any)[fieldName as any];
    return !!(fc && fc[key]) || !!(validators && (validators as any)[key]);
  };

  const asyncAlwaysFor = (fieldName: keyof T): boolean => {
    const fc = (fieldValidators as any)[fieldName as any];
    return !!(fc && fc.asyncAlways) || !!(validators && (validators as any).asyncAlways);
  };

  return {
    // Determine if validation should run based on mode and validateOn option
    shouldValidate: (
      eventType: "onChange" | "onBlur" | "onSubmit",
      ctx: { fieldTouched?: boolean; isSubmitted?: boolean } = {}
    ): boolean => {
      // New validateOn option takes precedence
      if (validateOn) {
        if (validateOn === "manual") return false;
        if (validateOn === eventType) return true;
        if (eventType === "onSubmit") return true; // Always validate on submit
        return false;
      }

      // Submit always validates.
      if (eventType === "onSubmit") return true;

      // Opt-in re-validation timing: once the form has been submitted, the caller
      // can pin onChange/onBlur re-validation to a single event. Only active when
      // `reValidateMode` is set AND the form is already submitted.
      if (reValidateMode && ctx.isSubmitted) {
        return eventType === reValidateMode;
      }

      // Smart validation: if validators has the specific event, enable it
      // regardless of mode — except under `onTouched`, where an onChange on an
      // untouched field is suppressed until the field has been touched.
      const hasValidatorForEvent = validators && (validators as any)[eventType];
      if (hasValidatorForEvent) {
        if (mode === "onTouched" && eventType === "onChange" && !ctx.fieldTouched)
          return false;
        return true;
      }

      // Fallback to mode
      if (mode === "all") return eventType === "onChange" || eventType === "onBlur";
      if (mode === "onTouched") {
        if (eventType === "onBlur") return true;
        return !!ctx.fieldTouched;
      }
      if (mode === eventType) return true;

      return false;
    },

    // Validate field using the new validation system
    validateField: async (
      fieldName: keyof T,
      fieldValue: any,
      formValues: Partial<T>,
      eventType: "onChange" | "onBlur" | "onSubmit"
    ): Promise<{ isValid: boolean; errors: Record<string, string> }> => {
      const fieldKey = String(fieldName);
      const fieldConfig = (fieldValidators as any)[fieldKey];

      const event: ValidatorEvent = {
        type: eventType,
        isAsync: false,
        fieldName: String(fieldName),
      };

      let result = { isValid: true, errors: {} };

      // Validate with field-specific validators first
      if (fieldConfig) {
        result = await validationEngine.current.validateField(
          String(fieldName),
          fieldValue,
          formValues,
          fieldConfig,
          event
        );
      }

      // If field validation passes, run form-level validation
      if (result.isValid && validators) {
        const formResult = await validationEngine.current.validateForm(
          formValues,
          validators,
          event
        );

        // Extract any field-specific errors from form validation
        const fieldError = !formResult.isValid && readFieldMetadata(formResult.errors, fieldKey);
        if (fieldError) {
          result = {
            isValid: false,
            errors: {
              [dottedFieldName(fieldKey)]: fieldError,
            },
          };
        }
      }

      // An explicit schema also supports trigger("field") and opt-in editing
      // validation. Only report the requested field's issue. A validation
      // rule that already uses this schema will perform its own check.
      const schemaInAsyncRule = eventType === "onSubmit"
        ? [validators.onChangeAsync, validators.onBlurAsync, validators.onSubmitAsync].includes(schema)
        : validators[`${eventType}Async`] === schema;
      if (result.isValid && schema && validators[eventType] !== schema && !schemaInAsyncRule) {
        const parsed = await parseSubmission(schema, formValues);
        const error = parsed.success ? undefined : readFieldMetadata(parsed.errors, fieldKey);
        if (error !== undefined) return { isValid: false, errors: { [dottedFieldName(fieldKey)]: error } };
      }

      return result;
    },

    // Validate entire form
    validateForm: async (
      values: Partial<T>,
      eventType: "onChange" | "onBlur" | "onSubmit" = "onSubmit"
    ): Promise<FormValidation<T, Output>> => {
      // The sync validator keys the core engine understands.
      const SYNC_KEYS = ["onChange", "onBlur", "onSubmit"] as const;
      // Which of those keys are actually configured on a given validator config.
      const configuredKeys = (cfg: ValidatorConfig | undefined) =>
        SYNC_KEYS.filter((k) => cfg && typeof (cfg as any)[k] !== "undefined");

      const allErrors: Record<string, string> = {};
      let isValid = true;

      // Validate all fields with field-level validators
      for (const [fieldName, fieldConfig] of Object.entries(fieldValidators)) {
        // On submit, validate against every configured sync validator (not just
        // onSubmit) so that e.g. an onChange-only validator still gates submit.
        // For other events, only run the single requested event.
        const keysToRun =
          eventType === "onSubmit"
            ? configuredKeys(fieldConfig as ValidatorConfig)
            : [eventType];

        for (const key of keysToRun) {
          const event: ValidatorEvent = { type: key, isAsync: false };
          const fieldResult = await validationEngine.current.validateField(
            fieldName,
            values[fieldName as keyof T],
            values,
            fieldConfig as ValidatorConfig,
            event
          );

          if (!fieldResult.isValid) {
            isValid = false;
            Object.assign(allErrors, fieldResult.errors);
          }
        }
      }

      // Run form-level validation
      if (validators) {
        // Same logic as above: on submit, run all configured sync validators.
        const keysToRun =
          eventType === "onSubmit"
            ? configuredKeys(validators)
            : [eventType];

        for (const key of keysToRun) {
          if (eventType === "onSubmit" && validators[key] === outputSchema) continue;
          const event: ValidatorEvent = { type: key, isAsync: false };
          const formResult = await validationEngine.current.validateForm(
            values,
            validators,
            event
          );

          if (!formResult.isValid) {
            isValid = false;
            Object.assign(allErrors, formResult.errors);
          }
        }
      }

      // Keep errors from every synchronous rule, including the schema when
      // registered on a synchronous event. Async-only rules wait for a clean pass.
      const schemaIsSyncRule = SYNC_KEYS.some(key => validators[key] === outputSchema);
      const errors = allErrors as FormErrors<T>;
      if (outputSchema && eventType === "onSubmit" && (isValid || schemaIsSyncRule)) {
        const parsed = await parseSubmission(outputSchema, values);
        if (parsed.success) return { isValid, errors, parsed };
        Object.assign(allErrors, parsed.errors);
        return { isValid: false, errors };
      }
      return { isValid, errors };
    },

    // -------------------------------------------------------------------------
    // Async counterparts
    // -------------------------------------------------------------------------

    hasAsyncValidator,

    shouldRunAsync: (
      fieldName: keyof T,
      eventType: "onChange" | "onBlur" | "onSubmit",
      syncPassed: boolean
    ) => hasAsyncValidator(fieldName, eventType) && (syncPassed || asyncAlwaysFor(fieldName)),

    validateFieldAsync: async (
      fieldName: keyof T,
      fieldValue: any,
      formValues: Partial<T>,
      eventType: "onChange" | "onBlur" | "onSubmit"
    ): Promise<{ isValid: boolean; errors: Record<string, string> }> => {
      const fieldKey = String(fieldName);
      const fieldConfig = (fieldValidators as any)[fieldKey];
      const event: ValidatorEvent = { type: eventType, isAsync: true, fieldName: fieldKey };
      let result: { isValid: boolean; errors: Record<string, string> } = { isValid: true, errors: {} };

      if (fieldConfig) {
        result = await validationEngine.current.validateField(
          fieldKey,
          fieldValue,
          formValues,
          fieldConfig,
          event
        );
      }

      if (result.isValid && validators) {
        const formResult = await validationEngine.current.validateForm(
          formValues,
          validators,
          event
        );
        const fieldError = !formResult.isValid && readFieldMetadata(formResult.errors, fieldKey);
        if (fieldError) {
          result = { isValid: false, errors: { [dottedFieldName(fieldKey)]: fieldError } };
        }
      }

      return result;
    },

    validateFormAsync: async (
      values: Partial<T>,
      eventType: "onChange" | "onBlur" | "onSubmit" = "onSubmit"
    ): Promise<{ isValid: boolean; errors: FormErrors<T> }> => {
      const ASYNC_KEYS = ["onChangeAsync", "onBlurAsync", "onSubmitAsync"] as const;
      const allErrors: Record<string, string> = {};
      let isValid = true;

      // Which sync event types map to configured async keys on a given config.
      const asyncEventTypes = (cfg: ValidatorConfig | undefined): string[] =>
        eventType === "onSubmit"
          ? (ASYNC_KEYS.filter((k) => cfg && typeof (cfg as any)[k] !== "undefined") as string[]).map(
              (k) => k.replace(/Async$/, "")
            )
          : [eventType];

      // Validate all fields with field-level async validators
      for (const [fieldName, fieldConfig] of Object.entries(fieldValidators)) {
        for (const type of asyncEventTypes(fieldConfig as ValidatorConfig)) {
          if (!(fieldConfig as any)[`${type}Async`]) continue;
          const event: ValidatorEvent = { type: type as "onChange" | "onBlur" | "onSubmit", isAsync: true };
          const r = await validationEngine.current.validateField(
            fieldName,
            values[fieldName as keyof T],
            values,
            fieldConfig as ValidatorConfig,
            event
          );
          if (!r.isValid) {
            isValid = false;
            Object.assign(allErrors, r.errors);
          }
        }
      }

      // Run form-level async validators
      if (validators) {
        for (const type of asyncEventTypes(validators)) {
          const rule = (validators as any)[`${type}Async`];
          if (!rule || (eventType === "onSubmit" && rule === outputSchema)) continue;
          const event: ValidatorEvent = { type: type as "onChange" | "onBlur" | "onSubmit", isAsync: true };
          const r = await validationEngine.current.validateForm(values, validators, event);
          if (!r.isValid) {
            isValid = false;
            Object.assign(allErrors, r.errors);
          }
        }
      }

      return { isValid, errors: allErrors as FormErrors<T> };
    },
  };
}

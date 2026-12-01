import React from "react";
import { fieldAriaProps } from "./fieldAria";
import { FormIdContext } from "./formControlIds";
import type { AutoFormFieldProps } from "./types";
import { cx } from "./utils/cx";

export const DefaultField: React.FC<AutoFormFieldProps> = ({
  name,
  label,
  type = "text",
  placeholder,
  value,
  onChange,
  onBlur,
  inputRef,
  required,
  error,
  touched,
  options,
  className,
  inputClassName,
  labelClassName,
  errorClassName,
  classNames,
}: AutoFormFieldProps) => {
  const prefix = React.useContext(FormIdContext);
  const fieldId = prefix ? `${prefix}-${name}-input` : `field-${name}`;
  const aria = fieldAriaProps({ fieldId, error, touched, required });
  const hasError = touched && error;

  if (type === "checkbox") {
    return (
      <div className={cx("el-form-checkbox-row", className)}>
        <input
          id={fieldId}
          name={name}
          type="checkbox"
          checked={!!value}
          onChange={onChange}
          onBlur={onBlur}
          ref={inputRef}
          aria-invalid={aria["aria-invalid"]}
          aria-describedby={aria["aria-describedby"]}
          aria-required={aria["aria-required"]}
          className={cx("el-form-checkbox", classNames?.checkbox, inputClassName)}
        />
        <label
          htmlFor={fieldId}
          className={cx("el-form-label", classNames?.label, labelClassName)}
        >
          {label}
        </label>
        {hasError && (
          <div
            id={aria.errorId}
            role="alert"
            className={cx(
              "el-form-error-message",
              classNames?.error,
              errorClassName
            )}
          >
            <span>⚠️</span>
            <span>{error}</span>
          </div>
        )}
      </div>
    );
  }

  const inputClasses = cx(
    "el-form-input",
    classNames?.input,
    inputClassName,
    hasError && "el-form-input-error"
  );

  return (
    <div className={cx("el-form-field", classNames?.field, className)}>
      {label && (
        <label
          htmlFor={fieldId}
          className={cx("el-form-label", classNames?.label, labelClassName)}
        >
          {label}
        </label>
      )}

      {type === "textarea" ? (
        <textarea
          id={fieldId}
          name={name}
          value={value ?? ""}
          onChange={onChange}
          onBlur={onBlur}
          ref={inputRef}
          aria-invalid={aria["aria-invalid"]}
          aria-describedby={aria["aria-describedby"]}
          aria-required={aria["aria-required"]}
          placeholder={placeholder}
          className={cx(
            "el-form-textarea",
            classNames?.textarea,
            inputClassName
          )}
          rows={4}
        />
      ) : type === "select" && options ? (
        <select
          id={fieldId}
          name={name}
          value={value ?? ""}
          onChange={onChange}
          onBlur={onBlur}
          ref={inputRef}
          aria-invalid={aria["aria-invalid"]}
          aria-describedby={aria["aria-describedby"]}
          aria-required={aria["aria-required"]}
          className={cx("el-form-select", classNames?.select, inputClassName)}
        >
          <option value="">{placeholder || "Select an option"}</option>
          {options.map((option: { value: string; label: string }) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={fieldId}
          name={name}
          type={type}
          value={value ?? ""}
          onChange={onChange}
          onBlur={onBlur}
          ref={inputRef}
          aria-invalid={aria["aria-invalid"]}
          aria-describedby={aria["aria-describedby"]}
          aria-required={aria["aria-required"]}
          placeholder={placeholder}
          className={inputClasses}
        />
      )}

      {hasError && (
        <div
          id={aria.errorId}
          role="alert"
          className={cx(
            "el-form-error-message",
            classNames?.error,
            errorClassName
          )}
        >
          <span>⚠️</span>
          <span>{error}</span>
        </div>
      )}
    </div>
  );
};

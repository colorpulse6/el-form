import React from "react";
import { type UseFormReturn, useField, useFormContext, useFormSelector, useDiscriminatedUnionContext, shallowEqual } from "el-form-react-hooks";
import type { AutoFormFieldConfig } from "../types";
import { getDiscriminatedUnionInfo, getNestedValue } from "el-form-core";
import type { z } from "zod";
import { DefaultField } from "../DefaultField";

// Supported primitive discriminator types
type DiscriminatorPrimitive = string | number | boolean;

// New schema-driven props (preferred)
type SchemaDrivenProps = {
  field: string;
  unionOptions?: Record<string, AutoFormFieldConfig[]>;
  discriminatorValue?: DiscriminatorPrimitive;
  renderCase?: (
    value: DiscriminatorPrimitive,
    fields: AutoFormFieldConfig[],
    form: UseFormReturn<any>
  ) => React.ReactNode;
  children?: React.ReactNode; // For back-compat or custom cases
};

// Back-compat props (no narrowing)
type BackCompatProps<T extends Record<string, any>, Output = T> = {
  on?: DiscriminatorPrimitive | undefined | null;
  form?: UseFormReturn<T, Output>;
  children: React.ReactNode;
  // Explicitly forbid new props
  field?: never;
  unionOptions?: never;
  discriminatorValue?: never;
  renderCase?: never;
};

export type FormSwitchProps<T extends Record<string, any>, Output = T> =
  | SchemaDrivenProps
  | BackCompatProps<T, Output>;

type InternalFormSwitchProps = {
  schema?: z.ZodTypeAny;
  field?: string;
  unionOptions?: Record<string, AutoFormFieldConfig[]>;
  discriminatorValue?: DiscriminatorPrimitive;
  renderCase?: (
    value: DiscriminatorPrimitive,
    fields: AutoFormFieldConfig[],
    form: UseFormReturn<any>
  ) => React.ReactNode;
  children?: React.ReactNode;
  on?: DiscriminatorPrimitive | null;
  form?: UseFormReturn<any>;
};
type DiscriminatedUnionInfo = NonNullable<ReturnType<typeof getDiscriminatedUnionInfo>>;

function BranchField({ field }: { field: AutoFormFieldConfig }) {
  const { form } = useFormContext();
  const { name } = field;
  const { value, error, touched } = useFormSelector(state => ({
    value: getNestedValue(state.values, name),
    error: state.errors[name] ?? getNestedValue(state.errors, name),
    touched: state.touched[name] ?? getNestedValue(state.touched, name),
  }), shallowEqual);
  const registered = form.register(name);
  const Component = field.component ?? DefaultField;
  return (
    <Component
      {...field}
      label={field.label ?? name}
      value={value}
      error={error}
      touched={touched}
      onChange={registered.onChange}
      onBlur={registered.onBlur}
      inputRef={registered.ref}
    />
  );
}

function SchemaFormSwitch({ field, children, unionInfo }: {
  field?: string;
  children?: React.ReactNode;
  unionInfo: DiscriminatedUnionInfo;
}) {
  const { form } = useFormContext();
  const activeField = field || unionInfo.discriminator;
  const current = useField(activeField).value;
  if (activeField !== unionInfo.discriminator) {
    console.warn(
      `FormSwitch: Field "${activeField}" doesn't match the discriminator "${unionInfo.discriminator}" in your discriminated union schema.`
    );
  }
  return current == null ? null : <>{renderMatchingCase(children, current, form)}</>;
}

function validateDiscriminatedUnionField(
  discriminatedUnionContext: ReturnType<typeof useDiscriminatedUnionContext>,
  field: string
) {
  if (!discriminatedUnionContext?.schema) return;
  const unionInfo = getDiscriminatedUnionInfo(discriminatedUnionContext.schema);
  if (unionInfo && unionInfo.discriminator !== field) {
    console.warn(
      `FormSwitch: Field "${field}" doesn't match the discriminator "${unionInfo.discriminator}" in your discriminated union schema. ` +
        `Consider using field="${unionInfo.discriminator}" to match your schema.`
    );
  }
}

function renderMatchingCase(
  children: React.ReactNode,
  current: DiscriminatorPrimitive,
  form: UseFormReturn<any> | undefined,
  warnDuplicates = false
) {
  const childrenArray = React.Children.toArray(children);
  if (warnDuplicates) {
    const seen = new Set<DiscriminatorPrimitive>();
    for (const child of childrenArray) {
      if (!React.isValidElement(child)) continue;
      const value = (child as any).props?.value as DiscriminatorPrimitive;
      if (value === undefined) continue;
      if (seen.has(value)) console.warn("FormSwitch: duplicate case value detected:", value, "— ensure case values are unique.");
      seen.add(value);
    }
  }
  for (const child of childrenArray) {
    if (!React.isValidElement(child)) continue;
    const childProps: any = child.props;
    if (
      childProps &&
      ["string", "number", "boolean"].includes(typeof childProps.value) &&
      typeof childProps.children === "function" &&
      childProps.value === current
    ) {
      return childProps.children(form as UseFormReturn<any>);
    }
  }
  return null;
}

const GeneratedFormSwitch = ({ field, unionOptions, discriminatorValue, renderCase, children }: InternalFormSwitchProps & { field: string }) => {
  const formApi = useFormContext().form;
  const stored = useField(field);
  const current: DiscriminatorPrimitive | undefined | null = discriminatorValue ?? stored.value;
  if (current == null) return null;
  if (unionOptions && typeof unionOptions === "object") {
    const fields = unionOptions[String(current)] || [];
    if (renderCase) return renderCase(current, fields, formApi);
    return <div className="el-form-array">{fields.map((config: AutoFormFieldConfig) => <BranchField key={config.name} field={config} />)}</div>;
  }
  return <>{children}</>;
};

const ContextGeneratedFormSwitch = ({ field, children, discriminatedUnionContext }: InternalFormSwitchProps & { field: string; discriminatedUnionContext: NonNullable<ReturnType<typeof useDiscriminatedUnionContext>> }) => {
  validateDiscriminatedUnionField(discriminatedUnionContext, field);
  const current = useField(field).value as DiscriminatorPrimitive | undefined | null;
  if (current == null) return null;
  const fields = discriminatedUnionContext.unionMetadata!.unionOptions[String(current)] || [];
  return fields.length > 0
    ? <div className="el-form-array">{fields.map((config: AutoFormFieldConfig) => <BranchField key={config.name} field={config} />)}</div>
    : <>{children}</>;
};

const AnchoredFormSwitch = ({ field, children, discriminatedUnionContext }: InternalFormSwitchProps & { field: string; discriminatedUnionContext: ReturnType<typeof useDiscriminatedUnionContext> }) => {
  const formApi = useFormContext().form;
  validateDiscriminatedUnionField(discriminatedUnionContext, field);
  const current = useField(field).value as DiscriminatorPrimitive | undefined | null;
  return current == null ? null : <>{renderMatchingCase(children, current, formApi, true)}</>;
};

function LegacyContextFormSwitch({ on, children }: { on: DiscriminatorPrimitive; children?: React.ReactNode }) {
  const { form } = useFormContext();
  return <>{renderMatchingCase(children, on, form)}</>;
}

// Each mode subscribes in its own component so switching props keeps hook order stable.
const FormSwitchImpl = (props: InternalFormSwitchProps) => {
  const discriminatedUnionContext = useDiscriminatedUnionContext();

  if (props.schema !== undefined) {
    const unionInfo = getDiscriminatedUnionInfo(props.schema);
    if (!unionInfo) {
      console.warn("FormSwitch: Provided schema is not a discriminated union");
      return <>{props.children}</>;
    }
    return <SchemaFormSwitch field={props.field} unionInfo={unionInfo}>{props.children}</SchemaFormSwitch>;
  }

  if (props.field !== undefined && "unionOptions" in props) return <GeneratedFormSwitch {...props} field={props.field} />;
  if (props.field !== undefined && discriminatedUnionContext?.unionMetadata) {
    return <ContextGeneratedFormSwitch {...props} field={props.field} discriminatedUnionContext={discriminatedUnionContext} />;
  }
  if (props.field !== undefined) return <AnchoredFormSwitch {...props} field={props.field} discriminatedUnionContext={discriminatedUnionContext} />;
  if (props.on !== undefined) {
    console.warn("FormSwitch: 'form' and 'on' props are deprecated; use the 'field' prop for type-safe narrowing.");
  }
  if (props.on == null) return null;
  if (props.form) return <>{renderMatchingCase(props.children, props.on, props.form)}</>;
  return <LegacyContextFormSwitch on={props.on}>{props.children}</LegacyContextFormSwitch>;
};

export const FormSwitch = React.memo(FormSwitchImpl);

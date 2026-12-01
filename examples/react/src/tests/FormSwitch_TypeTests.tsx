// Type-level tests for FormSwitch/FormCase discriminated union narrowing
import { createFormCase, FormSwitch } from "el-form-react-components";
import { useForm, FormProvider } from "el-form-react-hooks";

export default function FormSwitchTypeTests() {
  type FormData = { kind: "a"; aValue: string } | { kind: "b"; bValue: string };
  const FormDataCase = createFormCase<FormData, "kind">();

  const form = useForm<FormData>({
    defaultValues: { kind: "a", aValue: "" },
  });

  // Valid narrowing: register only accepts keys in the current branch
  (() => (
    <FormProvider form={form}>
      <FormSwitch<FormData> field="kind">
        <FormDataCase value="a">
          {(f) => {
            f.register("aValue");
            // @ts-expect-error wrong field in the "a" branch
            f.register("bValue");
            return null;
          }}
        </FormDataCase>
        <FormDataCase value="b">
          {(f) => {
            f.register("bValue");
            // @ts-expect-error wrong field in 'b' branch
            f.register("aValue");
            return null;
          }}
        </FormDataCase>
      </FormSwitch>
    </FormProvider>
  ))();

  // Invalid FormCase value should error at compile-time
  (() => (
    <FormProvider form={form}>
      <FormSwitch<FormData> field="kind">
        {/* @ts-expect-error "c" is not a valid kind */}
        <FormDataCase value="c">{() => null}</FormDataCase>
      </FormSwitch>
    </FormProvider>
  ))();

  // A selector must return a primitive case value.
  (() => (
    <FormSwitch<FormData>
      field="kind"
      // @ts-expect-error select must return a primitive case value
      select={() => ({ kind: "a" })}
    >
      <FormDataCase value="a">{() => null}</FormDataCase>
    </FormSwitch>
  ))();

  return null;
}

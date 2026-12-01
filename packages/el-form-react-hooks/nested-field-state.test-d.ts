import { expectError, expectType } from "tsd";
import { useForm } from "./src";

type Form = {
  lines: Array<{ quantity: string }>;
  0: string;
};

const form = useForm<Form>({ defaultValues: { lines: [{ quantity: "" }], 0: "top-level" } });

form.markFieldTouched("lines.0.quantity");
form.markFieldUntouched("lines.0.quantity");
form.setError("lines.0.quantity", "Required");
form.clearErrors("lines.0.quantity");
form.resetField("lines.0.quantity");
expectType<boolean>(form.getFieldState("lines.0.quantity").isTouched);

// Existing top-level numeric keys remain usable.
form.setError(0, "Top-level");
form.clearErrors(0);
expectType<boolean>(form.getFieldState(0).isTouched);

expectError(form.setError("lines.0.missing", "Nope"));
expectError(form.resetField("lines.0.missing"));

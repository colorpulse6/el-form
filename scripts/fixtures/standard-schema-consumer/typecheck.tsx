import { useForm } from "el-form-react-hooks";
import * as v from "valibot";
import * as yup from "yup";

const valibotSchema = v.object({
  reservation: v.object({
    quantity: v.pipe(v.string(), v.transform(Number)),
  }),
});

type ValibotInput = v.InferInput<typeof valibotSchema>;
type ValibotOutput = v.InferOutput<typeof valibotSchema>;

export function StrictValibotConsumer() {
  const form = useForm<ValibotInput, ValibotOutput>({
    schema: valibotSchema,
    defaultValues: { reservation: { quantity: "1" } },
  });
  const editable: string = form.register("reservation.quantity").value;
  void editable;
  form.handleSubmit((parsed) => {
    const quantity: number = parsed.reservation.quantity;
    void quantity;
    // @ts-expect-error Parsed Valibot output must not widen back to string.
    const rawQuantity: string = parsed.reservation.quantity;
    void rawQuantity;
  });
  return null;
}

const yupSchema = yup.object({
  profile: yup.object({ email: yup.string().email().required() }).required(),
});

type YupInput = { profile: { email: string } };

export function StrictYupConsumer() {
  const form = useForm<YupInput>({
    schema: yupSchema,
    defaultValues: { profile: { email: "" } },
  });
  const email: string = form.register("profile.email").value;
  void email;
  form.handleSubmit((parsed) => {
    const submittedEmail: string = parsed.profile.email;
    void submittedEmail;
  });
  return null;
}

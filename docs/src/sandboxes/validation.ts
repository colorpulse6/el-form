import type { SandpackFiles } from "@codesandbox/sandpack-react";
import { EXAMPLE_STYLES } from "./exampleStyles";

const APP = `import { useForm } from "el-form-react-hooks";
import { z } from "zod";
import "./styles.css";

// El Form is schema-agnostic — pass any validator. Here we use Zod on every
// keystroke via validators.onChange, and surface formState.errors live.
const schema = z.object({
  email: z.string().email("Please enter a valid email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  age: z.number().min(18, "Must be 18 or older"),
});

export default function App() {
  const { register, handleSubmit, formState } = useForm({
    validators: { onChange: schema },
    defaultValues: { email: "", password: "", age: 18 },
  });

  return (
    <form onSubmit={handleSubmit((data) => alert(JSON.stringify(data, null, 2)))}>
      <label>
        Email
        <input aria-invalid={!!formState.errors.email} aria-describedby={formState.errors.email ? "email-error" : undefined} {...register("email")} placeholder="you@example.com" />
      </label>
      {formState.errors.email && (
        <span id="email-error" className="error" role="alert">{formState.errors.email}</span>
      )}

      <label>
        Password
        <input type="password" aria-invalid={!!formState.errors.password} aria-describedby={formState.errors.password ? "password-error" : undefined} {...register("password")} />
      </label>
      {formState.errors.password && (
        <span id="password-error" className="error" role="alert">{formState.errors.password}</span>
      )}

      <label>
        Age
        <input type="number" aria-invalid={!!formState.errors.age} aria-describedby={formState.errors.age ? "age-error" : undefined} {...register("age")} />
      </label>
      {formState.errors.age && (
        <span id="age-error" className="error" role="alert">{formState.errors.age}</span>
      )}

      <button type="submit">Submit</button>
    </form>
  );
}
`;

export const validationFiles: SandpackFiles = {
  "/App.tsx": APP,
  "/styles.css": EXAMPLE_STYLES,
};

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useForm, FormProvider } from "el-form-react-hooks";
import { FormSwitch } from "../Form";
import { z } from "zod";
import type { AutoFormFieldConfig } from "../types";

afterEach(cleanup);

const cases: Record<string, AutoFormFieldConfig[]> = {
  saved: [{ name: "note", label: "Saved note", type: "textarea" }],
  "0": [{ name: "quantity", label: "Quantity", type: "number" }],
  false: [
    { name: "enabled", label: "Enabled", type: "checkbox" },
    { name: "role", label: "Role", type: "select", options: [
      { value: "user", label: "User" }, { value: "admin", label: "Admin" },
    ] },
  ],
};

function Editor({ discriminatorValue }: { discriminatorValue?: number | boolean }) {
  const form = useForm({
    defaultValues: { kind: "saved", note: "My draft", quantity: 0, enabled: false, role: "user" },
  });
  return (
    <FormProvider form={form}>
      <FormSwitch field="kind" unionOptions={cases} discriminatorValue={discriminatorValue} />
      <button onClick={() => {
        form.setError("quantity", "Enter a positive quantity");
      }}>Show quantity error</button>
      <output aria-label="Draft">{JSON.stringify(form.formState.values)}</output>
    </FormProvider>
  );
}

describe("FormSwitch generated branch fields", () => {
  it("honors zero and false overrides and resumes the stored discriminator when the override clears", () => {
    const { rerender } = render(<Editor discriminatorValue={0} />);
    const quantity = screen.getByRole<HTMLInputElement>("spinbutton", { name: "Quantity" });
    expect(quantity.value).toBe("0");
    rerender(<Editor discriminatorValue={false} />);
    const box = screen.getByRole<HTMLInputElement>("checkbox", { name: "Enabled" });
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect(box.checked).toBe(true);
    fireEvent.change(screen.getByRole("combobox", { name: "Role" }), { target: { value: "admin" } });
    expect(screen.getByLabelText("Draft").textContent).toContain('"role":"admin"');
    rerender(<Editor />);
    expect(screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Saved note" }).value).toBe("My draft");
  });

  it("connects each visible field error to the registered input", async () => {
    render(<Editor discriminatorValue={0} />);
    const quantity = screen.getByRole("spinbutton", { name: "Quantity" });
    fireEvent.blur(quantity);
    fireEvent.click(screen.getByRole("button", { name: "Show quantity error" }));
    await waitFor(() => expect(quantity.getAttribute("aria-invalid")).toBe("true"));
    expect(screen.getByRole("alert").id).toBe(quantity.getAttribute("aria-describedby"));
    expect(screen.getByRole("alert").textContent).toContain("Enter a positive quantity");
  });

  it("renders a linked visible error for a conditional dotted checkbox", async () => {
    const schema = z.object({
      kind: z.string(),
      settings: z.object({ enabled: z.boolean().refine(value => value, "Confirmation is required") }),
    });
    function DottedEditor() {
      const form = useForm({
        schema,
        defaultValues: { kind: "saved", settings: { enabled: false } },
      });
      return (
        <FormProvider form={form}>
          <FormSwitch
            field="kind"
            discriminatorValue={false}
            unionOptions={{
              false: [{ name: "settings.enabled", label: "Enabled", type: "checkbox" }],
            }}
          />
          <button onClick={() => void form.trigger("settings.enabled")}>
            Show checkbox error
          </button>
        </FormProvider>
      );
    }

    render(<DottedEditor />);
    const checkbox = screen.getByRole("checkbox", { name: "Enabled" });
    fireEvent.blur(checkbox);
    fireEvent.click(screen.getByRole("button", { name: "Show checkbox error" }));

    const alert = await screen.findByRole("alert");
    expect(checkbox.getAttribute("aria-invalid")).toBe("true");
    expect(alert.id).toBe(checkbox.getAttribute("aria-describedby"));
    expect(alert.textContent).toContain("Confirmation is required");
  });
});

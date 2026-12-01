import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { z } from "zod";
import { AutoForm } from "../AutoForm";
import type { AutoFormFieldProps } from "../types";

beforeEach(cleanup);

const schema = z.object({
  tags: z.array(z.string().min(2, "Tag needs two characters")),
  guests: z.array(z.object({
    name: z.string().min(2, "Guest name needs two characters"),
    age: z.number().min(18),
    confirmed: z.boolean(),
    role: z.enum(["viewer", "owner"]),
  })),
});

function BrandedTextField({
  name,
  label,
  value,
  onChange,
  onBlur,
  inputRef,
  error,
  touched,
  required,
}: AutoFormFieldProps) {
  const id = `custom-${name}`;
  return (
    <div data-testid={`custom-${name}`}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        name={name}
        ref={inputRef}
        value={value ?? ""}
        onChange={onChange}
        onBlur={onBlur}
        aria-invalid={touched && error ? "true" : undefined}
        aria-required={required ? "true" : undefined}
      />
      {touched && error ? <p role="alert">{error}</p> : null}
    </div>
  );
}

describe("AutoForm nested array design rendering", () => {
  it("uses custom components and slot classes for primitive and object array leaves", async () => {
    const onSubmit = vi.fn();
    const { container } = render(
      <AutoForm
        schema={schema}
        initialValues={{
          tags: ["one"],
          guests: [{ name: "Ada", age: 28, confirmed: true, role: "viewer" }],
        }}
        fields={[
          {
            name: "guests",
            label: "Guests",
            type: "array",
            fields: [
              { name: "name", label: "Guest name", type: "text" },
              { name: "age", label: "Guest age", type: "number" },
              { name: "confirmed", label: "Confirmed", type: "checkbox" },
              {
                name: "role",
                label: "Role",
                type: "select",
                options: [
                  { value: "viewer", label: "Viewer" },
                  { value: "owner", label: "Owner" },
                ],
              },
            ],
          },
        ]}
        componentMap={{ text: BrandedTextField }}
        classNames={{ input: "slot-input", checkbox: "slot-checkbox", select: "slot-select" }}
        onSubmit={onSubmit}
      />
    );

    const tag = screen.getByLabelText("Value") as HTMLInputElement;
    const name = screen.getByLabelText("Guest name") as HTMLInputElement;
    const age = screen.getByLabelText("Guest age") as HTMLInputElement;
    const confirmed = screen.getByLabelText("Confirmed") as HTMLInputElement;
    const role = screen.getByLabelText("Role") as HTMLSelectElement;

    expect(screen.getByTestId("custom-tags.0")).toBeTruthy();
    expect(screen.getByTestId("custom-guests.0.name")).toBeTruthy();
    expect(age.classList.contains("slot-input")).toBe(true);
    expect(confirmed.classList.contains("slot-checkbox")).toBe(true);
    expect(role.classList.contains("slot-select")).toBe(true);
    expect(confirmed.checked).toBe(true);
    expect(role.value).toBe("viewer");

    fireEvent.change(tag, { target: { value: "typescript" } });
    fireEvent.change(name, { target: { value: "Grace" } });
    fireEvent.change(age, { target: { value: "35", valueAsNumber: 35 } });
    fireEvent.click(confirmed);
    fireEvent.change(role, { target: { value: "owner" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({
      tags: ["typescript"],
      guests: [{ name: "Grace", age: 35, confirmed: false, role: "owner" }],
    });
    expect(container.querySelectorAll("[aria-invalid='true']").length).toBe(0);
  });

  it("keeps custom nested leaves registered for validation, focus and accessible errors", async () => {
    const onSubmit = vi.fn();
    render(
      <AutoForm
        schema={schema}
        initialValues={{
          tags: [""],
          guests: [{ name: "", age: 16, confirmed: false, role: "viewer" }],
        }}
        componentMap={{ text: BrandedTextField }}
        onSubmit={onSubmit}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(onSubmit).not.toHaveBeenCalled());
    const alerts = screen.getAllByRole("alert");
    expect(alerts.some(alert => alert.textContent?.includes("Tag needs two characters"))).toBe(true);
    expect((screen.getByLabelText("Value") as HTMLInputElement).getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Value"));
  });
});

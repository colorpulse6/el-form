import React from "react";
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderToString } from "react-dom/server";
import { FormProvider, useForm } from "el-form-react-hooks";
import { z } from "zod";
import { SelectField, TextareaField, TextField } from "../index";

const schema = z.object({
  name: z.string().min(1, "Enter a contact name"),
  note: z.string().min(1, "Enter a note"),
  role: z.string().min(1, "Choose a role"),
});

const Controls = React.memo(function Controls({ nameId }: { nameId?: string }) {
  return <>
    <TextField name="name" label="Contact name" id={nameId} />
    <TextareaField name="note" label="Note" />
    <SelectField name="role" label="Role" options={[{ value: "member", label: "Member" }]} />
  </>;
});

function Editor({ label, formId, nameId }: { label: string; formId?: string; nameId?: string }) {
  const form = useForm({ schema, defaultValues: { name: "", note: "", role: "" } });
  return <FormProvider form={form} formId={formId}>
    <form aria-label={label} onSubmit={form.handleSubmit(() => {})}>
      <Controls nameId={nameId} /><button>Save</button>
    </form>
  </FormProvider>;
}

afterEach(cleanup);

describe("standalone field identity", () => {
  it("associates labels and parsed errors with the matching form", async () => {
    const page = render(<><Editor label="Customer" /><Editor label="Supplier" /></>);
    const ids: string[] = [];
    for (const region of page.getAllByRole("form")) {
      const form = within(region);
      fireEvent.click(form.getByRole("button", { name: "Save" }));
      await form.findByText("Enter a contact name");
      for (const [label, error] of [["Contact name", "Enter a contact name"], ["Note", "Enter a note"], ["Role", "Choose a role"]]) {
        const control = form.getByLabelText(label);
        const message = form.getByText(error);
        expect(region.contains(control)).toBe(true);
        expect(document.getElementById(control.getAttribute("aria-describedby")!)).toBe(message);
        ids.push(control.id, message.id);
      }
    }
    expect(new Set(ids).size).toBe(12);
  });

  it("honors explicit control and provider IDs in server markup and when a provider changes", () => {
    const element = <Editor label="Settings" formId="old" nameId="contact-name" />;
    const html = document.createElement("div");
    html.innerHTML = renderToString(element);
    expect(html.querySelector("input")?.id).toBe("contact-name");
    expect(html.querySelector("textarea")?.id).toBe("old-note");
    const page = render(element);
    page.rerender(<Editor label="Settings" formId="new" nameId="contact-name" />);
    expect(page.getByLabelText("Contact name").id).toBe("contact-name");
    expect(page.getByLabelText("Note").id).toBe("new-note");
    expect(page.getByLabelText("Role").id).toBe("new-role");
  });
});

import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AutoForm } from "../AutoForm";

const schema = z.object({ email: z.string().email("Enter a valid email") });

function Editors() {
  return (
    <>
      <section aria-label="Billing"><AutoForm schema={schema} onSubmit={() => {}} /></section>
      <section aria-label="Delivery"><AutoForm schema={schema} onSubmit={() => {}} /></section>
    </>
  );
}

afterEach(cleanup);

describe("multiple AutoForm instances", () => {
  it("keeps identical field labels and validation messages within their own form", async () => {
    const page = render(<Editors />);
    const fields = page.getAllByRole("textbox");
    const regions = page.getAllByRole("region");
    expect(new Set(fields.map(field => field.id)).size).toBe(2);

    for (const [index, region] of regions.entries()) {
      const label = region.querySelector("label");
      expect(label?.control).toBe(fields[index]);
      fireEvent.click(within(region).getByRole("button", { name: "Submit" }));
      const fieldError = await within(region).findByRole("alert");
      expect(document.getElementById(fields[index].getAttribute("aria-describedby")!)).toBe(fieldError);
    }
  });

  it("uses an explicit form id when the application needs stable server markup", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<AutoForm id="billing" schema={schema} onSubmit={() => {}} />);
    const form = container.querySelector("form")!;
    const input = form.querySelector("input")!;
    expect(form.id).toBe("billing");
    expect(input.id.startsWith("billing-")).toBe(true);
    expect(form.querySelector("label")?.htmlFor).toBe(input.id);
  });

  it("retains distinct server-rendered IDs through hydration", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Editors />);
    const serverIds = Array.from(container.querySelectorAll("input"), input => input.id);
    expect(new Set(serverIds).size).toBe(2);
    const errors = vi.spyOn(console, "error");
    try {
      render(<Editors />, { container, hydrate: true });
      expect(Array.from(container.querySelectorAll("input"), input => input.id)).toEqual(serverIds);
      expect(errors.mock.calls.filter(args => /did not match|hydration|server html/i.test(String(args[0])))).toEqual([]);
    } finally {
      errors.mockRestore();
    }
  });
});

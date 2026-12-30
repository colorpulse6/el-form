import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { z as installedZod } from "zod";
import { z as zod3 } from "zod/v3";
import { AutoForm } from "../AutoForm";

afterEach(cleanup);

const input = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

describe.each([["installed Zod", installedZod], ["Zod 3", zod3]] as const)("AutoForm added array rows with %s", (_name, zod) => {
  const z = zod as typeof installedZod;

  it("submits an untouched checkbox in a new row as false", async () => {
    const onSubmit = vi.fn();
    const schema = z.object({
      lines: z.array(z.object({ sku: z.string().min(1), gift: z.boolean() })),
    });
    render(<AutoForm schema={schema} initialValues={{ lines: [] }} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByText(/Add Lines/));
    fireEvent.change(input("lines.0.sku"), { target: { value: "A1" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ lines: [{ sku: "A1", gift: false }] }));
  });

  it("reports an untouched object field in a new row at its own path", async () => {
    const onSubmit = vi.fn();
    const onError = vi.fn();
    const schema = z.object({
      lines: z.array(z.object({ size: z.object({ code: z.string().min(1, "Enter a size") }) })),
    });
    render(<AutoForm schema={schema} initialValues={{ lines: [] }} onSubmit={onSubmit} onError={onError} />);

    fireEvent.click(screen.getByText(/Add Lines/));
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));

    await waitFor(() => expect(onError).toHaveBeenCalledWith({ "lines.0.size.code": "Enter a size" }));
    expect(screen.getByRole("alert").textContent).toContain("Enter a size");

    fireEvent.change(input("lines.0.size.code"), { target: { value: "M" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ lines: [{ size: { code: "M" } }] }));
  });
});

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { z } from "zod";
import { AutoForm } from "../AutoForm";
import type { AutoFormProps } from "../types";

type RawValues = { amount: string };

// Public API compile contract: explicit raw input generics retain their field
// state type, while a schema can independently infer a transformed output.
const rawSchema = z.object({ amount: z.string() });
const explicitRawProps: AutoFormProps<RawValues> = {
  schema: rawSchema,
  initialValues: { amount: "" },
  onSubmit: (values) => {
    const amount: string = values.amount;
    void amount;
  },
  children: (form) => {
    const amount: string = form.register("amount").value;
    void amount;
    return null;
  },
};
void explicitRawProps;

beforeEach(() => {
  cleanup();
});

const schema = z.object({
  email: z.string().email("Invalid email"),
  name: z.string().min(1, "Name is required"),
});

describe("AutoForm submit", () => {
  it("calls onSubmit with typed data when valid", async () => {
    const onSubmit = vi.fn();
    render(<AutoForm schema={schema} initialValues={{ email: "", name: "" }} onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: "a@b.com" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ada" } });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ email: "a@b.com", name: "Ada" });
  });

  it("displays and submits zero in a generated number field", async () => {
    const save = vi.fn();
    render(<AutoForm schema={z.object({ seats: z.number() })} initialValues={{ seats: 2 }} onSubmit={save} />);
    const input = screen.getByRole("spinbutton", { name: "Seats" }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "0" } });
    expect(input.value).toBe("0");
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ seats: 0 }));
  });

  it("calls onError on invalid submit", async () => {
    const onSubmit = vi.fn();
    const onError = vi.fn();
    render(<AutoForm schema={schema} initialValues={{ email: "", name: "" }} onSubmit={onSubmit} onError={onError} />);
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));
    await waitFor(() => expect(onError).toHaveBeenCalled());
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows expected field errors without writing them to the console", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      render(<AutoForm schema={schema} noValidate onSubmit={() => {}} />);
      fireEvent.click(screen.getByRole("button", { name: /submit/i }));
      await screen.findAllByRole("alert");
      expect(consoleError).not.toHaveBeenCalled();
    } finally {
      consoleError.mockRestore();
    }
  });

  it("runs the AutoForm callback for both programmatic submit methods", async () => {
    const schema = z.object({ amount: z.string() }).transform(({ amount }) => Number(amount));
    const save = vi.fn();
    let submit!: () => Promise<void>;
    let submitAsync!: () => Promise<unknown>;
    render(
      <AutoForm schema={schema} initialValues={{ amount: "7" }} onSubmit={save}>
        {form => {
          ({ submit, submitAsync } = form);
          return null;
        }}
      </AutoForm>
    );
    await act(async () => {
      await submit();
      expect(await submitAsync()).toEqual({ success: true, data: 7 });
    });
    expect(save.mock.calls).toEqual([[7], [7]]);
  });

  it("renders a top-level transformed schema and submits its parsed output", async () => {
    const transformedSchema = z
      .object({ quantity: z.string().min(1) })
      .transform(({ quantity }) => Number(quantity));
    const onSubmit = vi.fn();

    render(
      <AutoForm
        schema={transformedSchema}
        initialValues={{ quantity: "" }}
        onSubmit={(output) => {
          const quantity: number = output;
          onSubmit(quantity);
        }}
      />
    );

    fireEvent.change(screen.getByLabelText("Quantity"), {
      target: { value: "42" },
    });
    fireEvent.click(screen.getByRole("button", { name: /submit/i }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(42));
  });
});

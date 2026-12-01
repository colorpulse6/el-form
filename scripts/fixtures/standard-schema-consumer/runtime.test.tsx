// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as v from "valibot";
import * as yup from "yup";
import { useForm, type StandardFormSchema } from "el-form-react-hooks";

afterEach(cleanup);

describe("installed Standard Schema consumer", () => {
  it("blocks and then submits corrected nested Valibot input as parsed output", async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const schema = v.object({
      reservation: v.object({
        quantity: v.pipe(v.string(), v.minLength(1, "Quantity required"), v.transform(Number)),
      }),
    });

    function Reservation() {
      const form = useForm({ schema, defaultValues: { reservation: { quantity: "" } } });
      return <form onSubmit={form.handleSubmit(onValid, onInvalid)}>
        <input aria-label="quantity" {...form.register("reservation.quantity")} />
        <button type="submit">Reserve</button>
      </form>;
    }

    render(<Reservation />);
    fireEvent.click(screen.getByRole("button", { name: "Reserve" }));
    await waitFor(() => expect(onInvalid).toHaveBeenCalledWith({ "reservation.quantity": "Quantity required" }));
    expect(onValid).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("quantity"), { target: { value: "7" } });
    fireEvent.click(screen.getByRole("button", { name: "Reserve" }));
    await waitFor(() => expect(onValid).toHaveBeenCalledWith({ reservation: { quantity: 7 } }));
  });

  it("blocks and then submits corrected nested Yup input", async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const schema = yup.object({
      profile: yup.object({ email: yup.string().email("Email is invalid").required("Email is required") }).required(),
    });

    function Profile() {
      const form = useForm({ schema, defaultValues: { profile: { email: "" } } });
      return <form onSubmit={form.handleSubmit(onValid, onInvalid)}>
        <input aria-label="email" {...form.register("profile.email")} />
        <button type="submit">Save</button>
      </form>;
    }

    render(<Profile />);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onInvalid).toHaveBeenCalledWith({ "profile.email": "Email is required" }));
    expect(onValid).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("email"), { target: { value: "ada@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onValid).toHaveBeenCalledWith({ profile: { email: "ada@example.test" } }));
  });

  it("preserves a falsy scalar Standard Schema output", async () => {
    const onSubmit = vi.fn();
    const schema: StandardFormSchema<{ value: string }, false> = {
      "~standard": { validate: () => ({ value: false }) },
    };
    let submitAsync!: () => Promise<unknown>;

    function ScalarResult() {
      const form = useForm({ schema, defaultValues: { value: "ignored" }, onSubmit });
      submitAsync = form.submitAsync;
      return null;
    }

    render(<ScalarResult />);
    await expect(submitAsync()).resolves.toEqual({ success: true, data: false });
    expect(onSubmit).toHaveBeenCalledWith(false);
  });
});

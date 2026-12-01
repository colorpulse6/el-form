import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as v from "valibot";
import * as yup from "yup";
import { useForm } from "..";

beforeEach(cleanup);

describe("real non-Zod adapters in useForm", () => {
  it("shows multiple Yup errors from registered inputs and blocks the callback", async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const schema = yup.object({
      email: yup.string().email("Email is invalid").required("Email is required"),
      accessCode: yup.string().min(6, "Access code is too short").required("Access code is required"),
    });

    function Demo() {
      const form = useForm<{ email: string; accessCode: string }>({
        defaultValues: { email: "", accessCode: "" },
        validators: { onSubmit: schema },
      });
      return (
        <form onSubmit={form.handleSubmit(onValid, onInvalid)}>
          <input aria-label="email" {...form.register("email")} />
          <input aria-label="access code" {...form.register("accessCode")} />
          <button type="submit">Submit</button>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(onInvalid).toHaveBeenCalledWith({
      email: "Email is required",
      accessCode: "Access code is required",
    }));
    expect(onValid).not.toHaveBeenCalled();
  });

  it("awaits an asynchronous Yup rule and does not accept its rejected result", async () => {
    const onValid = vi.fn();
    const onInvalid = vi.fn();
    const schema = yup.object({
      username: yup.string().test(
        "available",
        "Username is taken",
        async () => false
      ),
    });

    function Demo() {
      const form = useForm<{ username: string }>({
        defaultValues: { username: "ada" },
        validators: { onSubmit: schema },
      });
      return (
        <form onSubmit={form.handleSubmit(onValid, onInvalid)}>
          <input aria-label="username" {...form.register("username")} />
          <button type="submit">Submit</button>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(onInvalid).toHaveBeenCalledWith({ username: "Username is taken" }));
    expect(onValid).not.toHaveBeenCalled();
  });

  it("validates a Valibot coercion but supplies raw editable input to the legacy callback", async () => {
    const onValid = vi.fn();
    const schema = v.object({
      seats: v.pipe(v.string(), v.transform((value) => Number(value))),
    });

    function Demo() {
      const form = useForm<{ seats: string }>({
        defaultValues: { seats: "2" },
        validators: { onSubmit: schema },
      });
      return (
        <form onSubmit={form.handleSubmit(onValid)}>
          <input aria-label="seats" {...form.register("seats")} />
          <button type="submit">Submit</button>
        </form>
      );
    }

    render(<Demo />);
    fireEvent.change(screen.getByLabelText("seats"), { target: { value: "7" } });
    fireEvent.click(screen.getByText("Submit"));

    await waitFor(() => expect(onValid).toHaveBeenCalledWith({ seats: "7" }));
  });
});

// @vitest-environment jsdom

import React from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useForm, type UseFormReturn } from "el-form-react-hooks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { KNOWLEDGE, searchKnowledge } from "../knowledge.js";
import { checkGeneratedProgram, loadGeneratedModule } from "./consumer.js";

afterEach(cleanup);

const examples = KNOWLEDGE.flatMap(({ key, content }) =>
  [...content.matchAll(/```tsx\n([\s\S]*?)\n```/g)].map(([, source]) => ({ key, source }))
);

/** Load the component exactly as it is printed in the topic. */
function example(key: string, name: string): React.ComponentType<any> {
  const source = examples.find((entry) => entry.key === key)!.source;
  return loadGeneratedModule(source)[name] as React.ComponentType<any>;
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const alertText = () => screen.queryByRole("alert")?.textContent;
/** Let promise-based validation settle before asserting that nothing happened. */
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });

/** Render a bare form and return a getter for its latest API. */
function mountForm(useTestForm: () => UseFormReturn<any, any>, paths: string[]) {
  let latest!: UseFormReturn<any, any>;
  function Probe() {
    latest = useTestForm();
    return React.createElement("form", { onSubmit: latest.handleSubmit(() => {}) },
      ...paths.map((path) => React.createElement("input", { key: path, "aria-label": path, ...latest.register(path) })),
      React.createElement("button", { type: "submit" }, "Submit"));
  }
  render(React.createElement(Probe));
  return () => latest;
}

describe("reference topic examples", () => {
  it("type-checks every complete example against the public packages", () => {
    expect(new Set(examples.map((entry) => entry.key))).toEqual(new Set([
      "form-state", "performance", "validation-modes", "file-upload", "multi-step-forms", "migration",
    ]));
    checkGeneratedProgram(Object.fromEntries(examples.map(({ key, source }) => [`${key}.tsx`, source])));
  }, 30_000);

  it("form-state: tracks unsaved changes against the saved record", async () => {
    const save = vi.fn(async (data) => data);
    render(React.createElement(example("form-state", "ProfileForm"), { save }));
    const saveButton = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    type("Name", "Grace");
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    press("Save");
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).toBeNull());
    expect(save).toHaveBeenCalledWith({ profile: { name: "Grace" } });
    type("Name", "Ada");
    expect(screen.getByText("Unsaved changes")).toBeTruthy();
    press("Discard");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe("Grace");
    type("Name", "");
    press("Save");
    await waitFor(() => expect(alertText()).toBe("Enter a name"));
  });

  it("performance: updates subscribers and leaves unrelated memoized fields alone", async () => {
    const { source } = examples.find((entry) => entry.key === "performance")!;
    const renders = { email: 0 };
    (globalThis as any).__emailRender = () => { renders.email++; };
    try {
      const counted = source.replace("function EmailField() {", "function EmailField() { (globalThis as any).__emailRender();");
      expect(counted).not.toBe(source);
      const save = vi.fn();
      render(React.createElement(loadGeneratedModule(counted).AccountForm as React.ComponentType<any>, { save }));
      const initial = renders.email;
      type("Plan", "team");
      await waitFor(() => expect(screen.getByText("team (edited)")).toBeTruthy());
      expect((screen.getByLabelText("Plan") as HTMLInputElement).value).toBe("team");
      expect(renders.email).toBe(initial);
      type("Email", "ada@example.com");
      await waitFor(() => expect(renders.email).toBeGreaterThan(initial));
      press("Save");
      await waitFor(() => expect(save).toHaveBeenCalledWith({ email: "ada@example.com", plan: "team" }));
    } finally {
      delete (globalThis as any).__emailRender;
    }
  });

  it("validation-modes: onTouched waits for the first blur, then checks each change", async () => {
    render(React.createElement(example("validation-modes", "SignupForm"), { save: vi.fn() }));
    type("Email", "a");
    await settle();
    expect(alertText()).toBeUndefined();
    fireEvent.blur(screen.getByLabelText("Email"));
    await waitFor(() => expect(alertText()).toBe("Enter a valid email"));
    type("Email", "a@example.com");
    await waitFor(() => expect(alertText()).toBeUndefined());
    type("Email", "a@");
    await waitFor(() => expect(alertText()).toBe("Enter a valid email"));
  });

  it("file-upload: uploads the chosen file and keeps the last accepted one", async () => {
    const upload = vi.fn(async (_body: FormData) => {});
    render(React.createElement(example("file-upload", "UploadForm"), { upload }));
    const pick = (file: File) => fireEvent.change(screen.getByLabelText("PDF"), { target: { files: [file] } });
    type("Title", "Report");
    press("Upload");
    await waitFor(() => expect(alertText()).toBe("Choose a file"));

    pick(new File(["ok"], "report.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(screen.getByText("Selected: report.pdf")).toBeTruthy());
    expect(alertText()).toBeUndefined();

    pick(new File([new Uint8Array(2 * 1024 * 1024 + 1)], "huge.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(alertText()).toMatch(/File size must be less than 2 MB/));
    expect(screen.getByText("Selected: report.pdf")).toBeTruthy();

    press("Upload");
    await waitFor(() => expect(upload).toHaveBeenCalledTimes(1));
    const body = upload.mock.calls[0][0];
    expect(body.get("title")).toBe("Report");
    expect((body.get("attachment") as File).name).toBe("report.pdf");
  });

  it("multi-step-forms: checks each step, keeps values and submits once", async () => {
    const finish = vi.fn();
    render(React.createElement(example("multi-step-forms", "OnboardingWizard"), { finish }));
    press("Next");
    await waitFor(() => expect(alertText()).toBe("Enter a valid email"));
    type(/^Email/, "ada@example.com");
    press("Next");
    await waitFor(() => expect(screen.getByLabelText(/^City/)).toBeTruthy());
    expect(alertText()).toBeUndefined();

    press("Finish");
    await waitFor(() => expect(alertText()).toBe("Enter a city"));
    type(/^City/, "Paris");
    press("Back");
    expect((screen.getByLabelText(/^Email/) as HTMLInputElement).value).toBe("ada@example.com");
    // Change the email while its check is running, so the wizard moves on with
    // an invalid value. The final submit must lead back to that step.
    press("Next");
    type(/^Email/, "broken");
    await waitFor(() => expect(screen.getByLabelText(/^City/)).toBeTruthy());
    press("Finish");
    await waitFor(() => expect(screen.getByLabelText(/^Email/)).toBeTruthy());
    expect(alertText()).toBe("Enter a valid email");
    expect(finish).not.toHaveBeenCalled();

    type(/^Email/, "ada@example.com");
    press("Next");
    await waitFor(() => expect(screen.getByLabelText(/^City/)).toBeTruthy());
    press("Finish");
    await waitFor(() => expect(finish).toHaveBeenCalledTimes(1));
    expect(finish).toHaveBeenCalledWith({ email: "ada@example.com", address: { city: "Paris" } });
  });

  it("migration: checks on submit first and on every change afterwards", async () => {
    render(React.createElement(example("migration", "MigratedForm"), { save: vi.fn() }));
    type("Email", "a");
    await settle();
    expect(alertText()).toBeUndefined();
    press("Save");
    await waitFor(() => expect(alertText()).toBe("Enter a valid email"));
    type("Email", "ab");
    await settle();
    expect(alertText()).toBe("Enter a valid email");
  });
});

describe("behavior the topics describe", () => {
  const address = z.object({ email: z.string().email("Bad email"), address: z.object({ city: z.string().min(1, "No city") }) });
  const empty = { email: "", address: { city: "" } };

  it("keeps isValid and canSubmit false until something passes a check", async () => {
    const form = mountForm(() => useForm({ schema: address, defaultValues: empty }), ["email", "address.city"]);
    type("email", "ada@example.com");
    type("address.city", "Paris");
    await settle();
    expect([form().formState.isValid, form().canSubmit]).toEqual([false, false]);
    await act(async () => { expect(await form().trigger()).toBe(true); });
    expect([form().formState.isValid, form().canSubmit]).toEqual([true, true]);
  });

  it("clears an edited field's error and waits for the next submit by default", async () => {
    const form = mountForm(() => useForm({ schema: address, defaultValues: empty }), ["email", "address.city"]);
    press("Submit");
    await waitFor(() => expect(form().formState.errors).toMatchObject({ email: "Bad email", "address.city": "No city" }));
    type("email", "still bad");
    await settle();
    expect(form().formState.errors.email).toBeUndefined();
    act(() => form().setValue("address.city", "Paris"));
    expect(form().formState.errors["address.city"]).toBe("No city");
    expect(form().formState.dirtyFields).toEqual({ email: true, "address.city": true });
  });

  it("needs leaf paths in trigger", async () => {
    const form = mountForm(() => useForm({ schema: address, defaultValues: empty }), ["email", "address.city"]);
    await act(async () => { expect(await form().trigger(["address"])).toBe(true); });
    await act(async () => { expect(await form().trigger(["address.city"])).toBe(false); });
  });

  it("compares later edits with the original defaults after reset({ values })", () => {
    const form = mountForm(() => useForm({ defaultValues: { name: "Ada" } }), ["name"]);
    act(() => form().reset({ values: { name: "Grace" } }));
    expect(form().formState.isDirty).toBe(false);
    type("name", "Ada");
    expect(form().formState.isDirty).toBe(false);
  });

  it("reports only the edited field's error for cross-field rules", async () => {
    const passwords = z.object({ password: z.string(), confirm: z.string() })
      .refine((value) => value.password === value.confirm, { path: ["confirm"], message: "No match" });
    const form = mountForm(() => useForm({
      schema: passwords, mode: "onChange", defaultValues: { password: "a", confirm: "a" },
    }), ["password", "confirm"]);
    type("password", "b");
    await settle();
    expect(form().formState.errors.confirm).toBeUndefined();
    type("confirm", "c");
    await waitFor(() => expect(form().formState.errors.confirm).toBe("No match"));
  });

  it("skips fileValidators on submit", async () => {
    const saved = vi.fn();
    const big = new File(["too big"], "big.txt", { type: "text/plain" });
    let form!: UseFormReturn<{ file: File | null }>;
    function Probe() {
      form = useForm<{ file: File | null }>({
        defaultValues: { file: null }, fileValidators: { file: { maxSize: 1 } }, onSubmit: saved,
      });
      return null;
    }
    render(React.createElement(Probe));
    act(() => form.addFile("file", big));
    await act(() => form.submit());
    expect(saved).toHaveBeenCalledWith({ file: big });
    act(() => form.clearFiles("file"));
    expect(form.formState.values.file).toBeNull();
  });
});

describe("reference coverage", () => {
  it.each([
    ["useWatch", "performance"],
    ["useFormSelector", "performance"],
    ["How do I stop the whole form re-rendering on every keystroke?", "performance"],
    ["dirtyFields", "form-state"],
    ["isDirty dirtyFields", "form-state"],
    ["canSubmit", "form-state"],
    ["Warn the user about unsaved changes", "form-state"],
    ["file upload", "file-upload"],
    ["How do I limit the size of an uploaded image?", "file-upload"],
    ["multi step wizard", "multi-step-forms"],
    ["Validate one step before going to the next", "multi-step-forms"],
    ["validation mode onBlur onTouched", "validation-modes"],
    ["reValidateMode", "validation-modes"],
    ["migrate from react-hook-form", "migration"],
    ["What replaces zodResolver?", "migration"],
    ["Moving a Formik form over", "migration"],
  ])("finds %s in the %s topic", (query, topic) => {
    expect(searchKnowledge(query)[0]?.key).toBe(topic);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { z } from "zod";
import { useForm, type UseFormReturn } from "..";

type Values = { title: string; photo: File | null };

const image = (name: string) => new File(["x"], name, { type: "image/png" });
const urlFor = (name: string) => `data:image/png;name=${name}`;

// Previews finish only when a test says so, in whatever order it chooses.
let finishPreview: Record<string, () => void>;

beforeEach(() => {
  cleanup();
  finishPreview = {};
  vi.stubGlobal("FileReader", class {
    onload: ((event: { target: { result: string } }) => void) | null = null;
    onerror: (() => void) | null = null;
    readAsDataURL(file: File) {
      finishPreview[file.name] = () => this.onload?.({ target: { result: urlFor(file.name) } });
    }
  });
});
afterEach(() => vi.unstubAllGlobals());

let form: UseFormReturn<Values>;

function PhotoForm({ onSave, options }: { onSave?: (data: Values) => void; options?: object }) {
  form = useForm<Values>({ defaultValues: { title: "", photo: null }, ...options });
  const { name, ref, onChange, onBlur } = form.register("photo");
  return (
    <form onSubmit={form.handleSubmit((data) => onSave?.(data))}>
      <input aria-label="title" {...form.register("title")} />
      <input aria-label="photo" type="file" name={name} ref={ref} onChange={onChange} onBlur={onBlur} />
      <button type="submit">Save</button>
    </form>
  );
}

const pick = (file: File) =>
  fireEvent.change(screen.getByLabelText("photo"), { target: { files: [file] } });
const finish = (name: string) => act(async () => finishPreview[name]());

describe("editing while an image preview loads", () => {
  it("keeps text typed in another field", async () => {
    render(<PhotoForm />);
    pick(image("a.png"));
    fireEvent.change(screen.getByLabelText("title"), { target: { value: "Holiday" } });
    await finish("a.png");

    expect(form.formState.values.title).toBe("Holiday");
    expect(form.formState.values.photo?.name).toBe("a.png");
    expect(form.formState.dirtyFields).toEqual({ title: true, photo: true });
    expect(form.filePreview.photo).toBe(urlFor("a.png"));
  });

  it("keeps an error set on another field", async () => {
    render(<PhotoForm />);
    pick(image("a.png"));
    act(() => form.setError("title", "Already used"));
    await finish("a.png");
    expect(form.formState.errors.title).toBe("Already used");
  });

  it("submits the chosen file before its preview is ready", async () => {
    const onSave = vi.fn();
    const photo = image("a.png");
    render(<PhotoForm onSave={onSave} />);
    pick(photo);
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ title: "", photo }));
  });

  it("keeps the latest file when previews finish out of order", async () => {
    render(<PhotoForm />);
    pick(image("a.png"));
    pick(image("b.png"));
    await finish("b.png");
    await finish("a.png");
    expect(form.formState.values.photo?.name).toBe("b.png");
    expect(form.filePreview.photo).toBe(urlFor("b.png"));
  });

  it.each([
    ["clearFiles", () => form.clearFiles("photo")],
    ["removeFile", () => form.removeFile("photo")],
    ["reset", () => form.reset()],
    ["resetValues", () => form.resetValues()],
    ["resetField", () => form.resetField("photo")],
    ["setValue", () => form.setValue("photo", null)],
  ])("does not bring back a file after %s", async (_name, discard) => {
    render(<PhotoForm />);
    pick(image("a.png"));
    act(discard);
    await finish("a.png");
    expect(form.formState.values.photo).toBeNull();
    expect(form.formState.isDirty).toBe(false);
    expect(form.filePreview.photo ?? null).toBeNull();
  });

  it("shows a preview only while its file is the field's value", async () => {
    render(<PhotoForm />);
    pick(image("a.png"));
    await finish("a.png");
    const { photo } = form.formState.values;
    expect(form.filePreview.photo).toBe(urlFor("a.png"));
    act(() => form.addFile("photo", image("b.png")));
    expect(form.filePreview.photo).toBeUndefined();
    act(() => form.setValue("photo", photo as File));
    expect(form.filePreview.photo).toBe(urlFor("a.png"));
  });

  it("drops the previous preview as soon as another file is chosen", async () => {
    render(<PhotoForm />);
    pick(image("a.png"));
    await finish("a.png");
    pick(image("b.png"));
    expect(form.formState.values.photo?.name).toBe("b.png");
    expect(form.filePreview.photo).toBeNull();
  });

  it("applies a schema error only to the file it checked", async () => {
    const schema = z.object({
      title: z.string(),
      photo: z.custom<File | null>().refine((file) => file?.name !== "a.png", "Not a.png"),
    });
    render(<PhotoForm options={{ validators: { onChange: schema } }} />);
    pick(image("a.png"));
    await waitFor(() => expect(form.formState.errors.photo).toBe("Not a.png"));
    pick(image("b.png"));
    await finish("a.png");
    await finish("b.png");
    expect(form.formState.errors.photo).toBeUndefined();
  });
});

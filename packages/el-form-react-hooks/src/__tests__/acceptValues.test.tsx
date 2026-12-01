import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useForm } from "../useForm";

const original = { name: "Ada", address: { city: "Paris", street: "Rue A" } };
const saved = { name: "Ada L.", address: { city: "Madrid", street: "Calle A" } };

describe("acceptValues", () => {
  it("sets the saved baseline, renews untouched siblings and retains only newer edits", async () => {
    const { result } = renderHook(() => useForm({ defaultValues: { ...original } }));
    act(() => result.current.setValue("name", "Ada L."));
    await act(async () => { await result.current.submitAsync(); });
    act(() => result.current.setValue("address.city", "Lisbon"));
    act(() => result.current.acceptValues(saved, ["address.city", "name"]));

    expect(result.current.watch()).toEqual({ ...saved, address: { ...saved.address, city: "Lisbon" } });
    expect(result.current.formState).toMatchObject({
      dirtyFields: { "address.city": true }, isDirty: true, isSubmitted: true,
      isSubmitSuccessful: true, submitCount: 1,
    });
    expect(saved.address.city).toBe("Madrid");
    act(() => result.current.setValue("address.city", "Madrid"));
    expect(result.current.formState.isDirty).toBe(false);
    act(() => result.current.reset());
    expect(result.current.watch()).toEqual(saved);
  });

  it("compares an edit batched with acceptance against the new baseline", () => {
    const { result } = renderHook(() => useForm({ defaultValues: original }));
    act(() => {
      result.current.acceptValues(saved);
      result.current.setValue("name", original.name);
    });
    expect(result.current.watch("name")).toBe(original.name);
    expect(result.current.formState.dirtyFields).toEqual({ name: true });
  });

  it("clears dirty state when the saved value already matches and honors later default props", () => {
    const { result, rerender } = renderHook(({ defaults }) => useForm({ defaultValues: defaults }), {
      initialProps: { defaults: original },
    });
    act(() => result.current.setValue("name", saved.name));
    act(() => result.current.acceptValues(saved, ["name"]));
    expect(result.current.formState.dirtyFields).toEqual({});
    rerender({ defaults: { ...original } });
    act(() => result.current.reset());
    expect(result.current.watch()).toEqual(saved);
    const next = { ...original, name: "Tess" };
    rerender({ defaults: next });
    act(() => result.current.reset());
    expect(result.current.watch()).toEqual(next);
  });
});

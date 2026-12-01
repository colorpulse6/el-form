import React from "react";
import { useSyncExternalStore } from "use-sync-external-store/shim";
import { getNestedValue } from "el-form-core";
import { SubscriptionContext } from "./SubscriptionContext";
import { FormContext } from "./FormContext";
import type {
  FieldArrayPath,
  FieldArrayRow,
  UseFieldArrayProps,
  UseFieldArrayReturn,
  ArrayElement,
} from "./types";
import type { PathValue } from "./types/path";
import { ARRAY_METADATA_MUTATION, type ArrayMutation } from "./utils/arrayMetadata";

const { useContext, useRef, useCallback } = React;

const EMPTY_ARRAY: any[] = [];

// Normalize whatever lives at the path into an array we can transform purely.
const asArray = (v: any): any[] => (Array.isArray(v) ? v : []);

export function useFieldArray<
  T extends Record<string, any>,
  Name extends FieldArrayPath<T>
>(
  props: UseFieldArrayProps<T, Name>
): UseFieldArrayReturn<ArrayElement<PathValue<T, Name>>> {
  const { name, form: formProp, keyName = "id" } = props;
  const sub = useContext(SubscriptionContext);
  const formCtx = useContext(FormContext);
  const form = (formProp ?? (formCtx as any)?.form) as any;
  // An explicit form may be rendered below a provider for a different form.
  // That provider can only notify and read its own state, so use it solely
  // when it actually owns the selected form. Explicit forms outside a matching
  // provider retain the legacy parent-render update path.
  const selectedSub = !formProp || (formCtx as any)?.form === formProp ? sub : null;

  if (!form) {
    // eslint-disable-next-line no-console
    console.warn(
      "useFieldArray: no form found. Pass a `form` prop or render inside <FormProvider>."
    );
  }

  const path = name as unknown as string;

  const getArray = useCallback((): any[] => {
    const values = selectedSub ? selectedSub.getState().values : form?.formState?.values;
    const arr = getNestedValue(values ?? {}, path);
    return Array.isArray(arr) ? arr : EMPTY_ARRAY;
  }, [selectedSub, form, path]);

  // We subscribe to ALL form-state changes; useSyncExternalStore's own Object.is
  // comparison on getArray()'s return value handles re-render isolation. getArray
  // returns the RAW array reference (stable when unchanged), unlike useFormSelector's
  // derived selectors — so no extra slice-gating is needed here.
  const subscribe = useCallback(
    (onChange: () => void) => (selectedSub ? selectedSub.subscribe(onChange) : () => {}),
    [selectedSub]
  );

  const arr = useSyncExternalStore(subscribe, getArray, getArray);

  const idState = useRef<{ ids: string[]; counter: number }>({ ids: [], counter: 0 });
  const nextId = () => `field-${idState.current.counter++}`;

  const s = idState.current;
  // Reconcile ids to the array length. Mutating a ref during render is safe here
  // because this is idempotent and length-guarded: re-running the render (StrictMode/
  // concurrent) neither double-mints ids nor advances the counter spuriously.
  if (s.ids.length < arr.length) {
    while (s.ids.length < arr.length) s.ids.push(nextId());
  } else if (s.ids.length > arr.length) {
    s.ids.length = arr.length;
  }

  const fields = arr.map((item, i) =>
    item !== null && typeof item === "object"
      ? { ...item, [keyName]: s.ids[i] }
      : { [keyName]: s.ids[i], value: item }
  ) as ReadonlyArray<FieldArrayRow<ArrayElement<PathValue<T, Name>>>>;

  const mutate = useCallback((mutation: ArrayMutation) => {
    if (!form) return;
    const internal = form[ARRAY_METADATA_MUTATION] as ((path: string, mutation: ArrayMutation) => void) | undefined;
    if (internal) {
      internal(path, mutation);
      return;
    }
    // Keep accepting form-like objects from older integrations. They cannot
    // provide the private atomic bridge, so retain the historic value-only path.
    form.updateValue(path as any, (current: unknown) => mutation(current).values);
  }, [form, path]);

  // Row IDs change with each operation. The functional updater reads the latest
  // array so multiple operations in a single handler keep their order.
  const append = useCallback((item: any) => {
    if (!form) return;
    idState.current.ids.push(nextId());
    mutate(prev => ({ values: [...asArray(prev), item], mapIndex: index => index }));
  }, [form, mutate]);
  const prepend = useCallback((item: any) => {
    if (!form) return;
    idState.current.ids.unshift(nextId());
    mutate(prev => ({ values: [item, ...asArray(prev)], mapIndex: index => index + 1 }));
  }, [form, mutate]);
  const insert = useCallback((index: number, item: any) => {
    if (!form) return;
    const i = Math.max(0, Math.min(index, idState.current.ids.length));
    idState.current.ids.splice(i, 0, nextId());
    mutate(prev => {
      const arr = asArray(prev);
      const at = Math.max(0, Math.min(index, arr.length));
      const next = [...arr]; next.splice(at, 0, item);
      return { values: next, mapIndex: oldIndex => oldIndex < at ? oldIndex : oldIndex + 1 };
    });
  }, [form, mutate]);
  const remove = useCallback((index: number) => {
    if (!form) return;
    if (index >= 0 && index < idState.current.ids.length) idState.current.ids.splice(index, 1);
    mutate(prev => {
      // No array at path ⇒ true no-op (don't materialize an empty array).
      if (!Array.isArray(prev)) return { values: prev, mapIndex: oldIndex => oldIndex };
      if (index < 0 || index >= prev.length) return { values: [...prev], mapIndex: oldIndex => oldIndex };
      const next = [...prev]; next.splice(index, 1);
      return { values: next, mapIndex: oldIndex => oldIndex === index ? undefined : oldIndex < index ? oldIndex : oldIndex - 1 };
    });
  }, [form, mutate]);
  const move = useCallback((from: number, to: number) => {
    if (!form) return;
    const ids = idState.current.ids;
    if (from >= 0 && from < ids.length && to >= 0 && to < ids.length) {
      const [m] = ids.splice(from, 1); ids.splice(to, 0, m);
    }
    mutate(prev => {
      const arr = asArray(prev);
      if (from < 0 || from >= arr.length || to < 0 || to >= arr.length) {
        return { values: [...arr], mapIndex: oldIndex => oldIndex };
      }
      const next = [...arr]; const [moved] = next.splice(from, 1); next.splice(to, 0, moved);
      return {
        values: next,
        mapIndex: oldIndex => {
          if (oldIndex === from) return to;
          if (from < to && oldIndex > from && oldIndex <= to) return oldIndex - 1;
          if (to < from && oldIndex >= to && oldIndex < from) return oldIndex + 1;
          return oldIndex;
        },
      };
    });
  }, [form, mutate]);
  const swap = useCallback((a: number, b: number) => {
    if (!form) return;
    const ids = idState.current.ids;
    if (a >= 0 && a < ids.length && b >= 0 && b < ids.length) [ids[a], ids[b]] = [ids[b], ids[a]];
    mutate(prev => {
      const arr = asArray(prev);
      if (a < 0 || a >= arr.length || b < 0 || b >= arr.length) {
        return { values: [...arr], mapIndex: oldIndex => oldIndex };
      }
      const next = [...arr]; [next[a], next[b]] = [next[b], next[a]];
      return { values: next, mapIndex: oldIndex => oldIndex === a ? b : oldIndex === b ? a : oldIndex };
    });
  }, [form, mutate]);
  const update = useCallback((index: number, item: any) => {
    if (!form) return;
    mutate(prev => {
      const arr = asArray(prev);
      if (index < 0 || index >= arr.length) return { values: [...arr], mapIndex: oldIndex => oldIndex };
      const next = [...arr]; next[index] = item;
      return { values: next, mapIndex: oldIndex => oldIndex };
    });
  }, [form, mutate]);
  const replace = useCallback((items: any[]) => {
    if (!form) return;
    idState.current.ids = items.map(() => nextId());
    mutate(() => ({ values: [...items], mapIndex: () => undefined }));
  }, [form, mutate]);

  return { fields, append, prepend, insert, remove, move, swap, update, replace };
}

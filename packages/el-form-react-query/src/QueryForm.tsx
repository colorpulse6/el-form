import { useEffect, useMemo, useRef } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type DefinedUseQueryResult,
  type UseMutationResult,
  type UseQueryOptions,
} from "@tanstack/react-query";
import {
  deepEqual,
  getNestedValue,
  type Path,
  useForm,
  type FormSchema,
  type UseFormReturn,
} from "el-form-react-hooks";

type FormValues = Record<string, any>;

/**
 * The query part of a QueryForm. Keep this as native TanStack Query options so
 * callers retain query keys, retry policy and cache configuration they already
 * use elsewhere in their app.
 */
export type QueryFormQuery<
  RecordType,
  ErrorType,
  Key extends QueryKey = QueryKey,
> = Omit<UseQueryOptions<RecordType, ErrorType, RecordType, Key>, "select" | "queryKeyHashFn"> & {
  queryKey: Key;
};

export interface QueryFormRenderState<
  Input extends FormValues,
  Output,
  RecordType,
  ErrorType,
> {
  form: UseFormReturn<Input, Output>;
  query: DefinedUseQueryResult<RecordType, ErrorType>;
  mutation: UseMutationResult<RecordType, ErrorType, Output, MutationContext<Input>>;
  /** Pass this directly to a native form's onSubmit. */
  handleSubmit: ReturnType<UseFormReturn<Input, Output>["handleSubmit"]>;
}

export interface QueryFormProps<
  Input extends FormValues,
  Output,
  RecordType,
  ErrorType = Error,
  Key extends QueryKey = QueryKey,
> {
  schema: FormSchema<Input, Output>;
  query: QueryFormQuery<RecordType, ErrorType, Key>;
  /** Converts the canonical query record into editable schema input. */
  toValues: (record: RecordType) => Partial<Input>;
  /** Receives the schema's parsed output, then returns the canonical record. */
  save: (values: Output) => Promise<RecordType>;
  children: (state: QueryFormRenderState<Input, Output, RecordType, ErrorType>) => React.ReactNode;
  /** Shown while the requested record has no non-placeholder data. */
  pending?: React.ReactNode;
  /** Replaces the default empty error state and receives Query's retry action. */
  renderError?: (error: ErrorType, retry: () => void) => React.ReactNode;
  /** Preserve fields a user has edited when a background query refreshes. Default true. */
  keepDirtyValues?: boolean;
}

type MutationContext<Input extends FormValues> = {
  submittedRaw: Partial<Input>;
  submittedDirtyPaths: string[];
  queryKey: QueryKey;
  queryHash: string;
  saveOrder: number;
};

type SaveOrder = {
  next: number;
  latestSuccessful: number;
  pending: Set<number>;
};

// QueryForm instances can mount and unmount while a save is in flight. Keep
// ordering with the QueryClient, rather than a component ref, so an earlier
// editor cannot overwrite a newer acknowledgement for the same query record.
const saveOrders = new WeakMap<object, Map<string, SaveOrder>>();

function startSave(queryClient: object, queryHash: string): number {
  let clientOrders = saveOrders.get(queryClient);
  if (!clientOrders) {
    clientOrders = new Map();
    saveOrders.set(queryClient, clientOrders);
  }
  let order = clientOrders.get(queryHash);
  if (!order) {
    order = { next: 0, latestSuccessful: 0, pending: new Set() };
    clientOrders.set(queryHash, order);
  }
  const saveOrder = ++order.next;
  order.pending.add(saveOrder);
  return saveOrder;
}

function isNewestSuccess(queryClient: object, queryHash: string, saveOrder: number): boolean {
  const order = saveOrders.get(queryClient)?.get(queryHash);
  if (!order || saveOrder < order.latestSuccessful) return false;
  order.latestSuccessful = saveOrder;
  return true;
}

function stillNewestSuccess(queryClient: object, queryHash: string, saveOrder: number): boolean {
  return saveOrders.get(queryClient)?.get(queryHash)?.latestSuccessful === saveOrder;
}

function finishSave(queryClient: object, queryHash: string, saveOrder: number): void {
  const clientOrders = saveOrders.get(queryClient);
  const order = clientOrders?.get(queryHash);
  if (!clientOrders || !order) return;
  order.pending.delete(saveOrder);
  if (order.pending.size === 0) {
    clientOrders.delete(queryHash);
    if (clientOrders.size === 0) saveOrders.delete(queryClient);
  }
}

function QueryFormBody<
  Input extends FormValues,
  Output,
  RecordType,
  ErrorType,
  Key extends QueryKey,
>({
  schema,
  query,
  record,
  queryKey,
  queryHash,
  toValues,
  save,
  children,
  keepDirtyValues = true,
}: Omit<QueryFormProps<Input, Output, RecordType, ErrorType, Key>, "query" | "pending" | "renderError"> & {
  query: DefinedUseQueryResult<RecordType, ErrorType>;
  record: RecordType;
  queryKey: Key;
  queryHash: string;
}) {
  const queryClient = useQueryClient();
  const mappedValues = useMemo(() => toValues(record), [record, toValues]);
  const form = useForm<Input, Output>({
    schema,
    defaultValues: mappedValues,
  });
  const latestValues = useRef(form.formState.values);
  latestValues.current = form.formState.values;
  const dirtyPaths = useRef(form.formState.dirtyFields);
  dirtyPaths.current = form.formState.dirtyFields;
  const observedValues = useRef(mappedValues);
  const acknowledgedEcho = useRef<Partial<Input>>();
  useEffect(() => {
    if (deepEqual(mappedValues, observedValues.current)) {
      if (acknowledgedEcho.current && deepEqual(mappedValues, acknowledgedEcho.current)) {
        acknowledgedEcho.current = undefined;
      }
      return;
    }
    observedValues.current = mappedValues;

    // A successful save already reconciled the form before writing its
    // canonical record into Query's cache. Consume that one echo here, then
    // let every later server record use the same reconciliation path.
    if (acknowledgedEcho.current && deepEqual(mappedValues, acknowledgedEcho.current)) {
      acknowledgedEcho.current = undefined;
      return;
    }

    form.acceptValues(
      mappedValues,
      keepDirtyValues ? Object.keys(dirtyPaths.current) as Array<Path<Input>> : []
    );
  }, [form, keepDirtyValues, mappedValues]);
  const submittedSnapshot = useRef<{
    values: Partial<Input>;
    dirtyPaths: string[];
  }>();
  const isSubmitting = useRef(false);
  const mutationFailures = useRef(new Set<unknown>());

  const mutation = useMutation<RecordType, ErrorType, Output, MutationContext<Input>>({
    mutationFn: save,
    onMutate: async () => {
      const snapshot = submittedSnapshot.current;
      const submittedRaw = snapshot?.values ?? latestValues.current;
      const submittedDirtyPaths = snapshot?.dirtyPaths ?? Object.keys(dirtyPaths.current);
      const saveOrder = startSave(queryClient, queryHash);
      try {
        await queryClient.cancelQueries({ queryKey, exact: true });
      } catch (error) {
        finishSave(queryClient, queryHash, saveOrder);
        throw error;
      }
      return { submittedRaw, submittedDirtyPaths, queryKey, queryHash, saveOrder };
    },
    onSuccess: async (canonicalRecord, _output, context) => {
      const originKey = context?.queryKey ?? queryKey;
      const originHash = context?.queryHash ?? queryHash;
      const saveOrder = context?.saveOrder;
      if (saveOrder === undefined || !isNewestSuccess(queryClient, originHash, saveOrder)) return;
      // A refetch may have begun while save() was pending. Stop that exact
      // record before the accepted server response becomes its cache value.
      const canonicalValues = toValues(canonicalRecord);
      await queryClient.cancelQueries({ queryKey: originKey, exact: true });
      if (!stillNewestSuccess(queryClient, originHash, saveOrder)) return;

      const submittedRaw = context?.submittedRaw ?? {};
      const latest = latestValues.current;
      const changedDirtyPaths = [...new Set([
        ...(context?.submittedDirtyPaths ?? []),
        ...Object.keys(dirtyPaths.current),
      ])].filter((path) => !deepEqual(
        getNestedValue(submittedRaw, path),
        getNestedValue(latest, path)
      ));
      acknowledgedEcho.current = canonicalValues;
      form.acceptValues(canonicalValues, changedDirtyPaths as Array<Path<Input>>);
      queryClient.setQueryData(originKey, canonicalRecord);
    },
    onSettled: (_data, _error, _output, context) => {
      if (context) finishSave(queryClient, context.queryHash, context.saveOrder);
    },
  });

  const submit = form.handleSubmit(async (output) => {
    try {
      await mutation.mutateAsync(output);
    } catch (error) {
      // Preserve El Form's unsuccessful-submit state while marking this one
      // expected rejection for the native event wrapper below.
      mutationFailures.current.add(error);
      throw error;
    }
  });
  const handleSubmit: ReturnType<UseFormReturn<Input, Output>["handleSubmit"]> = async (event) => {
    event.preventDefault();
    if (isSubmitting.current) return;
    isSubmitting.current = true;
    // Store editable input before the schema's asynchronous parsing begins.
    submittedSnapshot.current = {
      values: latestValues.current,
      dirtyPaths: Object.keys(dirtyPaths.current),
    };
    try {
      await submit(event);
    } catch (error) {
      if (!mutationFailures.current.delete(error)) throw error;
    } finally {
      submittedSnapshot.current = undefined;
      isSubmitting.current = false;
    }
  };
  return <>{children({ form, query, mutation, handleSubmit })}</>;
}

/**
 * Binds a TanStack Query record to an El Form without giving up either
 * library's normal API. A new query key gets an isolated form instance.
 */
export function QueryForm<
  Input extends FormValues,
  Output,
  RecordType,
  ErrorType = Error,
  Key extends QueryKey = QueryKey,
>(props: QueryFormProps<Input, Output, RecordType, ErrorType, Key>): React.ReactNode {
  const queryClient = useQueryClient();
  const nativeQuery = props.query as QueryFormQuery<RecordType, ErrorType, Key> & {
    select?: unknown;
    queryKeyHashFn?: unknown;
  };
  if (nativeQuery.select !== undefined) {
    throw new Error("QueryForm does not support query.select. Return the full record and map it with toValues.");
  }
  if (nativeQuery.queryKeyHashFn !== undefined) {
    throw new Error("QueryForm does not support queryKeyHashFn. Configure key hashing on QueryClient instead.");
  }
  const query = useQuery(props.query);
  const queryKey = props.query.queryKey;
  const queryHash = queryClient.defaultQueryOptions(props.query).queryHash ?? JSON.stringify(queryKey);

  if (query.isError && query.data === undefined) {
    return props.renderError?.(query.error, () => void query.refetch()) ?? null;
  }

  // Placeholder data often belongs to the previous entity. Never seed it into
  // a new form where it could be submitted under the next query key.
  if (query.data === undefined || query.isPlaceholderData) return props.pending ?? null;

  return (
    <QueryFormBody
      key={queryHash}
      schema={props.schema}
      toValues={props.toValues}
      save={props.save}
      keepDirtyValues={props.keepDirtyValues}
      query={query as DefinedUseQueryResult<RecordType, ErrorType>}
      record={query.data}
      queryKey={queryKey}
      queryHash={queryHash}
    >
      {props.children}
    </QueryFormBody>
  );
}

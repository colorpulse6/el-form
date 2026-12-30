# El Form for TanStack Query

`QueryForm` edits one cached record. Give it TanStack Query v5 options, your form schema, a function that converts the record to editable values, and a mutation that returns the saved record. The submit handler sends the schema’s parsed output to the mutation. A background refresh can update untouched fields while the user edits.

```sh
npm install el-form-react-query @tanstack/react-query
```

It requires React 18 or 19 and TanStack Query v5.

The [integration guide](https://elform.dev/docs/guides/react-query) includes a reservation editor, error handling, and an example of editing a string and saving a number.

## Concurrent saves

`QueryForm` orders successful saves for each QueryClient cache record. When an editor is opened twice and the responses arrive out of order, an older successful response cannot replace a newer confirmed response. If the later save fails, an earlier successful response can still become the accepted cache value.

Pass the full cached record in `query` and map it in `toValues`. `query.select` and a per-query `queryKeyHashFn` are rejected at runtime, including when they arrive through a `queryOptions()` variable. Configure any shared key hashing on `QueryClient` instead.

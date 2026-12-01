---
"el-form-core": patch
"el-form-react-hooks": major
"el-form-react-components": major
"el-form-react": major
---

Infer editable input and parsed submission types from a Zod schema. All submit paths await the schema and pass its output to the callback. Forms that previously parsed their data again in the callback can remove that second parse. Additional async schema rules now block invalid submissions.

If you explicitly provided only the editable type for a transforming schema, remove that type argument to infer both sides, or supply `<z.input<typeof schema>, z.output<typeof schema>>` with `schema`. A form without a transforming schema can keep its single type argument.

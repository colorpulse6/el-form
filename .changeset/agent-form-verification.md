---
"el-form-mcp": minor
"el-form-react-components": minor
"el-form-react-hooks": patch
---

Generate a typed form with an application-provided submit callback and matching input JSON Schema. Check example data and get structured field errors through the MCP server. The scaffold now supports AutoForm themes and emits labelled custom controls. If you saved a previous scaffold, it continues to run as written. New scaffolds take an `onSubmit` prop.

Allow the native `tel` input type in AutoForm field configurations. Keep the numeric value zero visible in registered number controls. Add the optional native `noValidate` prop to AutoForm so a schema can supply field feedback on invalid email submissions. Ordinary validation failures appear in the form. Supply `onError` for application diagnostics.

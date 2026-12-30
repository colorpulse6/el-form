---
"el-form-mcp": minor
---

`el_form_scaffold_form` now accepts field rules and nested fields.

- Rules: `min`, `max` and `integer` for numbers, `minLength` and `maxLength` for text, `minItems` and `maxItems` for arrays.
- `object` fields group other fields, and `array` fields repeat a row of them. Both work with AutoForm and useForm, and the generated test fills in and submits them.

`el_form_explain_validation_error` now gives specific advice for Zod 3 and Zod 4 issues, such as the limit a number missed or the allowed values.

Generated optional fields keep their own message, such as "Enter a valid email", on early Zod 4 releases (4.0.0 and 4.0.5, for example). Those releases showed "Invalid input".

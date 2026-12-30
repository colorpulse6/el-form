---
"el-form-react-components": patch
---

AutoForm: a row added to an array now starts its checkboxes as `false`, so the form submits when the user leaves them unchecked. Object fields inside a new row also start in their nested shape, so a missing value is reported on its own field.

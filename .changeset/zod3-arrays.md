---
"el-form-core": patch
"el-form-react-components": patch
---

AutoForm no longer crashes on Zod 3 schemas that contain an array. The type lookup read an array's element schema as a type name and threw `startsWith is not a function`.

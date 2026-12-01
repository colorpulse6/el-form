---
"el-form-react-hooks": patch
---

Keep submission status accurate when asynchronous parses or save callbacks overlap. Each submit receives the output parsed from its own input. The newest attempt controls form errors and success state. Reset starts fresh submission and validation counters.

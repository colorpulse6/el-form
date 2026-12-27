---
"el-form-react-hooks": patch
---

Store a picked file immediately instead of after its image preview loads. Edits made while a preview loads are no longer lost, a submit includes the file, a newer selection is not replaced by an older one, and a file removed or reset during loading stays removed.

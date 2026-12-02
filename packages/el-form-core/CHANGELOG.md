# el-form-core

## 2.3.5

### Patch Changes

- 7fd3b5b: Infer editable input and parsed submission types from a Zod schema. All submit paths await the schema and pass its output to the callback. Forms that previously parsed their data again in the callback can remove that second parse. Additional async schema rules now block invalid submissions.

  If you explicitly provided only the editable type for a transforming schema, remove that type argument to infer both sides, or supply `<z.input<typeof schema>, z.output<typeof schema>>` with `schema`. A form without a transforming schema can keep its single type argument.

- 1968a60: Preserve schema input and parsed output types when `createValidatorFromSchema` is passed to `useForm`.

## 2.3.4

### Patch Changes

- a81288f: docs: add a Buy Me a Coffee support badge to each package README (shown on the npm page).

## 2.3.3

### Patch Changes

- ead0b7f: fix(AutoForm): generate fields with Zod 3.x

  AutoForm rendered **zero fields** when used with Zod 3.x — only the Submit/Reset
  buttons appeared. It read a ZodObject's shape from `getDef(schema).shape`, which in
  Zod 3 is `_def.shape`, a getter **function** (in Zod 4 the shape is already an
  object), so iterating it produced no keys. A new `getObjectShape` helper in
  `el-form-core` invokes the getter when needed and falls back to the public `.shape`,
  so AutoForm now generates fields across Zod 3 and Zod 4. (The regression dated to the
  dual Zod 3/4 introspection refactor; it was masked because the component tests resolve
  Zod 4.)

## 2.3.2

### Patch Changes

- 8b5350c: Fix file validators so File array inputs no longer throw in non-browser runtimes where `File` or `FileList` globals are unavailable, and ensure `clearFiles` clears file preview state.

## 2.3.1

### Patch Changes

- b218d15: Fix a debounce bug where a superseded validation's promise never resolved. When several
  debounced validations fired in quick succession (via `asyncDebounceMs` or
  `validationDebounceMs`), only the last one settled — any code awaiting a superseded call
  hung forever. Superseded (and explicitly-cleared) debounced validations now resolve
  immediately with a valid result, since a newer validation is already in flight. Internally,
  the four duplicated debounce code paths are unified into one helper. No API changes.

## 2.3.0

### Minor Changes

- cf5e3c0: Accessibility pass + validation debounce.

  - **Accessibility:** AutoForm-generated inputs and the standalone `TextField` / `TextareaField` / `SelectField` now wire `aria-invalid`, `aria-describedby` (linked to the error element), `aria-required`, and render field errors with `role="alert"` for screen-reader announcement.
  - **Focus-on-error:** `useForm` gains `shouldFocusError` (default `true`); after a failed submit, focus moves to the first invalid field. `register` now returns a `ref` (this is what makes `setFocus` work).
  - **Sync validation debounce:** new `validationDebounceMs` config debounces synchronous validation at both field and form level (default `0` = unchanged), symmetric with the existing `asyncDebounceMs`. The async debounce now has test coverage.
  - **Fix:** standalone field components (`TextField` etc.) now reflect validation errors on the first blur — previously they could lag one render behind because they read form state through the context getter; they now subscribe via `useField`.

  All additive and backward-compatible.

## 2.2.1

### Patch Changes

- 4228b0c: fix(ci): repair the release pipeline. `build:css` now runs the installed `@tailwindcss/cli` via `pnpm exec tailwindcss` instead of `pnpm dlx`, which fetched an ephemeral copy that failed to load the native `@tailwindcss/oxide` binary on CI. `el-form-core`'s `test` script now uses `vitest run` instead of bare `vitest` (watch mode), which hung the recursive release test step in non-interactive CI.

## 2.2.0

### Minor Changes

- 5104c53: feat: Add SchemaFormCase component with compile-time validation for discriminated unions

  ### New Features

  - **SchemaFormCase**: New component providing compile-time validation for discriminated union forms
  - **Enhanced FormSwitch**: Support for schema-based conditional rendering with type safety
  - **Comprehensive Documentation**: Complete API reference, usage guide, and migration path

  ### Improvements

  - **Type Safety**: Compile-time validation prevents invalid discriminator values
  - **Developer Experience**: Better autocomplete and error detection for discriminated unions
  - **Documentation**: Enhanced conditional rendering guide with comparison table and examples

  ### Bug Fixes

  - **TypeScript Errors**: Fixed Zod error property access (.errors → .issues) in validation utils
  - **Type Annotations**: Added explicit typing to resolve implicit 'any' type errors

  ### Migration

  - **FormCase → SchemaFormCase**: Step-by-step migration guide provided
  - **Backwards Compatible**: Existing FormCase usage continues to work
  - **FormProvider Required**: Clear documentation of FormProvider requirements for SchemaFormCase

## 2.1.0

### Minor Changes

- 1b3c306: feat: Dual compatibility with Zod v3 and v4

  - Core: zodHelpers now use version-agnostic introspection with `_zod.def`/`def`/`_def` fallbacks; unified error handling via `issues` array.
  - Core: schema detection accepts Zod 3 and 4 (safeParse + any def location).
  - React Components: AutoForm continues to rely solely on helpers; added an integration test for discriminated unions.
  - Monorepo: peerDependencies widened to `zod@^3.22.0 || ^4.0.0` across packages.
  - CI: new matrix workflow runs build/tests against Zod 3 and Zod 4.
  - Docs: Installation/Intro updated to mention Zod 3/4 support and recommendation for v4.

  No breaking changes for existing Zod 4 users. Existing schemas continue to work unchanged.

## 2.0.0

### Major Changes

- e886c1d: Migrate to Zod 4

  - Drop Zod 3 support; require `zod@^4.0.0`.
  - Internal introspection migrated to Zod 4 (`_zod.def` + robust fallbacks).
  - AutoForm uses helper-based checks; discriminated unions remain stable.
  - Docs and examples updated for Zod 4 enum options and error shape.

  ***

## 2.0.0 - 2025-08-12

### Breaking Changes

- Drop Zod 3 support; require `zod@^4.0.0`.
- Parsing helpers updated for Zod 4 error shape (use `error.issues` instead of `error.errors`).

### Internal

- New Zod 4 introspection helpers (`getDef`, `getTypeName`, `getEnumValues`, `getLiteralValue`, `getArrayElementType`, `getStringChecks`, `getDiscriminatedUnionInfo`).
- Helpers prioritize `_zod.def` (core/mini) with fallback to `.def`/`._def` (classic) for robustness.
- `isZodSchema` detection aligned to Zod 4.
- Added minimal Vitest covering discriminated union introspection.

### Migration

- Install Zod v4: `pnpm add zod@^4`. No API changes in `el-form-core` are required for typical usage.

## 1.4.0

### Minor Changes

- 2c16793: Add cross-package links and better guidance in README files

  - Added comparison table to help users choose the right package
  - Clear warnings about styling dependencies for AutoForm components
  - Direct users to el-form-react-hooks for custom styling needs
  - Added package ecosystem overview to all READMEs
  - Better onboarding to reduce confusion about package selection

## 1.3.0

### Minor Changes

- 67e6b74: feat: Add comprehensive file upload support

  - Add native file input support with zero configuration
  - Implement file validation system with preset validators (image, document, avatar, gallery)
  - Add Zod schema integration for file validation (z.instanceof(File))
  - Add file management methods (addFile, removeFile, clearFiles)
  - Add automatic file preview generation
  - Support single and multiple file inputs
  - Add file utilities (getFileInfo, getFilePreview)
  - Update documentation with file upload examples

# el-form-react

## 5.0.1

### Patch Changes

- Updated dependencies [f9c47b2]
  - el-form-react-hooks@4.0.1
  - el-form-react-components@5.0.1

## 5.0.0

### Major Changes

- 7fd3b5b: Infer editable input and parsed submission types from a Zod schema. All submit paths await the schema and pass its output to the callback. Forms that previously parsed their data again in the callback can remove that second parse. Additional async schema rules now block invalid submissions.

  If you explicitly provided only the editable type for a transforming schema, remove that type argument to infer both sides, or supply `<z.input<typeof schema>, z.output<typeof schema>>` with `schema`. A form without a transforming schema can keep its single type argument.

### Patch Changes

- 14c096d: Restore React 16.8+ compatibility for the core React packages while keeping modern optional packages on React 18+.
- Updated dependencies [3e671a6]
- Updated dependencies [6aef07c]
- Updated dependencies [65ec9b6]
- Updated dependencies [8bca06e]
- Updated dependencies [e082aa8]
- Updated dependencies [9118e41]
- Updated dependencies [40ed1da]
- Updated dependencies [72b9b13]
- Updated dependencies [7fd3b5b]
- Updated dependencies [9537cf9]
- Updated dependencies [14c096d]
- Updated dependencies [14c096d]
- Updated dependencies [8fa3e81]
- Updated dependencies [6b57c58]
- Updated dependencies [1968a60]
  - el-form-react-components@5.0.0
  - el-form-react-hooks@4.0.0
  - el-form-core@2.3.5

## 4.1.18

### Patch Changes

- a81288f: docs: add a Buy Me a Coffee support badge to each package README (shown on the npm page).
- Updated dependencies [a81288f]
  - el-form-core@2.3.4
  - el-form-react-hooks@3.16.1
  - el-form-react-components@4.8.1

## 4.1.17

### Patch Changes

- Updated dependencies [4df91e1]
- Updated dependencies [2bcd9ad]
  - el-form-react-components@4.8.0
  - el-form-react-hooks@3.16.0

## 4.1.16

### Patch Changes

- Updated dependencies [36c91fc]
  - el-form-react-hooks@3.15.2
  - el-form-react-components@4.7.4

## 4.1.15

### Patch Changes

- Updated dependencies [ead0b7f]
  - el-form-core@2.3.3
  - el-form-react-components@4.7.3
  - el-form-react-hooks@3.15.1

## 4.1.14

### Patch Changes

- Updated dependencies [9510048]
  - el-form-react-hooks@3.15.0
  - el-form-react-components@4.7.2

## 4.1.13

### Patch Changes

- Updated dependencies [305822c]
  - el-form-react-hooks@3.14.0
  - el-form-react-components@4.7.1

## 4.1.12

### Patch Changes

- Updated dependencies [5456a89]
  - el-form-react-hooks@3.13.0
  - el-form-react-components@4.7.0

## 4.1.11

### Patch Changes

- Updated dependencies [fc9cb8d]
  - el-form-react-hooks@3.12.0
  - el-form-react-components@4.6.1

## 4.1.10

### Patch Changes

- Updated dependencies [abfa7bb]
  - el-form-react-components@4.6.0

## 4.1.9

### Patch Changes

- Updated dependencies [cf2c970]
  - el-form-react-hooks@3.11.4
  - el-form-react-components@4.5.4

## 4.1.8

### Patch Changes

- Updated dependencies [66212ab]
  - el-form-react-hooks@3.11.3
  - el-form-react-components@4.5.3

## 4.1.7

### Patch Changes

- Updated dependencies [8b5350c]
  - el-form-core@2.3.2
  - el-form-react-hooks@3.11.2
  - el-form-react-components@4.5.2

## 4.1.6

### Patch Changes

- Updated dependencies [b218d15]
  - el-form-core@2.3.1
  - el-form-react-components@4.5.1
  - el-form-react-hooks@3.11.1

## 4.1.5

### Patch Changes

- Updated dependencies [cf5e3c0]
- Updated dependencies [1dc8bbe]
  - el-form-react-hooks@3.11.0
  - el-form-react-components@4.5.0
  - el-form-core@2.3.0

## 4.1.4

### Patch Changes

- Updated dependencies [084497c]
- Updated dependencies [4228b0c]
- Updated dependencies [084497c]
  - el-form-react-hooks@3.10.2
  - el-form-react-components@4.4.2
  - el-form-core@2.2.1

## 4.1.3

### Patch Changes

- Updated dependencies
  - el-form-react-hooks@3.10.1
  - el-form-react-components@4.4.1

## 4.1.2

### Patch Changes

- Updated dependencies [5104c53]
  - el-form-react-components@4.4.0
  - el-form-react-hooks@3.10.0
  - el-form-core@2.2.0

## 4.1.1

### Patch Changes

- Updated dependencies [7a59366]
  - el-form-react-components@4.3.0

## 4.1.0

### Minor Changes

- 1b3c306: feat: Dual compatibility with Zod v3 and v4

  - Core: zodHelpers now use version-agnostic introspection with `_zod.def`/`def`/`_def` fallbacks; unified error handling via `issues` array.
  - Core: schema detection accepts Zod 3 and 4 (safeParse + any def location).
  - React Components: AutoForm continues to rely solely on helpers; added an integration test for discriminated unions.
  - Monorepo: peerDependencies widened to `zod@^3.22.0 || ^4.0.0` across packages.
  - CI: new matrix workflow runs build/tests against Zod 3 and Zod 4.
  - Docs: Installation/Intro updated to mention Zod 3/4 support and recommendation for v4.

  No breaking changes for existing Zod 4 users. Existing schemas continue to work unchanged.

### Patch Changes

- Updated dependencies [1b3c306]
  - el-form-react-components@4.2.0
  - el-form-core@2.1.0
  - el-form-react-hooks@3.9.1

## 4.0.2

### Patch Changes

- Updated dependencies [30a9477]
  - el-form-react-components@4.1.0
  - el-form-react-hooks@3.9.0

## 4.0.1

### Patch Changes

- Updated dependencies [9892bd1]
  - el-form-react-hooks@3.8.0
  - el-form-react-components@4.0.1

## 4.0.0

### Major Changes

- e886c1d: Migrate to Zod 4

  - Drop Zod 3 support; require `zod@^4.0.0`.
  - Internal introspection migrated to Zod 4 (`_zod.def` + robust fallbacks).
  - AutoForm uses helper-based checks; discriminated unions remain stable.
  - Docs and examples updated for Zod 4 enum options and error shape.

  ***

### Patch Changes

- Updated dependencies [e886c1d]
  - el-form-core@2.0.0
  - el-form-react-components@4.0.0
  - el-form-react-hooks@3.7.0

## 4.0.0 - 2025-08-12

### Breaking Changes

- Peer dependency now requires `zod@^4.0.0`.

### Internal

- Re-exported packages updated to Zod 4 ecosystem.

## 3.4.3

### Patch Changes

- Updated dependencies [c61760c]
  - el-form-react-components@3.8.0

## 3.4.2

### Patch Changes

- Updated dependencies [0f44e06]
  - el-form-react-components@3.7.0
  - el-form-react-hooks@3.6.0

## 3.4.1

### Patch Changes

- Updated dependencies [5d34a7d]
  - el-form-react-components@3.6.0

## 3.4.0

### Minor Changes

- 2c16793: Add cross-package links and better guidance in README files

  - Added comparison table to help users choose the right package
  - Clear warnings about styling dependencies for AutoForm components
  - Direct users to el-form-react-hooks for custom styling needs
  - Added package ecosystem overview to all READMEs
  - Better onboarding to reduce confusion about package selection

### Patch Changes

- Updated dependencies [2c16793]
  - el-form-react-components@3.5.0
  - el-form-react-hooks@3.5.0
  - el-form-core@1.4.0

## 3.3.4

### Patch Changes

- Updated dependencies [2122008]
  - el-form-react-components@3.4.0

## 3.3.3

### Patch Changes

- Updated dependencies [67e6b74]
  - el-form-react-hooks@3.4.0
  - el-form-core@1.3.0
  - el-form-react-components@3.3.3

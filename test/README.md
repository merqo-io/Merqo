# test

## Purpose

Vitest test suite root: shared setup plus test files that aren't colocated
with their source (mirrored by name/path under `app/`, `components/`,
`contract/`, `db/`, `lib/`).

## Contents

- `setup.ts` — global Vitest setup (`vitest.config.ts`'s `setupFiles`):
  loads `@testing-library/jest-dom/vitest` matchers and raises
  `@testing-library/react`'s `waitFor`/`findBy*` default timeout
  (`asyncUtilTimeout`) to 10s, matching `testTimeout`, only in DOM (jsdom)
  test files, so node-environment files skip the import, and async assertions
  don't flake under CI's parallel load. It also stubs `ResizeObserver`,
  `hasPointerCapture` and `scrollIntoView` (absent in jsdom) so Radix
  Select and Switch controls can be driven in component tests.
- `closing-dialog.ts` — keeps a confirm dialog on screen while it closes (jsdom
  has no exit animation) and ends it, for tests of what staff see then.
- `app/` — tests for `src/app/**` pages/components not colocated with source.
- `components/` — tests for `src/components/**` components not colocated with source.
- `contract/` — cross-kit HTTP contract tests (e.g. QKit metrics API).
- `db/` — schema/migration/RLS-shape tests.
- `demo-scenes.test.ts`: demo recorder scene copy (no em dash, caption length), CLI args,
  filtergraph and loopback guards for `scripts/demo/`.
- `lib/` — tests for `src/lib/**` modules not colocated with source, plus
  `overview-fixtures.ts` (kit `overview` payloads shared by the overview tests).

## Parent

See the repo root [README.md](../README.md) for the full test layout.

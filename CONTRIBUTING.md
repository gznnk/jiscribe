> 🌐 日本語版: [CONTRIBUTING.ja.md](./CONTRIBUTING.ja.md)

# Contributing

Thanks for your interest in Jiscribe. This document covers what you need to get
a change merged.

## How contributions work

**Issues are welcome with no prior arrangement.** Bug reports, questions,
feature ideas, "this API is awkward to use" — these are the most useful thing
you can send, and there is no bar to clear before opening one.

**Pull requests are accepted by prior agreement only.** Open an issue first and
wait for a reply saying the change is wanted. A pull request that arrives
without that agreement will be closed with a link to this section, however good
the code is.

This is not a judgement on your patch. Jiscribe has a single maintainer, the
engine's design is still moving, and reviewing someone else's code — then
maintaining it afterwards — costs more than writing it. Settling the change in
an issue first means neither of us spends time on something that was never
going to be merged.

## Getting set up

```bash
pnpm install
pnpm dev:examples   # http://localhost:5174/
```

Node.js 22 and pnpm 11 are what CI uses. `npm` and `yarn` will not work — this
is a pnpm workspace and packages depend on each other through `workspace:*`.

## Before you open a pull request

The rest of this document assumes the change has already been agreed on in an
issue. Run these and make sure they all pass:

```bash
pnpm lint --fix
pnpm format
pnpm typecheck
pnpm dep:check
pnpm lint
```

Then, depending on what you touched:

- **Any package** — run its unit tests: `pnpm --filter @jiscribe/canvas test`
- **Behaviour or rendering** — run e2e from the suite that owns what you touched.
  Ten of the eleven real-runtime suites are Playwright: `packages/canvas/e2e/`
  (core), `plugins/<name>/e2e/` (that plugin alone) and
  `apps/canvas-examples/e2e/` (all eight plugins on one canvas). The eleventh is
  the VSCode extension's, below, which drives a real VSCode instead of a browser.
  - `packages/canvas/src/{gestures,controllers,rendering,states}` — select the
    related specs by keyword rather than running the suite in full:
    `pnpm --filter @jiscribe/canvas test:e2e specs/shapes/connector`
  - a plugin's shapes — run its whole suite, which is a handful of specs:
    `pnpm --filter @jiscribe/plugin-uml-shapes test:e2e`
  - plugin registration, toolbar composition or `svgDefs` —
    `pnpm --filter canvas-examples test:e2e`
- **The VSCode extension** — run its e2e suite as well:
  `pnpm --filter jiscribe test:e2e`. It builds the extension, then drives a
  real VSCode (both `1.85.0`, the `engines.vscode` minimum, and `stable`) through the
  suites in `apps/vscode-extension/e2e/`, which cover what only the live
  API can show: activation, which editor a canvas file lands in, diagnostics, and the
  document behaviour the self-write echo detection relies on. Through the
  Test-mode bridge the extension exposes (`activate` returns it only in
  `vscode.ExtensionMode.Test`), the suites also drive what the Webview would —
  posting a canvas commit and watching what the extension writes and sends back,
  and answering the render request a `.jis.png` / `.jis.svg` save waits for, which
  is what puts the image editor under test: its save, the fallback a save from a
  hidden tab takes, the repair of the image that leaves behind, and revert.
  The VSCode builds are
  downloaded into `apps/vscode-extension/.vscode-test/` on the first run, and a
  display is required — WSLg provides one, and a headless machine needs
  `xvfb-run -a` in front of the command. When `$XDG_RUNTIME_DIR` names a
  directory that does not exist, the run fails before launch and says so:
  `1.85.0` can only put its IPC socket there and dies with `EACCES` otherwise,
  where newer VSCode falls back to the temp directory. Prefix the command with
  `XDG_RUNTIME_DIR=$(mktemp -d)`
- **Shapes or AI-facing metadata** (a new shape, `ObjectFeatures`, `description`,
  `defaults`) — regenerate the AI assets with `pnpm generate:schema` and commit the
  result, or CI's `check:schema` will fail on the drift
- **Anything consumed by an app** — build it: `pnpm build:examples` or
  `pnpm build:vscode`

Tests come in two layers, and where a new one goes follows from which layer it
belongs to. Unit tests are vitest, co-located under `src/**/__tests__/`, run by
the package's `test` script, and part of the repository-wide `pnpm test`.
Anything that needs a real runtime — a browser, a VSCode — goes in an `e2e/`
directory at the package root, outside `src/` so the package's vitest never sees
it, behind a `test:e2e` script that picks whatever runner that runtime calls for;
list `e2e` in the package's `tsconfig.json` `include` so it is typechecked, and
leave it out of `pnpm test`. These two are a package's only test entry points
(variants such as `test:watch` or `test:e2e:ui` are fine, a third layer is not),
which is what lets `pnpm test` and `pnpm test:e2e` each mean one thing at the
repository root. Benchmarks are the one exception: they measure rather than
pass or fail, so they sit outside both layers behind a `bench` script (see
[09-testing](packages/canvas/docs/09-testing.md#benchmarks-vitest-bench)).

The full e2e suite is heavy; CI runs it on pull requests targeting `main`.

## Architecture rules the linter enforces

These are not style preferences — ESLint fails the build on them.

- **Plugins are external.** Code under `plugins/*/src` and `plugins/*/e2e` may import
  `@jiscribe/canvas-sdk` and its `/doc` and `/tools` entry points, which name
  what they pass on one by one. Importing `@jiscribe/canvas`, `@jiscribe/doc`
  or any `src/` path directly is rejected. `@jiscribe/canvas-sdk` is the single
  supported surface for shape authoring.
- **No deep imports into `@jiscribe/doc`.** Take it from the root, or the
  testing kit from `./testing`.
- **The document layer stays headless.** `packages/doc` — the document model,
  the plugin contract, the parser, the ops, the text metrics and the file I/O —
  and the equivalent layers in `canvas-sdk` and the plugins must not import
  `react`, `react-dom`, `@emotion/*`, `@jiscribe/canvas`, or the presentation /
  controller / state layers. This is what lets the document layer run in a
  VSCode extension host or a Node process.
- **Import through package roots.** `@jiscribe/geometry`, never
  `@jiscribe/geometry/src/...`.
- **No double casts in the Doc↔State boundary.** `as unknown as` is banned under
  `packages/canvas/src/states` and `packages/doc/src/{model,rules,validators,plugin,definitions,registries,parse}`; use
  `rebrand<T>()` instead.
- **A `WeakMap` is made in a `readCached*` file only.** `new WeakMap` anywhere else
  under a `src/` is rejected, tests and benchmarks aside; see
  [Caches](#caches).

## Reuse before you write

Geometry types and calculations belong in `@jiscribe/geometry` — `Point`,
`Rect`, `Frame`, `Ellipse`, `Transform`, `BoundingBox`, distance and rotation
helpers, affine transforms, intersection tests, degree/radian conversion, and
validators for all of them. Check `packages/geometry/src/` before adding a new
type or function anywhere else.

## Code style

- TypeScript strict mode; `@typescript-eslint/no-explicit-any` is an error
- Prettier decides formatting — tabs, double quotes, 80 columns. Run
  `pnpm format`
- `if` bodies always use braces (`curly: all`)

**Naming.** Prefer names that carry their meaning without context: `srcObj` over
`obj`, `clonedId` over `id`. Keep paired concepts symmetric (`src`/`cloned`,
`old`/`new`). Don't abbreviate into ambiguity, and don't repeat the type in the
name (`idRemap`, not `idMap`). Validators are named by return value: `is*` for
predicates returning `boolean`, `validate*` for functions returning
`SemanticDiagnostic[]`. Type guards take a parameter named `value`. A function
that reads a cache is named `readCached*` ([Caches](#caches)).

**Comments.** Write what the code cannot say: constraints, intent, non-obvious
reasons. Don't restate the code, justify the design, or compare alternatives. If
a document covers it, link to it in one line instead of summarising.

**JSDoc.** Public API — anything exported from a package's `index.ts` — documents
every parameter, even when there is only one; callers should not need to read
the implementation. Each `@param` must add something the name does not already
say: units, coordinate space, allowed range, default, edge behaviour (`NaN`,
`-0`, empty arrays, degenerate shapes), or which argument is the subject. Write
`@returns` only when the type alone is not enough. One JSDoc comment per
property — two properties sharing one comment means the editor shows nothing for
one of them. Verify any edge-case claim you write by actually evaluating it.

Comments in this repository are written in English. A few older files still
carry Japanese ones; leave them where they are, since translating a file is a
change of its own and does not belong inside an unrelated one.

### Caches

A call has to show that a cache may answer it, and a search for `readCached` has to
list the caches.

- A function that itself reads a cache is named `readCached*`: one kept at module
  scope, or in a field it writes on an argument that is not itself a cache
  (`DocSnapshot.doc`). One that fills such a cache from outside is named
  `write*Cache`.
- A `calc*` function never reads such a cache itself. It may call a `readCached*`
  one, and does not take the name over for it.
- A cache made with a `WeakMap` sits in its own file, named after the function that
  reads it. ESLint enforces this one; a cache in a plain `Map` it cannot tell from
  any other `Map`, so the name is yours to get right.
- The JSDoc says what has to be unchanged for the last answer to be handed back, and
  whether a write in place to the key goes unnoticed.

Not caches in this sense: state an object keeps for itself (a private field, a closure
its factory made); an argument whose whole purpose is to be the cache (`pointCache`,
a `VisibilityIndex`); what React memoises or a ref holds; and a single
value built on first use, such as a parser or a lookup table.

## Commits and pull requests

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
with an optional scope: `fix(canvas): ...`, `feat(vscode): ...`,
`refactor(geometry): ...`. Japanese and English subjects are both fine.

Target `main`. Link the issue the change was agreed on in, describe what changed
and why, and say which checks you ran.

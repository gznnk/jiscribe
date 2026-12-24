> 🌐 日本語版: [13-authoring-plugins.ja.md](./13-authoring-plugins.ja.md)

# Authoring Plugins

The practical side of [Plugin Architecture](./12-plugin-architecture.md): how a
shape package is laid out, what the authoring kit gives you, where a piece of code
belongs, and the wiring you must not forget.

Every package under `plugins/` is a worked example. `sticky-shape` is the
smallest complete one; `container-shapes` shows a type-specific selection control;
`uml-shapes` shows multiple text slots; `table-shape` shows part kinds of its own,
selection controls that take clicks, contributed commands, and a box measured
from the content rather than stored.

## Package layout

```
plugins/sticky-shape/
├── package.json
├── playwright.config.ts  the e2e suite's Playwright config
├── e2e/
│   ├── harness/          the page the specs drive — this plugin alone
│   └── specs/            the Playwright specs
└── src/
    ├── index.ts          public exports (plugin, stencil category, anything a host needs)
    ├── plugin.ts         the CanvasPlugin declaration
    ├── doc.ts            the CanvasDocPlugin declaration — headless entry
    ├── definition.ts     the ObjectTypeDefinition (UI half)
    ├── schema/           Doc type, defaults, features, doc validator
    ├── state/            State type, mapper, state validator
    ├── presentation/     the React component and its <defs>
    ├── stencil/          palette icon and stencil entries
    ├── menu/             custom ObjectMenu items, if any
    ├── propertyPanel/    custom properties-sidebar rows, if any
    └── __tests__/        the parse-check suite
```

The two entry points are declared in `package.json`:

```json
{
	"exports": {
		".": "./src/index.ts",
		"./doc": "./src/doc.ts"
	}
}
```

Dependencies follow the same pattern in every plugin: `@jiscribe/canvas` and
`@jiscribe/canvas-sdk` (plus `react` and `@emotion/*`) are declared as
**`peerDependencies` and `devDependencies` both** — peer so a consumer supplies one
copy, dev so the package builds and tests on its own. Anything a plugin genuinely
bundles (`@jiscribe/geometry`, `@jiscribe/basic-validators`) goes in `dependencies`.
The e2e suite adds `@playwright/test` and `vite` to `devDependencies`.

The headless half is written first, because the UI half takes it as input:

```ts
// src/doc.ts
import type {
	CanvasDocPlugin,
	ObjectDocDefinition,
} from "@jiscribe/canvas-sdk/doc";
import {
	calcFullBoxTextRegion,
	createFrameObjectDoc,
} from "@jiscribe/canvas-sdk/doc";

import { STICKY_DOC_DEFAULTS, StickyFeatures } from "./schema/StickyDoc";

export const stickyDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: StickyFeatures,
	defaults: STICKY_DOC_DEFAULTS,
	textRegion: calcFullBoxTextRegion,
	description: "Sticky note annotation.",
	summary: "sticky note (no stroke or `rx`)",
	supportsBounds: false, // click-placed only, no bounds drawing
});

export const stickyDocPlugin: CanvasDocPlugin = {
	id: "sticky-shape",
	objects: { sticky: stickyDocDefinition },
};
```

A shape whose silhouette is not its box declares `outline` here too (and
`anchorRegion` where its edge anchors should center on part of it): connector
ends land on it, and an automatic layout keeps its edge anchors where it
reaches. The UI definition inherits both from `doc` and has no field of its own
for them.

A shape with connect points of its own names them in `extraConnectPointIds`. Where
several are one place met from different sides (a table row, from the left and from
the right), it says so in `layoutConnectPlaces`, with how far along its side each
sits: an automatic layout keeps a connector's end on its place and chooses the side,
while an end on a point in no place stays where it is.

```ts
// src/definition.ts
import type { ObjectTypeDefinition } from "@jiscribe/canvas-sdk";
import { createFrameObjectDefinition } from "@jiscribe/canvas-sdk";
// plus this package's own parts from ./doc, ./presentation, ./stencil …

export const stickyDefinition: ObjectTypeDefinition<StickyDoc, StickyState> =
	createFrameObjectDefinition<StickyDoc, StickyState>({
		doc: stickyDocDefinition,
		component: Sticky,
		svgDefs: StickyDefs,
		stencils: StickyStencils,
		menu: [/* … */],
	});
```

```ts
// src/plugin.ts
import type { CanvasPlugin } from "@jiscribe/canvas-sdk";

import { stickyDefinition } from "./definition";

export const stickyPlugin: CanvasPlugin = {
	id: "sticky-shape",
	objects: { sticky: stickyDefinition },
};
```

## Where a piece of code belongs

Three layers, with a test for each.

| Layer                        | Holds                                                                                       | The test                                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/canvas`            | `createFrame*` family, the `ObjectTypeDefinition` contract, registries                      | **Touches engine internals** — the state model, registries, theme, internal validator vocabulary. Add conservatively |
| `packages/canvas-sdk`        | Authoring helpers, plugin-only parts, the canvas and doc names plugins may use              | **Writable with the canvas public API alone.** Promote once the same shape appears in two plugins                    |
| a plugin's `<layer>/shared/` | Family-specific bases (pictogram in `general-shapes`, group markers in `annotation-shapes`) | **Vocabulary of that shape family only.** Move to the SDK once another family starts using it                        |

Two things pull a helper back into `packages/canvas` even when it looks like SDK
material: dependence on a non-public context (the theme context) or on internal
validator vocabulary. Those stay in canvas and the SDK re-exports them, because
physically moving them would widen the canvas public surface instead of narrowing it.

## What the authoring kit gives you

`@jiscribe/canvas-sdk` re-exports, name by name, the parts of `@jiscribe/canvas` a
plugin may use (and `/doc` those of `@jiscribe/doc`); a plugin reaches neither
package past it. When a plugin needs a name the kit does not pass on yet, add it to
the list in `src/index.ts` or `src/doc.ts`. On top of that it adds, among others, the following (the
exports of `index.ts` / `doc.ts` / `testing.ts` under `packages/canvas-sdk/src/` are
the full list):

| Export                                                                                                            | Replaces                                                                                                 |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `createFrameObjectDoc` (`/doc`)                                                                                   | the per-shape factory and doc-validator files                                                            |
| `createFrameObjectDefinition`                                                                                     | the per-shape mapper and state-validator files                                                           |
| `createTypeStencils` / `createStencilIcon`                                                                        | the stencil array and the `<svg>` wrapper every palette icon repeats                                     |
| `createInsetTextRegion`                                                                                           | a hand-written `calc*TextRegion` when the region is a fixed ratio inset                                  |
| `ShapeBodyPath` / `ShapeBodyPolygon`                                                                              | the styled silhouette every frame shape draws (stroked, filled, grabbable)                               |
| `calcRoundedRectOutline` / `centeredPolygonOutline` (also `/doc`) / `formatPolygonPoints`                         | hand-rolled outline maths                                                                                |
| `BelowLabelHitArea` / `calcLabelBoxSize`                                                                          | the grab area of a `features.text: "label"` caption, and the size of one a `"label"` shape places itself |
| `createParseCheckSuite` (`/testing`)                                                                              | the parse-check test every shape package writes                                                          |
| `createIconSetCatalog` (`/doc`) / `createIconSetObject` / `createIconSetStencilCategory` / `./icon-set-generator` | the name lookup, the shape, the presets and the generator of an icon set                                 |

A shape whose drawing fills its box declares `features.text: "label"`, and its
text hangs under the box as a caption sized from the text itself. The core places it
— its text slot region, its visual bounds and the box painted behind it in the
shape's `labelFill` all come from `calcLabelTextRegion` (`@jiscribe/doc`), measured
with the type's own text defaults — so such a type declares no `textRegion` on its
doc definition (refused by the parser and at registration), and leaves the UI
definition's `textRegion` and `visualBounds` out. Spread `LABEL_TEXT_STYLE_DEFAULTS`
(`@jiscribe/doc`) into its doc defaults, and place `BelowLabelHitArea` inside the
shape's own `data-kind="object"` group so the caption can be grabbed. A caption
placed anywhere else — beyond a group marker's tip — is still a `"label"` type: its UI definition passes `textRegion` and
`visualBounds` together (sized with `calcLabelBoxSize`, handed the type's own text
defaults where they are not `LABEL_TEXT_STYLE_DEFAULTS`), and the core registers
them in place of its own; one without the other, or a `"textSlot"` part kind
placing nothing, is refused at registration. Such a shape draws its own grab area
over the caption. A component written
without `createFrameObject` draws `LabelTextFill` (`@jiscribe/canvas`; name it in the kit's list when a plugin first needs it) itself, ahead of the caption's
text, as it draws the text, and passes it the shape's id as `ownerId` (required), under
which an `"auto"` caption finds the frames it lies on. The default menus offer the caption's background under
the `label-style` section; a type stating its own `menu` puts
`{ type: "labelBackgroundColor" }` there too, so the item survives a selection
mixing it with another label type.

A shape titling itself inside its own box, over its own fill — an AWS group's
title beside its corner badge — declares `features.text: "innerLabel"`. It is the
same caption with no default place and no `labelFill`: its UI definition always
passes `textRegion` and `visualBounds` (refused at registration otherwise), no box
is painted behind it, and the default menus offer no background for it.

A frame that other shapes sit on (container, awsGroup) declares `labelBackdrop` on its UI
definition, so an `"auto"` label lying on it — a caption's `labelFill`, a connector label's
`fill` — is painted on its fill rather than standing out in the page's color: each region
holding the center of the label's box paints the whole box. It returns
the regions the frame paints, bottom first, each a rect in the shape's local coordinates
with a resolved color and an opacity (`ObjectLabelBackdropRegion`); the second argument is
the body fill the core resolved the way `createFrameObject` draws it (`fillColor`, `"auto"`
already the theme surface, and `fillAlpha`), so the type repeats none of its defaults.
A region painting nothing (a transparent color, opacity 0) is dropped. Only a type
declaring it counts: a filled rectangle is no backdrop. It is read whenever the drawing
changes, on every frame of a drag that moves or reshapes something, so keep it cheap.

A type whose slots are laid out against each other (a table's cells, a record's
compartments) declares the `"textSlot"` part kind itself, with
`createTextSlotPartKindDefinition({ regions })` in `partKinds`: one call answering
every slot's region, which the renderer makes once per render. A kind takes
`region` or `regions`, not both (see
[Plugin Architecture](./12-plugin-architecture.md)).

Content laid out that way is invisible to `diagnoseDoc`, which measures with the
shared typesetting. To have it reported when the box is too small, declare
`diagnoseOverflow` (`ObjectDocOverflowDiagnoser`) on the doc definition: a
function of the doc returning one English line per overflow — what is short, by
how many pixels, and how to fix it — which `diagnoseDoc` turns into an error on
the object. The record does this for its compartments.

On the canvas side, `measure.textSlot` measures a slot as plain text by
default. A type that draws its body as HTML of its own (`features.text:
"source"`, as Markdown does) declares `textMeasurer` on its definition, usually a call to
`measureTextOverlayContent` with the very frame props and body its overlay draws
— share one helper between the two so the measured box is the drawn one. The
markdown plugin is the example (`measureMarkdownText`).

A shape that hand-draws instead of going through `createFrameObject` has to redo
what that helper resolved (the sticky is the example). Colors above all: resolve
them with `resolveAutoColor(fill, "surface")` and **apply the result through CSS,
not the SVG `fill` attribute** — `"auto"` resolves to a `var(--jiscribe-*)` token
that presentation attributes do not evaluate, so an attribute leaves the shape
painted black (#38 / #206).

A type's properties-sidebar sections are declared as `propertyPanel`, and a row of its own is a `{ type: "custom"; id; component }` item built from the sidebar widgets the kit re-exports (`PropertyRow` and friends). A section that has nothing to say for a given selection carries `isShown`, which takes its heading away with its rows — see doc 12 for both.

`./testing` is a separate entry so vitest never reaches a runtime bundle.

## Offering AI tools for your shapes

The generic tools (`set_texts`, `set_extra_props`, …) cannot express an edit that
only makes sense for one type — inserting a table row, say. A plugin offers those
as tools of its own: each acts on the one object the call names by `id` and either
rebuilds it (`apply`) or reads it (`read`). Write them against
`@jiscribe/canvas-sdk/tools`, export them from a headless `./tools` entry
(`src/tools.ts`). Write the argument schemas as a zod raw shape (the properties,
not a `z.object`); the host puts it into its declarations as it is, the MCP SDK
declaring tools from zod alone. zod is a peer of the contract, so the plugin and
the host share one copy: add `zod` at the catalog version (`catalog:`) to the
plugin's `peerDependencies` and `devDependencies`.

The contract itself lives in `@jiscribe/ai-tools-sdk`, which
`@jiscribe/canvas-sdk/tools` re-exports. A plugin does not import the former
directly (ESLint rejects it), but canvas-sdk takes it as a peer, so a plugin with a
`./tools` entry adds `@jiscribe/ai-tools-sdk` to its `peerDependencies` and
`devDependencies`.

```ts
// src/tools.ts
import {
	type AiToolPlugin,
	defineObjectAiTool,
} from "@jiscribe/canvas-sdk/tools";
import { z } from "zod";

export const tableAiToolPlugin: AiToolPlugin = {
	id: "table-shape",
	tools: [
		defineObjectAiTool({
			name: "table_insert_tracks", // <type>_<verb>, unique across every tool
			description: "Insert rows or columns into a table.",
			objectType: "table",
			inputSchema: { axis: z.enum(["row", "column"]), at: z.number().int() },
			apply: (table: TableDoc, { axis, at }) => ({
				doc: insertTracks(table, axis, at), // a new object; never mutate `table`
				text: `inserted a ${axis} at ${at}`,
			}),
		}),
	],
};
```

The host adds `id` to the schema, refuses an object of another type, and checks
what `apply` returns against the type's `validateDoc` and the names it holds before
anything is written, so a result the parser would refuse or drop fails the call
and leaves the document alone. Throw an `Error` to refuse a call; its message is
what the AI reads. A `read` tool never writes the document back. A tool name that
repeats a built-in tool or another plugin's tool throws when the host builds its
tool set.

A tool that styles text slots of its own spreads `textSlotStyleSchema` into its
`inputSchema` rather than writing the typography out again: it is the vocabulary
the built-in `set_style` declares, descriptions included. Its `fontWeight` accepts
`"400"` / `"700"`, so pass the value through `canonicalizeFontWeight` before
writing it (the document keeps `"normal"` / `"bold"`). Both come from
`@jiscribe/canvas-sdk/tools`; the table's `table_set_cell_style` is the example.

A tool that decorates part of a text of its own does the same with what the
built-in `set_text_styles` declares: `textMatchSchema` (`match` / `occurrence`,
the stretch named by its characters) and `inlineTextStyleSchema` (the typography
a run carries on its own). `styleRichTextMatches` from `@jiscribe/doc` finds and
styles the stretch, the same function behind `set_text_styles`, and reports what
it could not find for the tool to word. The table's `table_set_text_style` is
the example.

## Giving the package an e2e suite

Every plugin owns a Playwright suite driving **a harness that holds that plugin alone**.
Passing under a solo load is the evidence that the package leans on no other plugin. How
the shipped set behaves together is not this suite's business — the suite in
`apps/canvas-examples/e2e/` owns that. The machinery is canvas's e2e kit ([Testing](./09-testing.md)), reached
through `@jiscribe/canvas-sdk/testing/*`; `plugins/annotation-shapes/` is the worked example
for everything below.

Two scripts and two dependencies in `package.json`:

```json
{
	"scripts": {
		"dev:harness": "vite e2e/harness --configLoader runner",
		"test:e2e": "playwright test"
	},
	"devDependencies": {
		"@playwright/test": "<same version as packages/canvas>",
		"vite": "catalog:"
	}
}
```

`@playwright/test` is not in the catalog, so match the version the existing plugins and
`packages/canvas` declare in their `package.json`.

`--configLoader runner` is not optional. Under vite's default `bundle` loader the bare
specifier in the harness config is left external, so node loads
`@jiscribe/canvas-sdk/testing/vite-config` itself and has to read raw TypeScript; the runner
loader puts the config through vite's own pipeline instead. (canvas's harness imports the
kit relatively and so does without the flag.)

`tsconfig.json` — the two new roots need type-checking as well:

```json
{
	"include": ["src", "e2e", "playwright.config.ts"]
}
```

`playwright.config.ts` at the package root. `testDir` and the harness command are the only
suite-specific parts; the kit picks a free port per run and hands it over, so the command
must pin exactly that port:

```ts
import { createCanvasPlaywrightConfig } from "@jiscribe/canvas-sdk/testing/playwright-config";

export default createCanvasPlaywrightConfig({
	testDir: "./e2e/specs",
	harnessCommand: (port) => `pnpm dev:harness --port ${port} --strictPort`,
});
```

`e2e/harness/vite.config.ts`:

```ts
import { createPluginHarnessViteConfig } from "@jiscribe/canvas-sdk/testing/vite-config";

export default createPluginHarnessViteConfig();
```

`e2e/harness/index.html` — a `#root` element and the entry module are all
`mountPluginHarness` asks for:

```html
<!doctype html>
<html lang="ja">
	<head>
		<meta charset="UTF-8" />
		<meta name="viewport" content="width=device-width, initial-scale=1.0" />
		<title>Canvas E2E Harness</title>
	</head>
	<body>
		<div id="root"></div>
		<script type="module" src="/main.tsx"></script>
	</body>
</html>
```

`e2e/harness/main.tsx`:

```tsx
import { mountPluginHarness } from "@jiscribe/canvas-sdk/testing/harness";
import {
	annotationPlugin,
	annotationStencilCategory,
} from "@jiscribe/plugin-annotation-shapes";

// This package's shapes only, so a spec failing here is this package's own fault.
mountPluginHarness({
	plugins: [annotationPlugin],
	toolbarItems: [
		{ type: "stencilPreset", presetId: "rect" },
		{ type: "stencilCategory", category: annotationStencilCategory },
	],
});
```

Two things that file has to get right:

- **Load the plugin by its own package name**, not through `../../src`. That is the route an
  external author has, and taking it is what proves the package's `exports` suffice on their
  own.
- **Keep `toolbarItems` down to what the specs draw** — this plugin's pinned presets or its
  category (as a `{ type: "stencilCategory", category }` item), plus
  `{ type: "stencilPreset", presetId: "rect" }` only when a spec draws a core rectangle
  (`drawShape("Rectangle", …)`). The items are the bar's shape tools only: the kit
  (`packages/canvas/e2e/kit/mountPluginHarness.tsx`) puts the shape library toggle and a
  divider before them and appends the rest of core's sections after them (undo / redo,
  zoom, the properties toggle, the switch for both sidebars and so on), so the page keeps
  those without naming them. The toggle and its divider survive only when
  `stencilLibrarySections` is passed; without it they are dropped at resolution, so the
  example above shows no toggle. A plugin's presets and categories are absent from the
  canvas defaults, so without items the specs cannot reach them at all. The page shows no
  stencil bar unless it passes `stencilBarPresetIds`, so a preset named in
  `toolbarItems` is never pinned twice; a page may put its presets there instead, which is
  where `selectors.toolButton` / `shapeItem` find them too.

Specs take everything from the spec entry:

```ts
import { test, expect, selectors } from "@jiscribe/canvas-sdk/testing/e2e";
import type { CanvasDriver } from "@jiscribe/canvas-sdk/testing/e2e";
```

Run the suite with `pnpm --filter @jiscribe/plugin-annotation-shapes test:e2e`, or start the
harness alone with `dev:harness` to look at it by eye. `vitest.config.ts` includes
`src/**/__tests__/` only, so the Playwright specs stay out of `pnpm test`.

## Boundaries the linter enforces

`eslint.config.js` fails the build on all of these.

- Nothing under a plugin's `src/` or `e2e/` may import `@jiscribe/canvas` or
  `@jiscribe/doc`. Use `@jiscribe/canvas-sdk`, or `@jiscribe/canvas-sdk/doc` for
  the headless side.
- A plugin's `src/schema/`, `src/doc.ts` and `src/tools.ts` (or `src/tools/`) are
  headless. Of the canvas and doc entries they may use
  `@jiscribe/canvas-sdk/doc` (`/tools`) only — not
  the UI entries, not `react` / `react-dom` / `@emotion/*`, and not the package's
  own UI-side layers (`presentation/`, `state/`, `menu/` and the rest;
  `eslint.config.js` has the list).
- **Import through package roots.** `@jiscribe/geometry`, never
  `@jiscribe/geometry/src/...`.
- `packages/canvas-sdk`, like a plugin, sees only the canvas public entries — never
  canvas's `src/`. It is allowed more of them than a plugin, though:
  `@jiscribe/canvas`, `@jiscribe/canvas/testing*` and `@jiscribe/doc` are open to
  it, since re-exporting them is the SDK's job.

Reuse `@jiscribe/geometry` before writing geometry of your own — it already has the
types, distance and rotation helpers, affine transforms, intersection tests, shape
conversions and their validators.

## Moving a shape out of the engine

The playbook for moving a built-in shape into a plugin.

1. **Audit what the shape uses from the engine.** If everything is already exported,
   no API change is needed. If not, export the missing pieces from canvas's or
   doc's `index.ts` and name them in the SDK's `src/index.ts` / `src/doc.ts` first,
   in their own commit.
2. **Move the files before editing them**, so git records renames. The target
   layout is one folder per shape: `schema/<id>/`, `state/<id>/`,
   `presentation/<Pascal>/`.
3. **Remove it from the engine**: take out every place that names the type. The main
   ones are below; grep `packages/doc/src` and `packages/canvas/src` for the type name
   to catch the rest.
   - the `ObjectTypes` union (`packages/doc/src/model/objects/types/ObjectType.ts`)
   - the headless `builtinObjectDocDefinitions` (`packages/doc/src/definitions/builtin/builtinObjectDocDefinitions.ts`)
   - the UI `BUILTIN_OBJECT_DEFINITIONS` (`packages/canvas/src/controllers/registries/applyObjectDefinition.ts`)
   - the places naming its preset: `DEFAULT_STENCIL_BAR_PRESET_IDS` (`packages/canvas/src/controllers/ui/menu/StencilBar/stencilBarPresets.ts`, which `DEFAULT_TOOLBAR_TOOLS_SECTION` is built from) and `basicStencilCategory`'s `presetIds` (`packages/canvas/src/controllers/ui/objects/StencilCategory.ts`)
4. **Handle the fallout in the engine's own tests.** Engine tests that used the shape
   as a representative — "a shape with an outline", "a click-placed shape" — lose
   their subject. Declare a minimal type in the test instead of reaching for another
   built-in; `controllers/__tests__/support/clickPlacedPlugin.ts` is the precedent, and
   `e2e/plugins/specShapesPlugin.tsx` is the same idea for the e2e specs.
5. **Move the shape's e2e specs into the plugin's own suite** (above). The engine's suite
   keeps only what it can still drive with core types and the stand-in plugin.
6. **Wire every host** (below).
7. **Verify** (below).

Toolbar placement is a separate decision from packaging: a category
(`containerStencilCategory`, `annotationStencilCategory`), typed `StencilCategory`,
is owned by the plugin and composed by the host. One declaration serves two
places — `stencilLibrary.sections`, where it becomes a section of the shape
library sidebar, and optionally `toolbar.sections`, where wrapped as
`{ type: "stencilCategory", category }` it becomes a category flyout on the bar. The standard set files every plugin category as a sidebar
section in `standardStencilLibrarySections` (`packages/standard-shapes`) and pins
only presets, on the stencil bar (`standardStencilBarPresetIds`). Plugin
categories are not part of `DEFAULT_TOOLBAR_SECTIONS`, so a host that uses the
default bar unchanged and declares no library finds the shape only in the
default library, among every other registered preset, until it adds the
category.

A category with more presets than it can list (an icon set with hundreds of
glyphs) lists a curated few in `presetIds`, registers every preset as a stencil all
the same, and declares `search` (`StencilCategorySearch`): a function answering a
sidebar query with registered preset ids in rank order, cut to the category's own
cap, plus `matchCount` before the cut. The sidebar shows those after the label
matches of the listed presets, drops ids already shown or not registered, adds a
line when anything was cut, and while not searching points to the search from under
the section. The toolbar flyout ignores `search` and shows `presetIds` only.

To let people browse the rest as well, declare `browseGroups`
(`StencilCategoryBrowseGroup[]`): the whole category in sections, each an `id` unique
within the category, a `label` and its `presetIds` in display order. The section
then shows "Show all" under its grid instead of the pointer to the search, and it
opens a view of that category alone: its groups as collapsible sections (the
first non-empty one open, each drawn in batches as the list scrolls) and the
search box narrowed to the category, answered by `search` when the category
declares one and by a label match over the groups otherwise. Unregistered ids
are dropped and a group left empty is not shown; a repeated group id, or a
preset id repeated within a group, throws. The toolbar flyout ignores
`browseGroups` too. `awsStencilCategory` and `lucideIconStencilCategory` declare
both; for a set built on canvas-sdk's icon-set kit, `createIconSetStencilCategory`
derives both from the set's catalog.

## Wiring checklist

**The headless `./doc` side is the one that gets forgotten.** Work through every
list mechanically.

For every type you add:

- [ ] `packages/doc-schema/generator/src/manifest.ts` (add the type name to `CANONICAL_TYPE_ORDER`, the order of the schema and AI docs; generation fails on a missing or a leftover entry)

When a new plugin package joins the shipped set, wire both halves as well.

UI plugin (`somePlugin`):

- [ ] `packages/standard-shapes/src/index.ts` (`standardPlugins`, and `standardStencilLibrarySections`, which puts the shapes in the sidebar; the VSCode extension, the MCP viewer and the CLI preview all take the set from there)
- [ ] `apps/canvas-examples/src/examples/plugins.tsx` (`plugins` and `stencilLibrarySections`)
- [ ] `apps/canvas-examples/e2e/harness/main.tsx` (`plugins` and `stencilLibrarySections`)

Headless doc plugin (`someDocPlugin`):

- [ ] `packages/standard-shapes/src/doc.ts` (`standardDocPlugins`; the VSCode extension's diagnostics, schema generation, the MCP server and `doc-tools` all take the set from there)

AI tools (`someAiToolPlugin`), when the plugin offers any:

- [ ] `packages/standard-shapes/src/tools.ts` (`standardAiToolPlugins`; the MCP server takes the set from there)

Only `packages/standard-shapes` and `apps/canvas-examples` take the plugin as a
`package.json` dependency; the other hosts (the VSCode extension, MCP, the CLI) depend
on `@jiscribe/standard-shapes` alone and stay untouched. `packages/canvas` is
deliberately not on the list: it depends on no shipped plugin, and adding one would
bring back the `canvas → plugins → canvas-sdk → canvas` cycle.

> **What an unwired host does:** parsing does not fail. The result is still
> `kind: "ok"` and the objects of that type are **silently dropped** from `root`
> (with a warning). It is easy to miss in testing, which is why the list above is
> worked through mechanically rather than by inspection. The behaviour is pinned by
> every plugin's parse-check suite (`createParseCheckSuite`; e.g.
> `plugins/sticky-shape/src/__tests__/stickyParseCheck.test.ts`).

Downstream products that embed the canvas have their own wiring; adding a shape to
the shipped set means updating them as well.

## Verification

```bash
pnpm lint --fix && pnpm format && pnpm typecheck && pnpm dep:check && pnpm lint
pnpm test
pnpm generate:schema   # regenerates packages/doc-schema/assets — commit the diff
pnpm build:examples && pnpm build:vscode
pnpm --filter @jiscribe/plugin-<name> test:e2e             # the shape's own suite, in full
pnpm --filter @jiscribe/canvas test:e2e specs/smoke specs/shapes/draw
pnpm --filter canvas-examples test:e2e                     # plugin coexistence
```

When a shape is _moved_ rather than added, `pnpm generate:schema` producing **no diff**
is the evidence that the doc definition came across faithfully. When a shape is
added, the diff is the new schema and it must be committed — CI's `check:schema` fails
on drift.

> 🌐 日本語版: [README.ja.md](./README.ja.md)

# @jiscribe/doc

The document model of a jiscribe canvas: the persisted `CanvasDoc` and its object
types, the parser that turns a text into one, and the ops that build and rework one
programmatically. Headless throughout — nothing here imports react / @emotion or the
canvas rendering, control and state layers, so a Node host (the VSCode extension's
DiagnosticProvider, the MCP server, `@jiscribe/doc-tools` and the CLI) takes the doc
model without the UI coming with it.

## Entry points

| Entry                   | Description                                                                                                                                                                                                                                            |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@jiscribe/doc`         | Doc types, `createCanvasParser`, `createDocOps`, `builtinObjectDocDefinitions`, the parts a type is built from (doc factories, doc validators, text metrics), and `.jis.png` / `.jis.svg` source embedding and extraction. There are no deeper entries |
| `@jiscribe/doc/testing` | Test-only helpers, not part of the runtime API. A shape plugin's parse-check suite reaches them through `@jiscribe/canvas-sdk/testing`                                                                                                                 |

## Directory structure

Listed from the bottom up: a folder's code imports only from the ones above it in this table (tests may reach further down). ESLint holds the order (`docLayerFences` in the root `eslint.config.js`).

| Directory      | Description                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model/`       | The persisted data structures: types, vocabulary, defaults. Depends on nothing else here — see below                                                                                                                                                                                                                                                                                                             |
| `plugin/`      | The doc-side plugin contract, types only: `ObjectDocDefinition` (one type's validator + features + factory) and the types its parts take (`ObjectDocValidator`, `ObjectFactory`, `ObjectDocBounds`, …), `CanvasDocPlugin`                                                                                                                                                                                        |
| `rules/`       | The calculations the canvas and the headless side both run and have to get the same answer from: text measurement and layout, connector ends and paths, arrowheads, stacking order, rounding, style fallbacks — see below                                                                                                                                                                                        |
| `validators/`  | The checks anyone runs on a value of the model: one value (`fields/`), one field group (`fieldGroups/`), the document as a whole (`canvas/`) — see below                                                                                                                                                                                                                                                         |
| `definitions/` | What a type is defined with: the built-in types' factories and validators and the table that lists them (`builtin/`), the builders a built-in or plugin type is assembled from, and `resolveDocDefinitions`, which merges a preset set with the plugins' into the one map the parser and the ops build from — see below                                                                                          |
| `registries/`  | The tables those definitions are collected into and looked up by type: the doc validators, the factories, the style defaults                                                                                                                                                                                                                                                                                     |
| `parse/`       | `createCanvasParser` and the staged validation it runs (`checkNestingDepth` → `migrate/migrateDoc` → `stripUnknownContent` → `checkStructure` → the registry's per-type validation and `validateDocKeys` → `checkSemantics` → removal of the unknown keys reported → `settleGroupTree`), each stage reading a `canvas`'s nested document too; `checkNestedDoc` runs the same stages on one nested document alone |
| `ops/`         | `createDocOps` — programmatic building and reworking of a doc (see `ops/README.md`)                                                                                                                                                                                                                                                                                                                              |
| `file/`        | `.jis.png` / `.jis.svg` source embedding and extraction. Beside the stack rather than on top of it: it imports `model/` alone, and nothing below `parse/` imports it                                                                                                                                                                                                                                             |

The counterpart of `plugin/` on the canvas side is its own `plugin/` folder, which
holds the presentation contract (`ObjectTypeDefinition`); a UI definition is
structurally a doc definition.

## model/

This directory holds the persisted data structures: the types, the vocabulary they are
written in, and the defaults. It imports nothing from the other folders.
It leverages TypeScript's type system to automatically compose object types based on feature flags (`ObjectFeatures`).

**Note:** Branded Types are used to distinguish Doc types from State types. This prevents direct mutual assignment and forces conversion through explicit mapper functions (`@jiscribe/canvas`, `states/objects/**/XxxMapper.ts`).

| Directory             | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `canvas/`             | Defines the root structure of the entire canvas (`CanvasDoc`).                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `objects/`            | Individual object types, classified into `base` (field groups shared across types), `primitives` (the basic shapes, and the page and the paragraph a document of text is made of; one `<Type>Doc.ts` each: the doc type, features, defaults and key list), and `connector` (lines/arrows). Shapes beyond these ship as plugins, not here. A built-in type's factory and validator are in `../definitions/builtin/`.                                                                                                      |
| `objects/types/`      | Defines the enums and shared types used by objects (`ObjectType`, `GeometryType`, etc.) and the type-composition utility (`CreateObjectType`). A type's file holds the type, its key lists and constants, and the predicates that read a value as it stands (`is*` / `has*`); what is worked out from a value, a comparison that normalizes first included, is in `../rules/`.                                                                                                                                           |
| `objects/types/text/` | The text half of those types: what a body of text is (`RichText`), the typography it is drawn with (`TextBaseStyle` and `TextEmphasisStyle`, together the `InlineTextStyle` a run may carry), the marks only a run carries (`TextRunMarks`, with the URLs a link may open in `TextLinkUrl`), the slot it sits in (`TextSlot`) and how a type holds it (`TextType`), plus the list of fonts text is drawn with (`CanvasFontFamily`). Apart from that list, types only — the measuring and laying out is `../rules/text/`. |
| `objects/utils/`      | The vocabulary constants the types' defaults share (`autoColor`, `opacity`) and a few generic helpers.                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `types/`              | Vocabulary shared across the whole doc layer: `SemanticDiagnostic`, the diagnostic every `validateXxxDoc` returns and the currency of the parse result.                                                                                                                                                                                                                                                                                                                                                                  |

Nothing here checks or builds a doc: validation is `../validators/` and
`../definitions/`, and turning a text into a `CanvasDoc` is `../parse/`.

## rules/

Calculations that more than one side runs and that must come out the same on each: the
canvas's rendering and state layers, the ops, the headless tools, and the built-in and
plugin types' own factories and validators. Nothing here is a stored structure — that is
`model/` — and nothing here is one caller's own step: a calculation only the ops use stays
in `ops/`, one only the canvas uses stays in the canvas. Every file sits in a folder named
for its subject, none at the top.

It builds on `model/`'s types, and the rules that read a type's declarations take the
types of the plugin contract.

| Directory    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text/`      | Text measurement and visual line layout, working on a `RichText` (plain text, slicing, styling a range or matches, normalizing; `rich/`), reading and writing what a slot holds (`slot/`), resolving a slot's style against its defaults (`resolveTextSlotStyle`), the typography constants display, editing and measurement must agree on, the auto-height rules (`supportsAutoHeight`, `calcAutoShapeHeight`), the text region of a shape whose outline takes nothing off its text (`calcFullBoxTextRegion`), reading a type's per-slot style defaults off its declaration (`extractTextSlotStyleDefaults`, `readTextSlotStyleDefaults`), and how the paragraphs of a page are set: the looks of each kind, the space above one, the list marks and heading numbers worked out from the order (`paragraph/`). |
| `connector/` | Where a connector's ends land and how its path runs: connect points and the ids a type declares for them, resolving an `EndpointRef` to a point and a direction, edge-anchor ratios, the edge anchor a connect point amounts to (`toEquivalentEdgeAnchor`), the routing a pair of anchors defaults to (`defaultRoutingForAnchors`), trimming to an outline, aligning a vertex path, the curves a curved line is drawn along between its vertices (`resolveCurvedConnectorPath`), and the whole path resolved from a doc alone (`resolveConnectorDocPath`; for a curved line, the points its curve passes through rather than the curve). The stored shape is `model/objects/connector/ConnectorDoc`.                                                                                                            |
| `arrow/`     | The arrowheads drawn at a line's ends: each head's dimensions, how far it runs back from its tip, the direction it points, how far the line stops short of it, and how a line-drawn head's outline thins. The field group a type carries is `model/objects/base/ArrowStyleDoc` and the kinds are `model/objects/types/ArrowType`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `geometry/`  | The box a doc implies: an object's bounds in world coordinates (`getObjectBounds`), the frame it is drawn in (`calcObjectTransformedFrame`) and the box that frame occupies (`getObjectOccupiedBounds`), how far each of a list of boxes moves to align or distribute them (`calcAlignDeltas` / `calcDistributeDeltas`), a point-geometry doc's corner and center (`calcPointDocCenter`), the transform a doc states, the bounds of a draw drag (`calcDrawBounds`), whether a type leaves its box unstated (`isMissingBounds`), and the scale and offset a `canvas` draws its nested document at (`calcNestedCanvasFit`).                                                                                                                                                                                       |
| `stacking/`  | Drawing order among siblings: moving objects beneath others (`restackBeneath`) and the edge order an automatic layout reads (`sortEdgesByEndOrder`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `tree/`      | The object tree: which objects an object holds, by its type's `features.children` (`holdsChildren`, `readChildren`); the whole document a `canvas` holds, by `features.nestedDoc` (`holdsNestedDoc`, `readNestedDoc`, `readFileDocuments`, `reissueNestedDocIds`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `page/`      | Whether a document is a document of text, its root one `page` (`isPageDocument`), and that page (`readPage`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `style/`     | What a shape is drawn with where its doc says nothing (`resolveShapeStyle`'s fallbacks), a type's shape-style defaults read off its declaration (`extractShapeStyleDefaults`), and which style fields a type's features enable (`collectStyleKeys`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `rounding/`  | The decimal places a number written to a doc is rounded to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `view/`      | Merging a view declaration and resolving its padding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `meta/`      | Merging a doc's `meta`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `json/`      | Comparing two values as JSON, key order aside (`isSameJsonValue`, and `isSameJsonFieldsExcept` with one top-level key left out).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `diff/`      | What changed from one document to another, object by object by id (`diffCanvasDocs`), and taking such a change back off a document that may have been edited elsewhere since (`revertCanvasDocDiff`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

## validators/

The checks on a value of the model, usable by anyone: the built-in and plugin types'
validators, the parser, the ops, the canvas. They read `model/` only.

| Directory      | Description                                                                                                                                                                     |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fields/`      | The generic checks of one value: number, color, enum, CSS value.                                                                                                                |
| `fieldGroups/` | The checks of the field groups a doc carries — geometry, transform, style, text, poly, an endpoint ref, meta — built from `fields/`.                                            |
| `canvas/`      | The checks of the document as a whole: its own view declaration (`validateViewDoc`), and the coordinates and sizes past `GEOMETRY_MAGNITUDE_MAX` (`findGeometryValuesOverMax`). |

Which field _names_ a type may carry is decided by the registry, not here.

## definitions/

What a type is defined with. A definition (`plugin/ObjectDocDefinition`) is a validator,
features and a factory; this folder holds the implementations of those for the built-in
types and the builders every type, built-in or plugin, is assembled from.

| Path                                     | Description                                                                                                                                                                                                                                                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `builtin/<type>/`                        | One built-in type's factory (`RectObjectFactory`), validator (`validateRectDoc`) and whatever else its definition declares (`calcEllipseTextRegion`, `calcTextDocBounds`). Its doc type is `model/objects/primitives/<Type>Doc.ts` (the connector's, `model/objects/connector/ConnectorDoc.ts`). |
| `builtin/builtinObjectDocDefinitions.ts` | The table that puts each built-in type's parts together.                                                                                                                                                                                                                                         |
| `factories/`                             | The factory builders: `createFrameObjectFactory`, `createPointObjectFactory`, and `numberOverride`, which reads a numeric override for them.                                                                                                                                                     |
| `createFrameDocValidator.ts`             | Builds a type's validator from its `features`, out of the checks in `validators/fieldGroups/`.                                                                                                                                                                                                   |
| `resolveDocDefinitions.ts`               | Merges a preset set of definitions with the plugins' into one map.                                                                                                                                                                                                                               |

## Type Composition Architecture

Rather than manually defining every property, each object (Rect, Ellipse, etc.) is generated by composing the required features (Geometry, Transform, Fill, Stroke) using the `CreateObjectType` utility.

```mermaid
classDiagram
    %% Core Types
    class CanvasDoc {
        +version: 1
        +root: ObjectDoc[]
    }
    %% NOTE: connectors are NOT a top-level field. They live inside `root`
    %% as `type: "connector"` entries, mixed with shapes in z-order.
    %% checkStructure explicitly rejects a top-level `connectors` array.

    class ObjectDoc {
        +id: string
        +type: ObjectType
        +meta: MetaDoc
    }

    %% Features & Utils
    class ObjectFeatures {
        +type: ObjectType
        +geometry: GeometryType
        +transform: boolean | object
        +stroke: boolean
        +fill: boolean
    }

    class CreateObjectType {
        <<Utility>>
        Generates final type based on Features
        Accepts symbol for branding
    }

    %% Component Parts
    class TransformDoc {
        +rotation: number
        +flipX: boolean
        +flipY: boolean
    }
    class StrokeStyleDoc
    class FillStyleDoc
    class GeometryTypes {
        Rect / Ellipse / Poly
    }

    %% Relationships
    CanvasDoc --> ObjectDoc
    ObjectDoc <|-- ConnectorDoc : type "connector"

    %% Composition Logic
    CreateObjectType ..> ObjectDoc : extends
    CreateObjectType ..> TransformDoc : conditionally includes
    CreateObjectType ..> StrokeStyleDoc : conditionally includes
    CreateObjectType ..> FillStyleDoc : conditionally includes
    CreateObjectType ..> GeometryTypes : conditionally includes

    %% Concrete Implementations
    class RectDoc
    class EllipseDoc
    class ConnectorDoc

    RectDoc ..> CreateObjectType : uses (with RectFeatures)
    EllipseDoc ..> CreateObjectType : uses (with EllipseFeatures)
    ConnectorDoc ..> CreateObjectType : uses (with ConnectorFeatures)
```

## Declaring an object type

A type's fields come from two places. The ones `features` implies — the geometry's
coordinates, the style groups, the text group — are derived, and no type states
them. Everything else is the type's own, and the `XxxDoc` type is where those live:

```typescript
// Example: CalloutDoc.ts
export type CalloutDoc = CreateObjectType<
	typeof CalloutFeatures,
	typeof CalloutDocBrand,
	{ tail: Point }
>;

/** Doc fields callout carries beyond the ones its features imply. */
export const CALLOUT_EXTRA_KEYS = [
	"tail",
] as const satisfies readonly (keyof CalloutDoc)[];
```

The `satisfies` ties the list to the doc type, and the list is written nowhere
else. It is set on the type's `ObjectDocDefinition` as `extraKeys`, which is the
one declaration of what the type holds; three sides read it, and none of them
keeps a list of its own:

| Reader                                                | What it does with the names                                                                                                                         |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| The parser (`checkStructure` → `validateDocKeys`)     | Holds a doc against the accepted-name set the registry built from `features` + `extraKeys`, warns about every other name and drops it from `ok.doc` |
| The mapper (`createFrameMapper` / `createPolyMapper`) | Passes exactly these between doc and state                                                                                                          |
| doc-ops (`extraProps`)                                | Accepts exactly these as names a caller may write, minus the ones held as structure (the `children` of a group and of a page)                       |

`validateDoc` is not on that list. A type's validator checks the values it holds
and the rules only it knows; which names the type may carry is not its business,
and it is never handed an allow-list. That keeps the check uniform across all
registered types, the poly family included, which builds no validator from
`createFrameDocValidator` at all.

The same holds one level down. The containers a doc nests are shapes this
package defines — a text run, a slot, a poly vertex, a connector's endpoint,
anchor and label — and each has its key list beside its type (`TEXT_RUN_KEYS`,
`TEXT_SLOT_KEYS`, `CONNECTOR_LABEL_KEYS`, `ANCHOR_SPEC_KEYS_BY_KIND`, …), which
the parser walks from the type's `features` (`parse/validateDocKeys.ts`).
A nested object a type declares through `extraKeys` (a callout's `tail`) is not
walked: the mapper passes it through whole, so nothing in it is lost, and the
type's validator is what checks its values.

What happens when the two drift: a field added to `XxxDoc` but not to
`extraKeys` is reported as unknown by the parser and removed from the document
it hands back, so the value disappears on the next save. `satisfies` does not
catch it — it only says the list holds no name the type lacks, not that it holds
them all. For the shipped types, `@jiscribe/doc-tools`' `shippedPropertyNames`
test is what catches it, by holding the registry against the published JSON
schema.

## Migrating an old form

A field the format once wrote and no longer does is rewritten by the parser
before anything is validated, so a document written by an older build still
opens. The migrations sit in one table in `parse/migrate/migrateDoc.ts`, and each
is a pure function from one object to the rewritten object plus the warnings for
what it rewrote.

- **It always runs, with no version gate.** A document carries no generation to
  key on — every host composes its own plugin set — so a migration recognizes
  the old form **by its shape** and is a no-op otherwise. That is what makes
  migrating an already-migrated document change nothing, which is what lets it
  run on every parse.
- **Every rewrite is a `warning`.** It is listed first in `ok.warnings`, with the
  object's `id` when it has one, and `ok.doc` is the migrated doc — so nothing
  changes silently and the next save writes the current form.
- **An unregistered type is never touched.** What an opaque object holds is no
  one's here to read.

This is the discipline a breaking change to the format follows: **design the new
form so that the old one is distinguishable from it by shape alone, and write the
migration that turns one into the other.** A change that cannot be told apart
that way has no migration to write, and every document holding the old form
becomes a file someone has to edit by hand.

The table holds the document-wide migrations, which an object of every type
passes through. A migration only one type needs would be a hook on its
`ObjectDocDefinition`, applied per object after the table; nothing needs one yet,
so there is no hook.

## Usage Example

To add a new object type:

1. Define `ObjectFeatures`, enabling the required features (including the `type` field). `transform` is declared per flag: `{ turnAndFlip: true }` gives the type `rotation` / `flipX` / `flipY`, `{ aspectLock: true }` gives it `lockAspectRatio`, and `true` gives both. Leave a flag out for a frame that never turns or keeps no aspect lock.
2. Declare a brand with a `unique symbol`.
3. Generate the type using `CreateObjectType`.

```typescript
// Example: RectDoc.ts
export const RectFeatures = {
	type: "rect",
	geometry: "rect",
	transform: true,
	stroke: true,
	fill: true,
} as const satisfies ObjectFeatures;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const RectDocBrand: unique symbol;

export type RectDoc = CreateObjectType<
	typeof RectFeatures,
	typeof RectDocBrand
>;
```

The corresponding State type lives in `@jiscribe/canvas` under `states/objects/` and is generated using `CreateObjectState`.
For converting between Doc and State, use the mapper functions in each shape's folder at `states/objects/**/XxxMapper.ts`.

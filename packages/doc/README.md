> 🌐 日本語版: [README.ja.md](./README.ja.md)

# @jiscribe/doc

The document model of a jiscribe canvas: the persisted `CanvasDoc` and its object
types, the parser that turns a text into one, and the ops that build and rework one
programmatically. Headless throughout — nothing here imports react / @emotion or the
canvas rendering, control and state layers, so a Node host (the VSCode extension's
DiagnosticProvider, the MCP server, `@jiscribe/doc-tools` and the CLI) takes the doc
model without the UI coming with it.

## Entry points

| Entry                      | Description                                                                                                       |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `@jiscribe/doc`            | The stable API: doc types, `createCanvasParser`, `createDocOps`, `builtinObjectDocDefinitions`                    |
| `@jiscribe/doc/unstable`   | Implementation details plugin authors build frame-family types with (doc factories, doc validators, text metrics) |
| `@jiscribe/doc/png-source` | `.jis.png` iTXt source embedding / extraction                                                                     |
| `@jiscribe/doc/svg-source` | `.jis.svg` `<metadata>` source extraction / replacement                                                           |

`@jiscribe/canvas` keeps `./doc`, `./unstable-doc`, `./png-source` and `./svg-source`
as re-export shims onto these, so consumers can migrate one at a time.

## Directory structure

| Directory     | Description                                                                                                                                                                                                                                                                    |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `model/`      | The persisted data structures and their per-type semantics — see below                                                                                                                                                                                                         |
| `plugin/`     | The doc-side plugin contract: `ObjectDocDefinition` (one type's validator + features + factory), `CanvasDocPlugin`, the built-in definition table, and `resolveDocDefinitions`, which merges a preset set with the plugins' into the one map the parser and the ops build from |
| `registries/` | The tables those definitions are collected into and looked up by type: the doc validators, the factories, the style defaults                                                                                                                                                   |
| `parse/`      | `createCanvasParser` and the staged validation it runs (`migrate/migrateDoc` → `stripUnknownContent` → `checkStructure` → the registry's per-type validation and `validateDocKeys` → `checkSemantics` → removal of the unknown keys reported)                                  |
| `ops/`        | `createDocOps` — programmatic building and reworking of a doc (see `ops/README.md`)                                                                                                                                                                                            |
| `rules/`      | The calculations the canvas and the headless side both run and have to get the same answer from: text measurement and layout, connector ends and paths, arrowheads, stacking order, rounding, style fallbacks — see below                                                      |
| `file/`       | `.jis.png` / `.jis.svg` source embedding and extraction                                                                                                                                                                                                                        |

The counterpart of `plugin/` on the canvas side is its own `plugin/` folder, which
holds the presentation contract (`ObjectTypeDefinition`); a UI definition is
structurally a doc definition.

## model/

This directory holds the definitions for persisted data structures.
It leverages TypeScript's type system to automatically compose object types based on feature flags (`ObjectFeatures`).

**Note:** Branded Types are used to distinguish Doc types from State types. This prevents direct mutual assignment and forces conversion through explicit mapper functions (`@jiscribe/canvas`, `states/objects/**/XxxMapper.ts`).

| Directory             | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `canvas/`             | Defines the root structure of the entire canvas (`CanvasDoc`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `objects/`            | Individual object definitions, classified into `base` (field groups shared across types), `primitives` (basic shapes), and `connector` (lines/arrows). Shapes beyond these ship as plugins, not here.                                                                                                                                                                                                                                                                                                                                                                                |
| `objects/types/`      | Defines the enums and shared types used by objects (`ObjectType`, `GeometryType`, etc.) and the type-composition utility (`CreateObjectType`). A type's file holds the type, its key lists and constants, and the predicates that read a value as it stands (`is*` / `has*`); what is worked out from a value, a comparison that normalizes first included, is in `../rules/`.                                                                                                                                                                                                       |
| `objects/types/text/` | The text half of those types: what a body of text is (`RichText`), the typography it is drawn with (`TextBaseStyle` and `TextEmphasisStyle`, together the `InlineTextStyle` a run may carry), the slot it sits in (`TextSlot`) and how a type holds it (`TextType`), plus the list of fonts text is drawn with (`CanvasFontFamily`). Apart from that list, types only — the measuring and laying out is `../rules/text/`.                                                                                                                                                            |
| `objects/utils/`      | What the built-in and plugin types are assembled from (`createFrameObjectFactory`, `createPointObjectFactory`), the vocabulary constants their defaults share (`autoColor`, `opacity`) and a few generic helpers.                                                                                                                                                                                                                                                                                                                                                                    |
| `objects/validators/` | What a type's doc is validated with. At the top, `ObjectDocValidator` (the type of a per-type validation function) and `createFrameDocValidator`, which builds one per `features`. `fieldGroups/` holds the checks of the field groups a doc carries — geometry, transform, style, text, poly, an endpoint ref, meta — called by `createFrameDocValidator`, the `validateXxxDoc`s, the parser and the ops; `fields/` holds the generic checks of one value (number, color, enum, CSS value) those are built from. The registry is what decides which field _names_ a type may carry. |
| `types/`              | Vocabulary shared across the whole doc layer: `SemanticDiagnostic`, the diagnostic every `validateXxxDoc` returns and the currency of the parse result.                                                                                                                                                                                                                                                                                                                                                                                                                              |

Turning a text into a `CanvasDoc` is not here but in `../parse/`, which composes a
registry from these definitions and runs the staged validation. This layer only defines
the types and validates them one at a time — symmetric with the canvas's `states/`,
which has no parse stage either.

## rules/

Calculations that more than one side runs and that must come out the same on each: the
canvas's rendering and state layers, the ops, the headless tools, and the built-in and
plugin types' own factories and validators. Nothing here is a stored structure — that is
`model/` — and nothing here is one caller's own step: a calculation only the ops use stays
in `ops/`, one only the canvas uses stays in the canvas. Every file sits in a folder named
for its subject, none at the top.

It builds on `model/`'s types, and the rules that read a type's declarations take the
types of the plugin contract.

| Directory    | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text/`      | Text measurement and visual line layout, working on a `RichText` (plain text, slicing, styling a range or matches, normalizing; `rich/`), reading and writing what a slot holds (`slot/`), resolving a slot's style against its defaults (`resolveTextSlotStyle`), the typography constants display, editing and measurement must agree on, the auto-height rules (`supportsAutoHeight`, `calcAutoShapeHeight`), the text region of a shape whose outline takes nothing off its text (`calcFullBoxTextRegion`), and reading a type's per-slot style defaults off its declaration (`extractTextSlotStyleDefaults`, `readTextSlotStyleDefaults`). |
| `connector/` | Where a connector's ends land and how its path runs: connect points and the ids a type declares for them, resolving an `EndpointRef` to a point and a direction, edge-anchor ratios, the edge anchor a connect point amounts to (`toEquivalentEdgeAnchor`), the routing a pair of anchors defaults to (`defaultRoutingForAnchors`), trimming to an outline, aligning a vertex path, and the whole path resolved from a doc alone (`resolveConnectorDocPath`). The stored shape is `model/objects/connector/ConnectorDoc`.                                                                                                                       |
| `arrow/`     | The arrowheads drawn at a line's ends: each head's dimensions, how far it runs back from its tip, the direction it points, how far the line stops short of it, and how a line-drawn head's outline thins. The field group a type carries is `model/objects/base/ArrowStyleDoc` and the kinds are `model/objects/types/ArrowType`.                                                                                                                                                                                                                                                                                                               |
| `geometry/`  | The box a doc implies: an object's bounds in world coordinates (`getObjectBounds`) and the frame it is drawn in (`calcObjectTransformedFrame`), a point-geometry doc's corner and center (`calcPointDocCenter`), the transform a doc states, the bounds of a draw drag (`calcDrawBounds`), and whether a type leaves its box unstated (`isMissingBounds`).                                                                                                                                                                                                                                                                                      |
| `stacking/`  | Drawing order among siblings: moving objects beneath others (`restackBeneath`) and the edge order an automatic layout reads (`sortEdgesByEndOrder`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `style/`     | What a shape is drawn with where its doc says nothing (`resolveShapeStyle`'s fallbacks), a type's shape-style defaults read off its declaration (`extractShapeStyleDefaults`), and which style fields a type's features enable (`collectStyleKeys`).                                                                                                                                                                                                                                                                                                                                                                                            |
| `rounding/`  | The decimal places a number written to a doc is rounded to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `view/`      | Merging a view declaration and resolving its padding.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `meta/`      | Merging a doc's `meta`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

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
        +transform: boolean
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
| doc-ops (`extraProps`)                                | Accepts exactly these as names a caller may write, minus the ones held as structure (group's `children`)                                            |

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

1. Define `ObjectFeatures`, enabling the required features (including the `type` field).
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

> 🌐 日本語版: [MODULE.ja.md](./MODULE.ja.md)

# Parts

A part is a piece of one object that core can name, pick and act on without knowing
what it is: a text slot, a vertex of a poly shape, a connector's label, a table's
cell. An object type declares its parts one namespace (`kind`) at a time, and core
carries a part's id around and hands it back to the type. What a declaration holds
is the JSDoc of `ObjectPartKindDefinition` in
`rendering/objects/registry/ObjectPartKindRegistry.ts`; that is the source of truth,
and this file does not restate it.

## Where the files are

The module is split between `rendering/objects/` and `controllers/parts/`.

Under `rendering/objects/` (paths below are relative to it):

- `registry/ObjectPartKindRegistry.ts` — the contract (`ObjectPartKindDefinition`),
  the registry the definitions are registered in, and the kind names core spells
  (`TEXT_SLOT_PART_KIND`, `VERTEX_PART_KIND`)
- `registry/ObjectPartKindRegistryContext.ts` — the registry's React context
- `utils/partAddress.ts` — the `data-part` grammar a part's element carries
- `utils/calcTextRegion.ts` — where a text slot is placed, read through the
  registered `"textSlot"` kind

Under `controllers/parts/` (this folder), `kinds/` holds the kind definitions core
registers:

- `textSlotPartKind.ts` — the `"textSlot"` kind every type holding text gets, and
  the wrapping that registration puts on a type's own slot placement
- `ObjectTextRegionCalculatorTypes.ts` — the calculators a type places its text
  slots with
- `connectorLabelTextSlotPartKind.ts` — the connector's `"textSlot"` kind, for its
  label
- `vertexPartKind.ts` — the `"vertex"` kind of a poly shape

and `utils/` holds what works on a part of any kind:

- `collectPartIdsBetween.ts` — the default range between two parts, for a kind
  declaring no `range` of its own
- `readDeletableParts.ts` — the parts a deletion may act on, checked against the
  kind's `has`
- `commitPartDeletion.ts` — commits what a kind's `delete` gave back
- `commitPartWrite.ts` — commits what a kind wrote into its object (a deletion, Cut and Paste over parts), leaving the pick to the caller
- `calcPartRegionWorldBounds.ts` — the world bounds of a placed part's box

## Why it is split between rendering and controllers

The rendering layer cannot import a value from `controllers/`, and it reads where a
text slot sits from the contract: the renderers place text slots through
`ObjectPartKindRegistry`. So the contract, the registry and what the renderers read
sit with the rendering registries, and the kind definitions core registers, with
what acts on parts, sit here.

## What stays with its users

Code that reads a part for a purpose of its own stays with that purpose, not here.
The selection's pick of parts (its model, and the readers and writers that are about
the pick itself, `isTextSlotPart` among them) is under `controllers/selection/`.
Other code that reads or writes the pick sits with its own feature elsewhere under
`controllers/`; `gestures/handlers/utils/togglePartByClick.ts` and
`ui/utils/collectOutlinedPartRegions.ts` are two examples, not the whole list.

Nothing in this folder imports a value from `controllers/selection/`.
`commitPartDeletion` still clears `selection.part` on the state it returns, because a
deletion renumbers part ids; it does so without importing anything from the
selection.

## Two lint layers

`CONTROLLER_LAYERS` (the repository root's `eslint.config.js`) holds the two
subfolders as separate entries, `parts/utils` below `parts/kinds`, not
`controllers/parts` as one. One position would not hold. The kind definitions import
values from `controllers/style`, while `style` reads the selection's pick through
`controllers/selection/readers/`, which takes the default range from `parts/utils/`.

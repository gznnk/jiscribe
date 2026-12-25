> 🌐 日本語版: [10-style-properties.ja.md](./10-style-properties.ja.md)

# Style System

How a style edit reaches the document: the surfaces state **what the edit means**,
and each object type answers **where that lands in its own data**. Nothing in
between guesses a field from a property name.

The two layers are `StyleIntent` (the meaning, with a typed value) and a per-type
`StyleTable` of `{ apply, read }` entries. One walk over the selection serves both
writing and reporting, so a menu row and the write behind it can no longer
disagree about who was addressed.

The text of a page document takes the same intents and is read through the same
reader, over marks instead of tables ([Page Documents](./14-page-documents.md)).

Everything in this chapter lives in `controllers/style/`, except `useSelectionStyle`
(`controllers/ui/menu/SelectionStyleReaderContext.ts`).

## Layer 1: the intent

`StyleIntent.ts` declares the core vocabulary in one union — "paint the face",
"thicken the line", "redden the letters" — each kind carrying its value in its own
type:

```ts
type CoreStyleIntent =
	| { kind: "fill"; color: string }
	| { kind: "strokeWidth"; width: number }
	| { kind: "cornerRadius"; radius: number }
	| { kind: "fontColor"; color: string }
	| { kind: "fontWeight"; weight: string }
	| { kind: "lockAspectRatio"; locked: boolean }
	| { kind: "textContent"; text: string }
	| …;
```

An intent names no field of any document. Where the vocabulary and the doc's
fields happen to agree (`fill` ⇔ `fill`) that is the type's answer, not a rule;
where they differ the intent is named after the meaning (`cornerRadius` lands in
the SVG attribute `rx`).

Two facts ride on the union:

- `CoreStyleIntentKind` — the kind alone, which is the key a table answers under.
- `StyleIntentValueType<K>` — the type of one kind's value, derived as "the sole field besides
  `kind`". `apply` and `read` of an entry are both bound to it, so the two sides
  cannot disagree on the type.

A kind a type declares for itself is not in the union: it travels as
`ExtraStyleIntent` (`{ kind: string; value: unknown }`), the engine knowing
neither what the kind means nor what type it holds. The value is the transport
string where the surface held only a name and a string (`toStyleIntent`), and the
value already typed where it holds the declaration
(`{ kind: "headerHeight", value: 32 }`); the declaring type's entry reads it.
The two together are `StyleIntent`, which is what `applyStyleIntent` takes.

## Layer 2: the per-type table

`StyleEntry<TState, V>` is a pair, written together on purpose — an intent a type
can be asked to apply is one it has to be able to report back:

```ts
type StyleEntry<TState extends ObjectState, V> = {
	/** This object with the intent reflected in it, or null when the intent does not reach it. */
	apply(
		object: TState,
		pick: ObjectPartSelection | null,
		value: V,
		ctx: StyleContext,
	): TState | null;
	/** The current value at every place on this object the intent would land; empty when it does not reach it. */
	read(
		object: TState,
		pick: ObjectPartSelection | null,
		ctx: StyleContext,
	): readonly V[];
	/** The object's own fields this entry writes, for the registration check; required of a declared entry. */
	readonly fields?: readonly string[];
};
```

`read` answers a list rather than one value because one object can hold several
places the intent lands on (a table row covering a line of cells), which is what
lets the reader report an object as disagreeing with itself. Values come out
resolved through the type's defaults, so what is reported is what the object is
drawn with and the menus hold no local constants.

`StyleTable<TState>` is what one type answers for, by kind. A kind left out is the
gate at its coarsest: the type does not take that intent. The core kinds are
typed one by one; any other key is a kind the declaring type owns, under an
index signature of `ExtraStyleEntry`, whose value type is unknown to the engine
(every core entry is assignable to it too, which is what lets the two halves sit
in one intersection). An entry also states **which fields it writes**
(`StyleEntry.fields`), which is what registration checks against the type's doc.
Only the engine's own core entries may leave it out, their fields being vouched
for by the very flags they are derived from.

`StyleContext` is what an entry is handed besides the object and the value:

| Field                | What it is for                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| `selected`           | Whether this target is selected itself or a descendant reached through a selected group                |
| `shapeStyleDefaults` | Per-type stroke / fill defaults, so a shape `read` answers with what the object is drawn with          |
| `textStyleDefaults`  | Per-type, per-slot text defaults, the same for a slot `read`                                           |
| `textEditRange`      | The stretch of text an open editor has selected, when a per-range write or read is what the edit means |

`ObjectStyleRegistry` holds the tables by type and is filled at bundle creation:
`applyObjectDefinition` registers
`{ ...coreStyleTable(features), ...definition.styleEntries }` for every type —
the type's own table last, so a kind it declares replaces the derived one. A type
absent from the registry takes nothing — the walkers skip it rather than guessing
a field (fail-closed).

## The table a type gets for free

`coreStyleTable(features)` reads the feature flags **once**, when the table
is built, and nothing reads them again afterwards:

| Declaration                  | Entries                                                    |
| ---------------------------- | ---------------------------------------------------------- |
| `features.fill`              | `fill`, `fillOpacity`                                      |
| `features.stroke`            | `stroke`, `strokeWidth`, `strokeDashType`, `strokeOpacity` |
| `features.radius`            | `cornerRadius` (stored in `rx`)                            |
| `features.arrow`             | `startArrow`, `endArrow`, `arrowScale`                     |
| `features.transform`         | `lockAspectRatio` (when it gives `aspectLock`)             |
| `features.text`              | `textStyleTable(features.text)`                            |
| `features.text: "label"`     | `labelFill` (`labelFillEntry`, stored on the object)       |
| `features.textVerticalBasis` | `textVerticalBasis`                                        |

`textStyleTable(textType)` derives the text half from the one thing a
type declares about its text — which fields it may carry at all
(`textStyleKeysOf`). A body written in a source language sets its emphasis through
its own syntax, a caption sized from its own text (`"label"` / `"innerLabel"`) has no slack to place
its block in, and neither has a connector's label (`"pathLabel"`), which takes a caption's set,
so each is left out of those intents (the emphasis, `verticalAlign`)
without anyone branching on the text type again:

| Fields accepted                     | Entries                                        |
| ----------------------------------- | ---------------------------------------------- |
| any text at all                     | `textContent`                                  |
| `fontColor`                         | `fontColor`                                    |
| `fontSize`                          | `fontSize`                                     |
| `fontFamily`                        | `fontFamily`                                   |
| `fontWeight`                        | `fontWeight`                                   |
| `fontStyle`                         | `fontStyle`                                    |
| `textDecoration`                    | `textDecoration`, `underline`, `strikethrough` |
| `textAlign`                         | `textAlign`                                    |
| `verticalAlign`                     | `verticalAlign`                                |
| runs (any text type but `"source"`) | `link`, `highlight`, `code`                    |

## The helpers that build the pairs

Entries are not written by hand; a helper per storage shape returns the pair
(`controllers/style/entries/`):

| Helper                                | Where the value lands                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `objectFieldEntry(field)`             | One field of the object itself. `read` resolves through `ObjectShapeStyleDefaultsRegistry` (object → the type's own defaults → `SHAPE_STYLE_FALLBACK`), so only the shape-style fields are accepted                                                                                                                                                                                             |
| `textSlotFieldEntry(field)`           | One field of each addressed text slot, and nowhere smaller — what the alignments do, having nothing smaller to apply to                                                                                                                                                                                                                                                                         |
| `runOrTextSlotEntry(field)`           | The selected stretch of characters while an editor has one (`readRangeEdit`), otherwise the whole slot — stripping the runs that overrode the field, or the slot would change and nothing would look different                                                                                                                                                                                  |
| `declaredFieldEntry(path, valueType)` | A field of the type's own, dots being a path into a nested object. The value is read against the declared `valueType` here — a string as the transport form it is, a value already of that type as it stands, anything else applying nothing                                                                                                                                                    |
| `lockAspectRatioEntry`                | `lockAspectRatio` on the selected objects alone (`ctx.selected`): a member of a selected group keeps the lock it was drawn with                                                                                                                                                                                                                                                                 |
| `textVerticalBasisEntry`              | `textVerticalBasis`, `"region"` being spelled by removing the field rather than writing itself into it                                                                                                                                                                                                                                                                                          |
| `textDecorationLineEntry(line)`       | One decoration line (`underline` / `line-through`) set on or off at every place the edit reaches — the covered runs of a selected stretch, or each whole slot together with the runs overriding `textDecoration` in it — each place keeping its other line. The runs are not stripped (that would take their own other line with them); one left drawn as its slot drops its override           |
| `runMarkEntry(mark)`                  | A mark only characters carry (`TextRunMarks`: `link` / `highlight` / `code`). A slot has no field for one, so it is written to and read from the runs alone: the selected stretch while an editor has one, otherwise every character of each addressed slot (a slot split into rows, row by row). A slot holding no character reports nothing, so a selection with nothing to mark reads `none` |
| `textContentEntry`                    | The default slot's content (the first key), through `writeTextSlot` — the other slots, the key order, the styling and the content kind all survive                                                                                                                                                                                                                                              |

`textSlotEntry` is the part `textSlotFieldEntry` and the whole-slot halves of `runOrTextSlotEntry`, `textDecorationLineEntry` and `runMarkEntry` share:
which slots are reached, the same-reference contract, and handing each of them
over with its styling resolved through the type's defaults. What one slot's write
does and what it reports are the caller's (`readResolvedSlotField` where that is
one field of the resolved styling).

Which slots an intent lands on is the picked part kind's answer, not the type's:
`resolveTextSlotIds(object, pick, ctx)` asks the kind of the pick for its `textSlotIds`
(`ObjectPartKindDefinition`) — the picked slots for a text slot pick, a table row's
cells for a row pick — and reaches every slot the type's `"textSlot"` kind lists
(`list`) with nothing picked or under a kind declaring none (a vertex), which is what
makes a text style written over the whole object reach the whole shape. A connector's
label kind lists nothing while the label is empty, so a text intent reads `none` and
writes nothing there. A type holding text with no such kind registered throws.

A nested write merges into an existing parent and **never fabricates one**: an
object without the parent takes no write at all, rather than growing one out of
a colour press.

## The one reading of the selection

`collectStyleTargets(state)` is the style layer's single interpretation of the
selection. It yields, in selection order, each selected object followed by the
descendants it contributes when it is a group:

- `pick` is handed over only where the selection is that one object
  (`CanvasSelection.part` belongs to the sole selected object), so a descendant and
  any member of a multi-selection are addressed whole.
- `selected` tells an entry which of the two it is looking at, which is how the
  intents that do not descend (`lockAspectRatio`, `textVerticalBasis`) gate
  themselves and the walk needs no branch of its own.
- A selected connector is one target among the rest.

Both walkers take that walk:

- `applyStyleIntent(state, intent, registries)` — writes every target through its
  own type's entry for the intent. A target whose type takes no such intent, or
  whose entry answers null, is left as it stands; a walk that changed nothing
  returns `state` itself.
- `readSelectionStyle(state, kind, registries)` — reads every target the same way
  and folds the values into `single` / `mixed` / `none` (`combineSelectionValues`).
  Passing one of the core kinds types the answer; passing a declared kind by
  name alone answers `SelectionValue<unknown>`, and passing the table it was
  declared in ahead of it (`readSelectionStyle(state, CONNECTOR_STYLE_TABLE,
"label.fill", registries)`) types the answer from that declaration. The table is
  taken for its type alone; the walk still looks the entry up on each target's own
  registered table.

### The draft an open editor holds

The shape editor's draft is not committed to the slot until the session ends, so a
write landing on the slot underneath it would be overwritten by the next
keystroke. The walkers own that rule rather than the entries:
`readOpenTextEditForStyle` reports the open edit, the edited object is handed over with
the draft **grafted** into the slot being edited, and the slot is read back into
the draft afterwards. A graft the entry did not write to is dropped. No entry
knows an editor exists; `StyleContext.textEditRange` carries the offsets alone.

`readOpenTextEditForStyle` also owns which stretch an intent lands on, if any: a
collapsed (or unreported) selection gives none, and neither does any stretch of a
text held as a plain string alone (`isPlainText`: a body written in a source
language) — a run laid over part of it would be dropped on save and never drawn,
so the edit takes the whole slot instead. The `link` intent is the one exception, which is
why the intent's kind is handed over: a caret in a link, or at either end of one,
means the whole of that link, every adjacent run with the same URL
(`readLinkRangeAt`).

## The transport boundary

The surfaces carry a property **name** and a **string**, because that is what the
DOM can hold in a `data-action` (`menuActions.ts`):

- `set:{property}:{value}` — write a style property outright; the value may itself
  contain `:`
- `slider:{property}` — a slider whose value rides on the event (`inputValue`)
  rather than in the action

```
ObjectMenu item / slider, sidebar swatch ── gesture (set: / slider:) ─→ applyStyleAction ┐
                                                                            │ toStyleIntent    │
ObjectMenu number input, sidebar callback, editor keystroke ── STYLE_INTENT ─→ canvasReducer   ┼─→ applyStyleIntent
    └ a row that knows its property states the intent outright;              ┘
      a widget holding a name and a string reads it with toStyleIntent
```

Both routes end at `applyStyleIntent`. What differs is where the intent comes
from: the gesture route is handed a name and a string by the DOM and reads them,
while the React route (`STYLE_INTENT`) carries an intent already — the surface
that raised it having stated it, through `toStyleIntent` when all it held was a
name and a string.

The slider straddles both routes: pointer interaction (drag and track click) rides
the gesture route, while keyboard interaction produces no gesture and so goes
through `STYLE_INTENT`.

`toStyleIntent(property, value)` is the one place a name and a string are read
into an intent:

- `INTENT_BY_PROPERTY` maps each name of the core vocabulary to the intent its
  string makes. It is `satisfies Record<SystemStyleName, StyleIntentMapper>`,
  where `SystemStyleName` is the union of the keys the doc's style groups declare
  (`*_STYLE_KEYS`), the marks of a run (`TEXT_RUN_MARK_KEYS`) and the three no
  group owns (`text`, `lockAspectRatio`, `textVerticalBasis`) — so a field added
  to a group fails to compile until it is given a mapper, and a name no group owns
  cannot be mapped by accident.
- An empty string takes a link or a highlight off (`set:highlight:`), neither ever
  being empty.
- A mapper answering undefined is a value nothing can be made of (a string no
  number parses from), which applies nothing.
- A name no mapper knows becomes `{ kind: property, value }`, and the types' tables
  decide whether anything takes it.

### The format toggles

Bold / italic / underline / strikethrough / inline code are turned on and off by a
command each (`toggleBold` / `toggleItalic` / `toggleUnderline` /
`toggleStrikethrough` / `toggleCode`, `commands/text/ToggleTextFormatCommands.ts`),
bound to Ctrl/Cmd+B / I / U / Shift+X / E. Every entry point runs them: the canvas shortcut
with shapes selected, the text editor's keystrokes and the browser's own
`formatBold`-style edits (the editor dispatches the command itself, its keystrokes
never reaching the canvas shortcuts), and the ObjectMenu's and the sidebar's
buttons (`command:toggleBold`).

A command reads the whole selection once (`readSelectionStyle`), treats a mixed
reading as off, and applies the intent that brings the format on or off — so a
selection mixing bold and plain comes out all bold, the next press all plain, and
one press is one undo entry. The reading and the flip are `TextFormat.ts`'s
(`isTextFormatOn` / `toggleTextFormatIntent`), which the buttons light by too.

Bold and italic land one value, the ordinary `fontWeight` / `fontStyle` intent,
where `runOrTextSlotEntry` puts it: the selected stretch while the editor has one,
otherwise the whole slot (with only a caret placed, the slot being edited).

Underline and strikethrough share `textDecoration`, so each is read and written
through an intent of its own (`underline` / `strikethrough`, `{ on: boolean }`)
rather than through that field. Each place the selection reaches reads whether it
carries the line, so text that is all underlined lights the underline whatever
strikethrough its parts carry. The write puts the line on or takes it off each
place while that place keeps its other line (`textDecorationLineEntry`): text that
is all underlined, part of it also struck through, loses only the underline.

Inline code is the `code` intent, a mark of the characters (`runMarkEntry`), so a
caret with nothing selected puts it on the characters the slot holds and leaves
the slot itself as it was. Text with no character reads `none`, and the command
does not run.

### The highlight and the link

These two carry a value, so a press alone cannot state them:

- **Highlight** — the surfaces' swatches write `set:highlight:<color>`, and
  `toggleHighlight` (Ctrl/Cmd+Shift+H) takes the highlight off text that is all
  highlighted, whatever the colors, and otherwise puts the color picked last on all
  of it (`CanvasControllerState.lastHighlightColor`, session state that neither the
  document nor the history holds; yellow while none was picked). The colors offered
  are `HIGHLIGHT_PRESET_COLORS` (`style/highlightPresetColors.ts`), translucent so
  that the ink stays readable over them in both themes.
- **Link** — the URL is typed into `LinkField` (`ui/menu/common/LinkField/`), which
  the ObjectMenu and the sidebar share and which writes the `link` intent once, when
  what was typed is committed. `editLink` (Ctrl/Cmd+K, and the ObjectMenu's link button)
  shows the field in whichever form the chrome is in and asks for the focus on it
  (`linkFieldFocusRequest`); the field takes the focus on that request alone, never
  for having been mounted, so one coming and going while the text is typed cannot
  take the keystrokes. A selection offered no field leaves the command unable to run.

### What is not a style write

A multi-selection's aspect-ratio lock belongs to the box drawn around the
selection (`createMultiSelectGroup`), not to any object in it: session state
rather than a document field, which no `StyleEntry` can express. So it is not on
either route — the sidebar's row runs the `toggleLockAspectRatio` command, which
flips the box's own flag for a multi-selection and applies the
`lockAspectRatio` intent otherwise. The row that reports it follows the same
precedence (`getSelectedLockAspectRatio`). The mapper stays in
`INTENT_BY_PROPERTY` because the kind is part of the vocabulary, but no surface
spells the lock as a property any more.

### Performance

Slider drags apply once per pointermove frame, so the walk writes through the #213
`createCowObjects` view (O(changed) instead of an O(all objects) map spread).
The view is flattened by the settling ([State Update Flow](./06-state-update-flow.md),
"Settling"), on the gesture route and the `STYLE_INTENT` route alike — except while a
drag is open, where an uncommitted frame or preview stays a view for the drag to build on.

## What a type declares

A style that no `ObjectFeatures` flag covers — or one whose storage differs from
what the flags imply — is declared as the type's own `DeclaredStyleTable`, handed to
`ObjectTypeDefinition.styleEntries`:

```ts
export const CONTAINER_STYLE_ENTRIES = {
	headerFill: declaredFieldEntry("headerFill", "string"),
	headerHeight: declaredFieldEntry("headerHeight", "number"),
} satisfies DeclaredStyleTable<ContainerState>;
```

The table is composed over the derived one, **the declaration last**: a kind the
core vocabulary owns is _replaced_ rather than refused, which is what a type
whose storage differs from the core guess (a table's fill, which lives on
the cells) needs. A kind the vocabulary does not own is a style of that type
alone: the declaration's existence **is** the gate, so a name nobody declares
applies to nothing (fail-closed), and a declared name reaches the declaring
objects of the selection — descendants of a selected group included — and no
others. Dots in the name are the write path when the entry is given the name
alone (`declaredFieldEntry("badge.fill", …)` merges into the object's `badge`);
a connector's `label.*` kinds name their path apart, the label's slot
(`["text", "label", "fill"]`, `connectorStyleTable`). The connector also replaces
`textContent`, so that writing an empty string takes the label away as Delete does.

Every declared entry states the fields it writes (`fields`, which `declaredFieldEntry`
fills from the root of its path; `[]` when it writes nothing the document
stores), and one stating none is refused at registration — `DeclaredStyleTable`
makes it required at compile time. **Registration also refuses a field the
type's doc cannot hold**:
the admitted names are `extraKeys` plus the ones its `features` imply
(`collectStyleKeys`, and `text` unless the text type is `"pathLabel"`, whose text the
type's own `label` holds). Without that check an entry could write state
the mapper drops on the way back to the document, which no one would see until a
save.

Because registration flows through `applyObjectDefinition`, plugin shapes added
via `CanvasConfig.plugins` (see [Plugin Architecture](./12-plugin-architecture.md))
get the same capability: `declaredFieldEntry` and `DeclaredStyleTable` are exported from
`@jiscribe/canvas-sdk`, beside the helpers the engine builds its own entries from
(`objectFieldEntry` / `textSlotFieldEntry` / `runOrTextSlotEntry` / `resolveTextSlotIds`)
for a type replacing a derived kind. Connector's table is
`controllers/style/tables/connectorStyleTable.ts` (`CONNECTOR_STYLE_TABLE`); the container plugin
declares `CONTAINER_STYLE_ENTRIES` in `src/style/containerStyleEntries.ts` and hands it to
`createFrameObjectDefinition` from `@jiscribe/canvas-sdk`.

A row states the value back through `useSelectionStyle`
(`@jiscribe/canvas`), which answers what the whole selection says —
`single` / `mixed` / `none`, folded into something drawable by the
`selectionValue*` helpers — over exactly the objects a write of the same kind
would reach. Passing the table ahead of the kind
(`useSelectionStyle(CONTAINER_STYLE_ENTRIES, "headerFill")`) types the answer from the
declaration, so the row narrows nothing and the type's value type is stated once;
read by name alone the value still arrives `unknown`, for the row to narrow with
a guard of its own.

## Adding a style

| Case                                      | What to write                                                                                                                                                                                                                                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A new style of the core vocabulary        | A kind in `CoreStyleIntent`, an entry in `coreStyleTable` / `textStyleTable` under the declaration that enables it, and a mapper in `INTENT_BY_PROPERTY` — the `satisfies` over `SystemStyleName` makes any one of them alone a compile error |
| A new storage shape for an existing style | A helper in `entries/` returning the `{ apply, read }` pair, used by the table that needs it                                                                                                                                                  |
| A style belonging to one type             | One entry in that type's own `DeclaredStyleTable` — `declaredFieldEntry` for a field of its own (plus `styleEntries` in its definition, first time only), and its root field in `extraKeys`                                                   |
| A storage the derived entry gets wrong    | An entry under that very kind in the type's own table, which replaces the derived one                                                                                                                                                         |

Regression safety: `style/__tests__/toStyleIntent.test.ts` covers the
translation, and the apply side of it —
`gestures/handlers/menu/utils/__tests__/applyStyleAction.test.ts`, the one
route still carrying a name and a string — is
registry-driven — it enumerates every kind the types declare in the real bundle
wiring and checks the gate, the nested write and that the entry writes the field
it says it does. A new declaration is covered automatically; what each declared
type reads its value as is the entry's own business
(`style/__tests__/declaredFieldEntry.test.ts`), and the registration check has its own
suite (`registries/__tests__/applyObjectDefinition.style.test.ts`).

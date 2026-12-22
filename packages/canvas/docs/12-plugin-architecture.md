> 🌐 日本語版: [12-plugin-architecture.ja.md](./12-plugin-architecture.ja.md)

# Plugin Architecture

How a shape lives outside the engine. Every shape beyond the engine's built-in
primitives (the `ObjectTypes` list in
`packages/doc/src/model/objects/types/ObjectType.ts`) ships as a plugin under
`plugins/`, written against the same public API a third party would use. If the shipped shapes can be written that way, so can yours.

This document covers the contract. For the practical steps — package layout, the
authoring kit, the wiring checklist — see
[Authoring Plugins](./13-authoring-plugins.md).

## A plugin is a bundle of contributions

There is no plugin runtime. A plugin is a declaration of what to register, and the
engine's registries are the same ones the built-in types go through.

The type is `CanvasPlugin` (`packages/canvas/src/plugin/CanvasPlugin.ts`), and its
substance is `objects`: keyed by `ObjectType`, with the type's definition as the
value. `commands` is the second contribution: an array of `Command`, registered
after the built-in set in plugin declaration order and narrowed by the same
`config.commands` list.

## Strings: a declaration carries its own wording

A `Command`'s `label` is either a plain string or a `LocaleMessages<string>`, a
dictionary keyed by locale tag with `en` required. A contributed command names
itself in every language it ships, on the declaration and nowhere else;
`Stencil.label` and a stencil category's label are declared the same way. The
canvas resolves it for its `locale` — exact → language subtag (`"ja-JP"` →
`"ja"`) → `"en"`, per declaration, so a command shipping no `ja` falls back to
its own English rather than dragging the canvas back with it.

The host still has the last word: `messages.commandLabels[id]` outranks any
command's own label, core's and a plugin's alike (`resolveCommandLabel`).

What a plugin draws itself — its menu titles, its field labels — never reaches
the canvas at all. The plugin owns a `LocaleMessages` of its own and resolves it
with `useCanvasLocale` + `resolveLocaleMessages`, so there is no shared
namespace to collide in and no core key within reach.
`plugins/container-shapes/src/messages/containerMessages.ts` is the worked
example.

A host wires it in through `initialConfig`:

```tsx
<Canvas doc={doc} initialConfig={{ plugins: [stickyPlugin, umlPlugin] }} />
```

Each value of `objects` is an `ObjectTypeDefinition`
(`packages/canvas/src/plugin/ObjectTypeDefinition.ts`) carrying everything the engine
needs for that type. The doc ↔ state conversion, state validation, the rendering
component and the move / rotate behaviour are required; geometry calculators such as
the outline and the text region, and UI contributions such as stencils, menus,
properties-sidebar sections, SVG defs and selection controls, are optional. The type
definition is the authority on which fields exist. Nothing in the engine branches on
the type — everything is resolved through an `ObjectType`-keyed registry, so a plugin
type is indistinguishable from a built-in one at runtime.

`objects` being typed `Partial<Record<...>>` rather than a plain `Record` matters:
`ObjectType` is an open union, and a plugin that contributes one shape must be able
to omit the rest.

## The two halves: UI and headless

A plugin exports its contributions twice, through two entry points.

| Entry   | Exports                         | Consumers                                            |
| ------- | ------------------------------- | ---------------------------------------------------- |
| `.`     | `CanvasPlugin` (UI definitions) | `<Canvas>` hosts                                     |
| `./doc` | `CanvasDocPlugin`               | `createCanvasParser`, Node tools, VSCode diagnostics |

`CanvasDocPlugin` (`packages/doc/src/plugin/CanvasDocPlugin.ts`) has the same shape
as `CanvasPlugin`, with `ObjectDocDefinition` as the value of `objects`.

`ObjectDocDefinition` (`packages/doc/src/plugin/ObjectDocDefinition.ts`) is the
headless half of a type: what the parse layer needs to know the type exists, validate
its doc and create it from a doc (`features`, `validateDoc` and so on), plus the
metadata the schema and AI-docs generator reads. That type is the authority on which
fields exist. `ObjectTypeDefinition` adds the UI-layer contracts to it and carries
every doc field over untouched — `textRegion` included — which is why a full
`CanvasPlugin` is **structurally assignable** to `CanvasDocPlugin`: one `plugins`
array feeds both `<Canvas>` and the parser.

The doc's `textRegion` is the headless answer (the overflow checks, the
auto-height measurement), not what the canvas draws with; a `"body"` /
`"source"` type has to declare one, and a `"label"` / `"innerLabel"` type none. A type places its
text on the canvas through
the `"textSlot"` part kind's `region` (`(state, slotId) => Rect`, one slot at a
time) or `regions` (`(state) => Record<slotId, Rect>`, every slot in one call),
built with `createTextSlotPartKindDefinition({ region })` /
`createTextSlotPartKindDefinition({ regions })` and declared in `partKinds`;
`createFrameObjectDefinition({ textRegion })` builds the former for you. The frame
renderer asks the kind's `regions` once per render for every slot rather than once
per slot, so a type whose one slot cannot be placed without laying out the rest
(the table's cells, the record's compartments) lays itself out once. Both answer
in local coordinates (origin at the shape center, top-left based), and `regions`
must hold every key of `state.text`. Registration wraps whichever kind is
registered so the whole box stands in where it declares neither and the object's
`textVerticalBasis` goes on top; a kind declaring both is refused when built.

The split exists so a consumer that only validates documents never loads React.
The VSCode extension's diagnostics provider and the MCP server both parse
`.jis` in a Node process; importing a plugin's `.` entry would drag React,
`@emotion` and the whole rendering layer into their bundle. So plugins keep
`./doc` free of them, and ESLint enforces it (see
[Authoring Plugins](./13-authoring-plugins.md#boundaries-the-linter-enforces)).

The parser is instantiated per configuration:

```ts
const parser = createCanvasParser({ plugins: [stickyDocPlugin, umlDocPlugin] });
const result = parser.parse(text);
```

`presetDefinitions` defaults to `builtinObjectDocDefinitions`, the record of every
built-in type. To replace a built-in with your own, pass a `presetDefinitions` with
that type filtered out and add yours through `plugins` — except the group, whose
`features` declare what a plugin's may not (below). Calling `createCanvasParser()`
with no config gives the default configuration: every built-in type and nothing else.

## Lifecycle and conflict rules

- **Applied once at mount, immutable afterwards.** `initialConfig` is read-once;
  changing the plugin set means remounting with a new React `key`. Dynamic
  enable/disable is a non-goal: a document can contain objects of a type that was
  just unregistered, and there is no coherent answer for what should happen to them.
- **Merge order** is `presetDefinitions` → `plugins` in declaration order.
- **A duplicate type, or a duplicate command id, throws at construction.** Not
  last-wins — an accidental collision between two plugins fails loudly instead of
  silently changing which shape renders or which command a menu entry runs.
  Deliberate replacement is expressed as removal plus addition.
- **A plugin's type declaring `features.children` or `geometry: "none"` throws at
  construction**, in the parser and in `<Canvas>` alike. `children` says the type
  holds child objects in a `children` array, which the walks over the object tree
  descend into; `"none"` says it has no box of its own and takes one from its
  children. Holding children is open to the built-in types only. So are the
  field names the core keeps children under: a plugin's type naming `children`
  or `childIds` in its `extraKeys` throws the same way.
- **A plugin's type declaring `geometry: "poly"` or `"route"` throws at
  construction** too. Both hold the type's coordinates as a `points` array:
  `"poly"` is a shape whose vertices may carry `handleIn` / `handleOut`, bending
  its segments into cubic Béziers (the polygon and the polyline), and `"route"`
  the waypoints a line passes through, bare points (the connector). The mapper
  and state validator such a type is built from are the canvas's own and are not
  exported through `@jiscribe/canvas-sdk`, so a type held as points is open to
  the built-in types only.
- **A frame type turns only if it declares `turnAndFlip`.** `features.transform`
  is read per flag (`readTransformFeatures`): `{ turnAndFlip: true }` or `true`
  gives the type `rotation` / `flipX` / `flipY`; left out, its doc and state
  carry none, it is drawn, resized, snapped and anchored as an unturned frame,
  and a selection holding one, at any depth, offers no rotation and stops a
  resize at the opposite edge instead of flipping. `aspectLock` gives the
  `lockAspectRatio` switch, and `true` gives both flags. A polyline or a
  polygon turns by its points and the group by its members, whatever they
  declare.
- **A shared key binding is resolved by `canExecute`, contributed commands
  first.** Several commands may claim the same keystroke; it goes to the first one
  that reports itself available, and to the browser when none does. Commands a
  plugin contributes are asked before the built-ins, so a contributed command
  takes a built-in key whenever its `canExecute` is true (the table's bare arrows
  move the cell selection instead of nudging the table). A plugin must therefore
  keep `canExecute` narrow to the context it owns. Among the built-ins, commands
  sharing a binding must be available in mutually exclusive contexts — the sweep
  in `initializeCommands.exclusivity.test.ts` holds them to it.
- Adding plugins does not move the validation boundary: the parser remains the one
  place documents are checked, and everything past it assumes valid input
  ([Design Philosophy](./01-design-philosophy.md)).

## The public surface

The main entries. The full set, `./testing*` and the like included, is each
package's `package.json` `exports`.

```
@jiscribe/canvas              Canvas and its props, the type vocabulary, registration,
                              the base implementations and presentation parts
@jiscribe/doc                 headless: the document model, parser and doc ops, and the
                              doc-side parts shapes are built from
@jiscribe/canvas-sdk          the plugin-facing surface (names what it passes on from
                              @jiscribe/canvas + kit)
@jiscribe/canvas-sdk/doc      headless counterpart (names what it passes on from
                              @jiscribe/doc + kit)
@jiscribe/canvas-sdk/tools    headless: the contract a plugin offers AI tools through
                              (re-exports @jiscribe/ai-tools-sdk)
```

The two headless entries are a package of their own. `@jiscribe/canvas` has no
headless subpath of its own: a Node tool that wants the document layer names
`@jiscribe/doc`, and a plugin `@jiscribe/canvas-sdk/doc`, which is where ESLint
points them.

**Plugins never import `@jiscribe/canvas` or `@jiscribe/doc` directly.**
`@jiscribe/canvas-sdk` names, one by one, the parts of them a plugin may use, and
adds the parts only plugins use, so it is the single supported surface for shape
authoring — and the one place to look when deciding what a plugin is allowed to
depend on. A name the two packages export for plugins but the SDK does not pass on
yet is added to its list (`src/index.ts` / `src/doc.ts`) when a plugin first needs
it. ESLint rejects both packages from `plugins/*/src/**` and `plugins/*/e2e/**`.

## State ownership: uncontrolled, with handles

The canvas owns its state. Hosts read through subscriptions and write through an
imperative handle on the `ref`:

```tsx
const canvasRef = useRef<CanvasHandle>(null);

canvasRef.current?.viewport.setViewport(next);
canvasRef.current?.selection.select(ids);
await canvasRef.current?.export.toSvgString();
```

The handle also reads back what the canvas made of the document — the part no
`CanvasDoc` holds: `measure` (how a text wrapped and whether it still fits, what
a shape draws outside its box, the route a connector took, which shapes overlap,
what is drawn at a point), `history` (the undo stack, with `mark` / `revertTo` to
roll a whole batch of edits back), and `interaction` (whether the user is
mid-gesture, which is when an external write would be destructive); see
`packages/canvas/src/controllers/handles/CanvasHandle.ts`. Editing the
document itself needs no canvas and belongs to `createDocOps` in the headless
`@jiscribe/doc`.

Lifting state into the host (controlled props) was considered and rejected:

1. **It fights the performance model.** `CanvasState` updates every frame during a
   drag, batched on RAF. Routing that through host state makes rendering
   performance a property of the host's implementation — the API would be slow when
   used the obvious way.
2. **There is a worked example of the failure.** The viewport was controlled once
   and oscillated; splitting it into an imperative `setViewport` plus an observed
   `onViewportChange` fixed it. Controlling everything reintroduces that class of
   bug across the board.
3. **It fixes the entire internal shape as public contract.** `CanvasState` includes
   transient fields such as the gesture-start snapshot. A handle exposes a chosen
   set of verbs and keeps the representation private, so encapsulation is stronger,
   not weaker.

The distinction is between state and commands: declarative props suit steady state,
while one-shot transitions (change the selection, apply a patch, undo) suit
commands. Placing an imperative façade at an engine boundary is the common shape —
tldraw's `Editor`, Excalidraw's `excalidrawAPI`, a React Flow instance, CodeMirror's
`EditorView`.

Guardrails that keep the handle from decaying into a state dump:

- Keep the vocabulary to a few domain verbs. Do not grow getters for internal state,
  which would be state exposure with none of the benefits.
- Implement every method as a dispatch to the existing reducer. No side channel
  around the pure state transitions.
- Return reads through subscriptions, so only the write path is imperative.
- Document each method's effect on history and commit boundaries as part of the
  contract.

## Conventions a plugin must follow

**Type ids.** `ObjectType` is an open union. Prefix a vendor namespace
(`vendor:shape`) if the shape is not meant to be a candidate for the shared
vocabulary — a duplicate id against a built-in or another plugin throws.

**`svgDefs`.** Filters, gradients and markers referenced through `url(#…)` are
declared on the definition and rendered into the canvas-wide `<defs>` **once per
type**, even when zero objects of that type exist, so the reference target never
disappears. SVG ids are document-global and the registry cannot scope them, so
**prefix the id with the type name** (`sticky-shadow`). A host's `objectTypes`
narrows the built-in types only: a plugin's types, and their `svgDefs` with them, are
always registered once the plugin is in `plugins`. Export clones the live SVG, so
plugin-provided defs are included automatically.

**`textMeasurer`** (`features.text: "source"`). `measure.textSlot` measures a
slot as plain text with `layoutVisualLines`, which is wrong for a body the type
draws itself (Markdown: headings at `em` multiples, block margins, tables). Such a
type declares `textMeasurer` (`ObjectTextMeasurer`), which lays the body out the
way its overlay draws it — `measureTextOverlayContent` renders it into the same
`TextOverlayFrame` off screen — and returns its size with `lineCount: null`. Core
adds the region and the overflow verdict, so the answer is shaped like every
other type's. It runs in the browser only, when a host asks.

**Text slots** (`features.text: "slots"`). Do not use integer-like slot ids
(`"0"`, `"1"`). JavaScript enumerates integer-like own keys in ascending numeric
order before insertion order, so the key order of `state.text` — which decides the
default slot for Enter-to-edit and the render order — would stop reflecting the
shape's intent. The parser rejects such an id, so a document carrying one does not
load.

**`menu`.** Optional, with three meanings: omitted derives the default menu from
`features`; a declared array replaces it entirely; `[]` means no menu. The
derivation rules are defined by `createDefaultMenu` and its unit tests. An item a
plugin draws itself is `{ type: "custom"; id; component }` (`CustomItem`), handed
`ObjectMenuItemProps`; it is dropped while a picked part narrows the menu, unless
it names that kind in `pickedPartKinds` — the same rule as the sidebar's custom
rows below. A button of its own takes the built-in buttons' look from
`ObjectMenuButton` inside `ObjectMenuItemPositioner`; one that runs a command is
named by `resolveCommandLabel`, with the key from `getPlatformShortcuts` /
`formatShortcut`, and runs it through `commandAction` (the table's Insert
section).

**`propertyPanel`.** The properties sidebar's sections, with the same three
meanings: omitted derives them from `features`; a declared array replaces them
entirely; `[]` means no sections. The derivation rules are defined by
`createDefaultPropertyPanel` and its unit tests. Derived or declared,
`derivePropertyPanel` then appends the auto-height row to the layout section and
the vertical-basis row to the text section for every type whose definition
implies them, so a declaration need not list either. A declaration composes the
built-in row kinds and, where none of them fits, rows of the type's own.

**`propertyPanel` custom rows.** A row a plugin draws itself is
`{ type: "custom"; id; component }` (`PropertyPanelCustomItem`) among the built-in
ones, the same shape the ObjectMenu's custom item has. What the component receives
is `PropertyPanelItemProps` and nothing else: the slice of the selection, plus
`onStyleIntent` for a style and `onTransformUpdate` for a number of the
frame (both types live in
`packages/canvas/src/controllers/ui/menu/PropertyPanel/PropertyPanelTypes.ts`) —
never the controller state the built-in rows read. What it may import is the
properties sidebar UI kit `@jiscribe/canvas` exports (to a plugin, through
`@jiscribe/canvas-sdk`): `PropertyRow` for the label column every row
shares, input controls such as `PropertyNumberField` / `PropertyColorField` for the
control beside it, and `PropertyCheckbox`, which is a row of its own (the box with
its label to the right, from the section's left edge). The exports of
`packages/canvas/src/index.ts` are the authority on what the kit holds. The
value the row _states_ comes from the kit's one read API,
`useSelectionStyle(name)`: it answers what the whole selection says about that
property — over exactly the objects a write of the same name would reach — which
is what lets a plugin row be mixed the way a built-in one is (see
[Style System](./10-style-properties.md)). A row of a property its own type
declared passes that type's table ahead of the kind
(`useSelectionStyle(CONTAINER_STYLE_ENTRIES, "headerFill")`), which types the answer from
the declaration. Writing is the mirror of it: `onStyleIntent(intent, commit)`
takes the edit stated rather than a name and a string, and a type's own kind is
stated as `{ kind, value }` — the declared name, and the value either typed as
the declaration holds it or left as the transport string. Two rules to know
before writing one:

- The `id` is what the multi-type merge matches the row by, so two types offering
  the same row must spell it the same way; a selection mixing types that spell it
  differently drops it, exactly as a built-in kind only one of them offers is
  dropped.
- While a part is picked whose kind declares the style kinds it receives
  (`styleIntentKinds`, under `partKinds` below) — a text slot, including the one a
  shape's open text editor keeps picked — the sidebar keeps the built-in rows
  raising only those kinds, and drops custom rows, which cannot say what they
  edit. A custom row that applies to a pick names the picked kinds it stays
  under in `pickedPartKinds`
  (the table's Insert row: `row`, `column`, `textSlot`); its buttons run commands
  the way the built-in Arrange section does, with `PropertyCommandGrid` /
  `PropertyCommandButton`, `resolveCommandLabel` and `commandAction`. The
  ObjectMenu narrows its items by the same rule.

**Section visibility (`propertyPanel` and `menu`).** A section of either may carry
`isShown(selection)`, asked with the slice of the selection its rows read
(`PropertyPanelSelection` / `ObjectMenuSelection`). It is asked of each selected
type's sections before they are merged, so a section one of the selected types
turns down is not offered for the selection, whichever type comes first. A section
every row of which would return null needs it: the rows leave on their own, but the
accordion heading would stay behind over an empty body. Core's own use is the
connector's text sections on both surfaces and its Label and Label border sidebar
sections, offered only once the label has text. Omitted means always offered.

`plugins/container-shapes` is the worked example: it declares both of its own
styles as a table of its own (`src/style/containerStyleEntries.ts`), handed to
`createFrameObjectDefinition` as `styleEntries`:

```ts
export const CONTAINER_STYLE_ENTRIES = {
	headerFill: declaredFieldEntry("headerFill", "string"),
	headerHeight: declaredFieldEntry("headerHeight", "number"),
} satisfies DeclaredStyleTable<ContainerState>;
```

Every entry of a declared table states the fields it writes (`fields`, `[]`
when it writes nothing the document stores), and one stating none is refused at
registration; `declaredFieldEntry` states it for you.

Its `header-fill` row states `headerFill` through `onStyleIntent` from a
`PropertyColorField`, sitting under the body color in the Fill section, and its
`header-height` row states `headerHeight` from a `PropertyNumberField` under the
size in the Layout section; both state their current value through
`useSelectionStyle(CONTAINER_STYLE_ENTRIES, …)`, which types it from that declaration, and
take their wording from the plugin's own dictionary.

A declared kind replaces the one `features` derive, which is how a type changes
where a core kind lands. `plugins/table-shape` declares `fill` again to route it
by the pick: its own background with nothing picked, the `fill` of the cells the
pick reaches otherwise (`resolveTextSlotIds`, the same answer the text entries ask —
see `textSlotIds` under `partKinds` below):

```ts
const TABLE_STYLE_ENTRIES = {
	fill: tableFillEntry,
} satisfies DeclaredStyleTable<TableState>;
```

Which slots a text style reaches is not a table's to declare: the core text
entries already follow the picked kind's `textSlotIds`, so the table declares no text
kind of its own.

**Commands.** A contributed command's `execute` is the whole of its transition,
and that includes saying it edited the document: return the state through
`commitEdit(state)` (from `@jiscribe/canvas`, so through
`@jiscribe/canvas-sdk`). The reducer records a history entry and raises a save
off the `commitVersion` it advances. The settling after `execute` fits the ancestor
group frames, the content-sized boxes and the part selection
([State Update Flow](./06-state-update-flow.md#settling)), but never commits — a command that changes the document without `commitEdit` leaves
nothing to undo and nothing saved. A command that only moves the selection
returns its state as it is.

**i18n.** A contributed command declares its own `label` per locale. Everything
the plugin draws itself comes from a dictionary the plugin owns, resolved
through `useCanvasLocale` / `resolveLocaleMessages`. Plugin vocabulary is never
added to the core message keys.

**`selectionControls`.** A plain declaration (`SelectionControlDefinition`: a
`Component` that draws the handles, paired with a `handle` that interprets the
gesture) — no base class. `handle` receives the object's own information (current frame plus the
gesture-start snapshot) and the cursor, and nothing else; deriving the
`data-action` the handles carry (`selection:<objectType>:<name>`, handed to the
`Component` as its `action` prop, with a `:<sub>` suffix read back as
`SelectionControlEvent.subAction`), snapshot guarding, copy-on-write write-back and edge-scroll release are handled by an
internal adapter.

`handle` is called only for the event kinds listed in `events`, which defaults to
drag / dragEnd (`DEFAULT_SELECTION_CONTROL_EVENTS`). Listing `"click"` /
`"doubleClick"` delivers presses that never moved as well; those events carry no
`start` / `delta`. It returns `{ object?, selection? }`: `object` replaces the
control's own object (committed at once for a click; a drag is committed by core
once, at dragEnd, whether or not `events` offers dragEnd or its `handle` returns
an object there, as long as some drag frame wrote the object), and
`selection` is the part selection on that object (`null` clears it, omitted
leaves it). A `selection` whose `kind` the type does not declare in `partKinds`
is dropped, and a click that returns only a selection is not an edit. The part
selection standing on the object reaches the `Component` as `selectedPart`, so a
handle can draw itself selected, and `handle` as `context.selectedPart`, so a
modifier click (`event.mods`) can grow or trim the pick rather than replace it. The `Component` is not rendered while the
object is being moved or resized through a transform handle (as the connection
anchors are not); a control's own drag keeps it drawn.

Presses go to whatever is drawn on top, so `layer` decides where the handles
stand against the selection outline and the core handles — the connector
endpoints, the transform frame's handles and rotation, the connection anchors
and the vertices. From the bottom: `"belowOutline"` under the outline (the
outlines of picked parts included), `"belowHandles"` over the outline and under
the core handles, `"aboveHandles"` (the default) over those. The outline takes
no press, and within a layer the control declared later in `selectionControls`
takes the press. Put a control below the handles when it lies along an edge a
handle sits on but can be pressed elsewhere too — a hit strip running an edge's
full length (the table's boundaries and trailing edges). Put it below the
outline as well when it touches the outline and loses nothing by being drawn
under it — a grip or heading hugging the object's edge (the table's track and
corner grips). Keep it above when it is the only way to drag what it drags and
may land on a handle's spot.

**`settleSteps`.** Steps the canvas settles every edit with, for a value the type
derives from other objects — the built-in connector registers one aligning its
vertices to the shapes it joins, and the built-in group one removing a group an edit
emptied and dissolving one an edit left with a single member, and one fitting a
group's frame to its children. Each is a `SettleStep` (`kind` plus `settle(state,
context)`, typed in `@jiscribe/canvas`); the reducer runs every registered
step after each transition, kind by kind in `SETTLE_KINDS` order, on every drag frame
too (see [State Update Flow](./06-state-update-flow.md#settling)). A step sees the
whole state, not only its type's objects. It returns the state it received when
nothing changes and its own result unchanged when run on it again, does not rely on
another step of its kind, and finds what changed from the copy-on-write view rather
than walking the document wherever it can. A step naming a kind outside
`SETTLE_KINDS` throws when the canvas is built.

**`partKinds`.** One `ObjectPartKindDefinition` per part-id namespace (`kind`) the type
divides its objects into, stating `has` — whether an id still names a part of
that object — and `delete`. Core treats a part id as an opaque string and hands
it back to the type, so only the type knows what `"3"` or `"cell:2,1"` means;
omitted means the object is indivisible and Delete falls through to it as a
whole. `delete` answers `{ object, connectPointRemap? }`, or null to refuse:
a deletion that renumbers or removes connect points (an ER entity's columns)
says where each one goes, keyed by its old id, and core moves the connector
ends owned by the object in the same undo step — the map an AI tool's
`connectPointRemap` carries, applied on the canvas by
`remapConnectorEnds`. The built-in `vertex` kind is the worked example: polyline, polygon and
connector each declare it with the vertex floor below which deletion is refused.
A text edit whose commit takes a slot away — the `"textSlot"` kind's `has`
true before the commit and false after it (a connector's label emptied) —
lands as a Delete of that slot would, the kind's `delete` asked with the
object as it stood; one refusing or declaring none has the written text kept.
Every type with a `features.text` is given the `"textSlot"` kind without
declaring anything, its part ids being the keys of its own `text` (`body` alone
for a one-body type, which is the slot its open text editor keeps picked), and
a `"pathLabel"` type — the connector alone, refused for any other — the label's
own kind, which places it along the routed path; declaring
`"textSlot"` yourself replaces that one rather than colliding with it; spread
`createTextSlotPartKindDefinition()` to keep what core derives and add
only what it cannot (the table adds a `range`, a `delete`, a `copy` and a
`paste`, and the fill to its `styleIntentKinds`), and pass it `region` / `regions` to place the slots.
Either way core wraps the registered kind's `region` / `regions` with the
whole-box fallback and the vertical basis, so a slot is outlined where it is
drawn and edited.

Six optional members bear on selection:

- `region` — the part's box inside its owner's own box, in the owner's local
  coordinates, worked out from the owner alone. A kind that declares it (or
  `place`) has a box drawn around every selected part, in place of the owner's
  own outline. A part answering null is not outlined. While any box is drawn
  the transform handles are hidden, since they would compete with it.
  `vertex` declares none (a vertex has handles of its own), so it neither draws
  a box nor hides the handles. Answered for an owner with a transformed box
  only; the drawing side asks it too
- `regions` — every part's box in one call, keyed by part id, in the same
  coordinates as `region`, for a kind whose one part cannot be placed without
  laying out the rest (the table's cells); a `"textSlot"` kind declaring no
  `region` answers each slot's `region` from it, and a kind declaring both
  answers the same boxes from each
- `place` — where the part sits on the canvas, for a kind whose parts are not
  laid out inside a box of the owner's own: `{ region, transform }`, the box
  and the transform that carries it to world coordinates, or null for a part
  with no place right now. Its third argument, `context: { objects }`
  (`ObjectPartPlacementContext`), is what a part placed against other objects
  is worked out from. The connector's label is such a kind: its `"textSlot"`
  kind declares `place` alone, answering the label's box along the path routed
  between the objects its ends sit on, in world coordinates under the identity
  transform. Omitted, the place is `region` carried by the owner's transform;
  a kind declaring `region` alone on a type with no transformed box throws
  when one of its parts is placed.
  Every reader of a part's place — the part outline, the editor's placement,
  the object menu's position and the reveal of a picked part — asks through
  the registry's `resolvePlacement`, which makes that choice
- `list` — every part id the object currently holds, in the order Tab walks them;
  it is also the order the linear default resolves a Shift-click range in (the
  run between the anchor and the focus)
- `range` — the parts a range from an anchor to a focus covers, for a type whose
  parts are not laid out in one line (a table's cells, where the run is the
  rectangle the two corners span); omitted means the run over `list`. Every
  returned id must pass `has`, in the type's own order, and the list may not be
  empty — a range covers at least its focus
- `multiPick` — true lets a Ctrl / Meta-click on a part of the picked kind add
  it to the pick as a range of its own or take it out, a range it sat inside
  being broken into the parts it still covers (through `range` or `list`);
  omitted means a Ctrl / Meta-click toggles the owner as a whole. The
  `"textSlot"` kind declares it, `vertex` does not

One more bears on the open text editor:

- `extend` — asked of the `"textSlot"` kind alone, when Tab in the editor
  leaves the last slot: it returns `{ object, landingPartId? }`, `object` being
  the object grown by parts after the last one `list` names, every part it held
  kept under its id. The step lands on `landingPartId` instead of wrapping to
  the first slot, or on the first new part when it is omitted; a
  `landingPartId` that is not one of the new parts throws. The grown object is
  settled by the type's content resizer like any structural edit and joins the
  slot's commit in one undo step. Null or omitted wraps, and Shift+Tab and Tab
  outside the editor always do. The table declares it to append a row styled as
  its last one; the ER entity appends a column and lands on its name, past the
  key

Two more bear on styling a pick:

- `styleIntentKinds` — the style kinds a pick of this kind receives, core kinds and the
  type's own alike. Declared, the picked kind is what the ObjectMenu and the
  sidebar answer to: they keep the built-in controls raising only these kinds,
  drop the rest and every custom item not naming the kind in `pickedPartKinds`,
  and hide the system sections and the
  Meta section. Omitted, a pick of the kind leaves the object the subject of
  every control (`vertex`). The `"textSlot"` kind core gives declares the text
  kinds (`TEXT_STYLE_INTENT_KINDS`)
- `textSlotIds` — the text slots a pick of this kind reaches, handed the ids it
  covers with its ranges already expanded. The text entries write and read those
  slots (`resolveTextSlotIds`); omitted, a pick reaches every slot the type's
  `"textSlot"` kind lists. The `"textSlot"`
  kind answers with the picked slots themselves

The table's `row` and `column` declare both: a track pick receives the text kinds
and `fill`, as a cell pick does, and reaches the cells the tracks run through —
so a color or a bold chosen with a row picked lands on that row's cells, and the
menu offers the text and background controls, without the table declaring any
text style kind of its own. `fillOpacity` is not among them, being the table
background's alone, so its row is hidden under any pick.

Two more bear on the clipboard:

- `copy` — what Copy and Cut put on the clipboard while parts of the kind are
  picked: `{ text, data?, html? }` (`ObjectPartClipboardContent`), `text` going to the
  system clipboard as text/plain, `html` beside it as text/html for spreadsheets
  and other applications reading styled tables (up to `PART_CLIPBOARD_MAX_BYTES`),
  and `data` kept for a paste back into the same
  type, written beside the text in a format of jiscribe's own that other tabs,
  windows and hosts read (Chromium-based browsers, up to `PART_CLIPBOARD_MAX_BYTES`
  of JSON) — and
  that any other application or page can read too. It is handed the pick as `ObjectPartPick` — the `ranges` as the selection
  holds them, the last the active one, and the `partIds` they cover. `data` has to
  come through a JSON round trip unchanged. Cut then empties the same parts
  through `delete`, keeping the pick while `list` names the same parts as before,
  and copies alone for a kind declaring no `delete`. Null refuses: Copy and Cut do
  nothing. Omitted, they act on the object as a whole
- `paste` — writes the clipboard into the object at the pick, handed
  `ObjectPartPasteContent`: the copy's `data` (and the kind it came from, as
  `sourcePartKind`) when the system clipboard carries a copy from the same type in
  jiscribe's format, or still holds the text a copy from the same type on this
  screen wrote; otherwise the text of another application, when it is not
  empty, with the clipboard's text/html as `html` (or, for this screen's copy that
  gave no `data`, the copy's own `html`). The `data` may come from another screen or any page writing that format,
  so the kind validates it before reading it; the `html` is untrusted markup, to be
  parsed inertly (`DOMParser`) and never inserted into the page. It returns `{ object, pickedRanges? }`, the ranges to pick afterwards
  (omitted keeps the pick), and the object is settled like a part deletion in one
  undo step. Null refuses. Omitted, or with canvas objects on the clipboard, Paste
  pastes objects

The table's cells declare both: the picked rectangle is copied as tab-separated
text a spreadsheet pastes, as an HTML table carrying each cell's fill, weight,
style, decoration, text color and alignment, and as the cells themselves — runs,
typography and fill — for a paste into a table. A paste of text replaces the text,
each cell keeping its own formatting under whatever of those six the `html` beside
the text gives it (a spreadsheet's white fill and black text, its defaults, left
out). A paste
is written from the active range's upper-left cell, rows and columns appended for
what runs past the table, and one value pasted over several cells fills them all.
Its `row` and `column` declare neither, so Copy over a track pick copies the table.

A kind's name is an identifier (a letter, then letters, digits, `_` or `-`), so
the first `:` separates it from the id in the `<kind>:<partId>` address a part's
element carries in its `data-part`
(`rendering/objects/utils/partAddress.ts`). Marking the element is
all a part takes to be pickable: core parses the address, checks it against the
kind's `has` and writes the selection (`selectPartByClick`). For text slots the
builder is `textSlotPart`, exported from `@jiscribe/canvas`.

`data-part` carries nothing but such addresses. An element whose press starts
something — a menu row, a selection-control handle — carries a `data-action`
instead, built for menus with `commandAction` / `toggleAction` / `setAction` /
`sliderAction` from `@jiscribe/canvas` (the grammar is in
`04-gesture-system.md`).

## What is not extensible yet

Honest limits, so you do not design against something that is not there.

| Area                             | Current state                                                                                                                                                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Built-in UI                      | ObjectMenu / ContextMenu mount unconditionally; a host has no way to hide or replace them (the Toolbar can be hidden with `toolbar.show: false` and recomposed with `toolbar.sections`)                            |
| UI slots                         | Only the toolbar's `{ type: "slot" }` items. No slot for an overlay layer; the properties sidebar takes a component only as a row of a section a type declares, not as a panel of its own                          |
| Fine-grained property write-back | The handle has no `updateProperties`. Replacing the `doc` prop is treated as an external change: it resets the selection and cuts the history boundary, so it is not an editing path                               |
| Interaction tuning               | Snap thresholds and similar constants are hardcoded. Edge scrolling and pan/zoom cannot be disabled from outside                                                                                                   |
| Command shortcuts                | A plugin contributes commands (`CanvasPlugin.commands`) and can claim a binding an existing command also holds, but it cannot rebind or unbind that command's own shortcut                                         |
| ObjectMenu item kinds            | The built-in kinds are a fixed switch; only `custom` component items are data-driven                                                                                                                               |
| Properties sidebar item kinds    | The built-in kinds are a fixed lookup; only `custom` component rows are data-driven, and one is dropped while a picked part narrows the sidebar (`styleIntentKinds`) unless it names that kind (`pickedPartKinds`) |

What _is_ fully available: adding shape types with their own doc schema, validation,
rendering, stencils, menus, properties-sidebar sections, style properties,
outline/snap behaviour, type-specific
selection controls, shared SVG defs, commands of their own, and their own i18n —
all from an external package. A command is written against `Command` from
`@jiscribe/canvas-sdk`, which carries the controller state and the registry
bundle it is handed.

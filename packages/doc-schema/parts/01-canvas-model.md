## The canvas

- The canvas is an **infinite plane**. Coordinates follow the SVG convention: **x increases to the right, y increases downward** (the opposite of math; screen coordinates). Unit is **px**.
- Coordinate values are arbitrary (**negatives are allowed**). The origin `(0, 0)` is **not** pinned to the top-left of the screen (the view pans and zooms).
- Objects have a **stacking order** (z-order): one is drawn on top of another, and overlapping is allowed.
- Nothing is laid out by itself, except what a `flow` stacks (see "`flow` — a column for a document body"). A diagram whose structure the connectors give (a process, an architecture, dependencies, states, classes, entities) is arranged by `layout_objects` once its nodes and connectors are in; everything else you place yourself (see "Layout").

## Colors, lines, fill and text

- Colors (`stroke` / `fontColor` / `fill`): a CSS color string, or `"auto"` to follow the editor theme. `"auto"` is the default for `stroke` / `fontColor` (resolved to the theme foreground) and adapts to light/dark; `fill` defaults to `"transparent"`. Prefer `"auto"` (or omit the field) unless a specific color is needed.
- Stroke: `stroke` (color, default `"auto"`), `strokeWidth` (default 2), `strokeDashType`: `"solid"`/`"dashed"`/`"dotted"`, `strokeOpacity` (0–1, default 1)
- Fill: `fill` (default `"transparent"`), `fillOpacity` (0–1, default 1)
- Text (every box shape, and `text`): `text`, `textAlign`: `"left"`/`"center"`/`"right"`, `verticalAlign`: `"top"`/`"middle"`/`"bottom"`, `fontColor` (default `"auto"`), `fontSize` (default 16). Where inside a shape the text lands differs by type — see "Where text is drawn". A shape that draws its text as a label below the box takes no `verticalAlign` (the label's box is sized from its text, leaving nothing to align within) and takes `labelFill` instead: the color painted behind the label, default `"auto"`, which knocks out connectors running under it in the page's color, or in the fill of the container / AWS group its center lies in.

## Arrows and relationship notation

- Arrows `startArrow`/`endArrow`: `"None"` / `"FilledTriangle"` (standard arrow) / `"OpenArrow"` / `"HollowTriangle"` / `"FilledDiamond"` / `"HollowDiamond"` / `"ConcaveTriangle"` / `"Circle"` / `"HollowCircle"` / `"Cross"`
- UML relationships combine an arrow with `strokeDashType`: generalization = `"HollowTriangle"` + solid, realization = `"HollowTriangle"` + `"dashed"`, dependency = `"OpenArrow"` + `"dashed"`, association = `"OpenArrow"` + solid, aggregation = `"HollowDiamond"`, composition = `"FilledDiamond"`, non-navigable end = `"Cross"`
- Two further UML ends are circles rather than heads: `"Circle"` (filled) is an owned association end, and is also the endpoint of a lost / found message in a sequence diagram; `"HollowCircle"` (unfilled) is a provided interface — the lollipop
- `"ConcaveTriangle"` is a filled triangle with a notch cut into the middle of its base (a swallowtail). It belongs to no notation — reach for it only when a plain arrow needs a silhouette of its own
- ER cardinality (crow's foot notation) goes on the end nearest the entity it describes: `"CrowFootMany"` (many) / `"CrowFootOneMany"` (`1..*`) / `"CrowFootZeroMany"` (`0..*`) / `"CrowFootOne"` (`1..1`) / `"CrowFootZeroOne"` (`0..1`). A one-to-many relationship therefore sets **both** ends, e.g. `"startArrow": "CrowFootOne"` with `"endArrow": "CrowFootZeroMany"`
- Arrowhead size: each head is drawn `9 × strokeWidth × arrowScale` px, so `arrowScale` (on polyline and connector, shared by both ends) is the multiplier on the size the line width alone gives — `0.2` to `4`, `1` when omitted. `1.5` makes the heads clearly larger, `0.6` keeps them modest on a thick line, and ER cardinality marks read well at `1.3` to `1.5`. The heads' outline stays at `strokeWidth` down to `arrowScale` `0.5` and thins with the head below it

## Styling part of a text

A shape's typography (`fontSize`, `fontColor`, `fontWeight`, …) applies to its
whole text. To draw **part** of it differently — one bold word, one phrase in red
— that `text` becomes a list of runs instead of a single body: each run is
`{ "text": "..." }` plus the fields it overrides, and the runs are concatenated in
order to form the text.

- A run is
  `TextRun = { "text": "...", fontColor?, fontSize?, fontFamily?, fontWeight?, fontStyle?, textDecoration? }`
  — the characters plus any of those six typography fields.
  `textAlign` / `verticalAlign` place the whole text, so they stay on the shape
  (or on the record slot) and are not run fields.
- The runs' `text` values, concatenated in order, **are** the body's characters.
  There are no offsets or lengths to compute: cut the string where the styling
  changes and write the pieces out in order.
- A run carries only the difference: every field it leaves unset is drawn with
  the shape's (or the slot's) own typography.
- Use a plain text unless part of it has to be drawn differently. A text drawn in
  one style is a plain string — that is the form every reader expects, and runs
  are noise on it.
- Non-canonical runs are normalized on write: a run list in which nothing is
  styled collapses back to a plain string, adjacent runs drawn alike merge, and
  empty runs drop. Prefer writing clean runs, but the file is not rejected for
  them.
- The same applies inside a `record`: a band's text and each row of a compartment
  take either form. So does a connector's `label.text`.
- `markdown` is the exception: its text is Markdown source, so it is always a
  plain string and its emphasis is written in the syntax (`**bold**`).

## Shapes that carry structured content

### `record` — a titled box with compartments

Use `record` for a **titled box with compartments of rows**: a UML class, a DTO,
an ontology concept with its properties. An ER entity is `erEntity`, not a
`record`. Its text is not one body but a
set of named slots: the title goes in the `name` slot, and a compartment holds
**one entry per row** (never a newline inside an entry).

**Which slots you write is what gives the box its compartments.** There are four:
`stereotype`, `name` (always drawn), `attributes`, and `operations`, stacked in
that order. Leave a slot out entirely and the box does not have it. `stereotype`
is an optional thin band above the title — write it for an interface, an abstract
class, or an enum (`<<interface>>`); no divider separates it from `name`, so the
two read as one header. A UML class adds the `operations` slot; a DTO or a value
object leaves it out and stays two-compartment.

An empty row list is not the same as an absent slot: an empty `operations`
compartment is still drawn, which is how you say "this class has no operations"
rather than "this box has no operations compartment".

`name` and `stereotype` are each **one body** of text, never a list of rows and
never empty as a list (an empty title is `""`).

Each slot carries **its own** typography (`textAlign` / `verticalAlign` /
`fontColor` / `fontSize` / `fontFamily` / `fontWeight` / `fontStyle` /
`textDecoration`, all optional); a `record` has **no shape-wide** text fields.
Slot defaults follow what the slot is for — the `stereotype` and `name` bands are
centered (and `name` is bold), the row compartments are `textAlign` `"left"` /
`verticalAlign` `"top"`, and every slot is `fontSize` `14` (the 21px row pitch is
sized for it) — and `fill` defaults to `"auto"` like `markdown`. Every band draws
exactly what its slot's typography says; rows are packed one line per entry.

The **height is never adjusted to the content** — the compartments divide up
whatever height you give. Each compartment above the bottom one takes the height
its own rows need (`21 * rows + 4`, and 25 when empty); the bottom one takes the
remainder and clips anything past the box. So size it yourself:

- title + one compartment of N rows: `32 + 21 * N`
- add a second compartment of M rows: `+ 21 * M + 4`
- add a `stereotype` band: `+ 28`

The **header bands** are the parts that grow with their text: a larger
`fontSize`, a newline, or a string too long for the width makes the band taller
(one 1.5×fontSize line per displayed line plus 7px) and pushes the compartments
down, so add that much to the height too.

### `erEntity` — a database table in an ER diagram

Use `erEntity` for every entity of an ER diagram, never `record`. The title is
`name`; each table column is one entry of `columns`, written as
`{ "key": "PK", "name": "id", "type": "bigint" }` — only `name` is required.

- `key` is `"PK"`, `"FK"` or `"PK, FK"`. The rows are drawn in the order of
  `columns`, so declare the `PK` columns first. The key is drawn as written and
  changes nothing else about the row. Write nullability in `type`, in SQL
  words (`"varchar(80) null"`).
- **Never write `width` or `height`**: the width is the key gutter, the name
  column and the type column summed, and the height follows the columns. Each
  column is drawn at least as wide as its longest text, and returns to its
  stated width when the text gets shorter; the stated widths are kept as
  written.
- Leave out `keyWidth` / `nameWidth` / `typeWidth` unless a column needs more
  room than its texts: the key gutter follows the widest key, and the name and
  type columns start at 96 and 104 px. `add_objects` / `resize_objects` take no
  `width` or `height` for an entity: set these three through `extraProps`
  instead.
- Write every text as a plain string. An entity has no typography at its
  root: to style a text (one column's name in red, say), write it as
  `{ "text": "email", "fontColor": "#c00" }`. `set_style` and `set_texts` do
  not reach an entity's texts: on an existing entity, style them with
  `er_entity_set_text_style` and rewrite them with `er_entity_set_texts`.
- Change the columns of an existing entity with `er_entity_insert_columns` /
  `er_entity_delete_columns` / `er_entity_move_columns`: connectors on a
  column follow it to its new index. Rewriting `columns` wholesale through
  `set_extra_props` does **not** move them, so a relationship ends up on
  whatever column now holds its old index.
- A relationship is a `connector` from the FK column's `col:<i>:right` (or
  `col:<i>:left`) to the referenced PK column's `col:<j>:left`, `<i>` counting
  `columns` from 0. Draw it with `connect_many`, passing those ids as
  `sourceAnchor` / `targetAnchor`. `startArrow` is the FK side's cardinality (usually
  `"CrowFootZeroMany"`), `endArrow` the PK side's (`"CrowFootOne"`). An
  identifying relationship is solid, a non-identifying one `"dashed"`, set with
  `set_style` afterwards. `layout_objects` leaves an end on a column where it is, so
  pick the sides for the direction you will lay the diagram out in: with `LR` the FK
  entity lands left of the one it references, so FK `:right` to PK `:left`. Two FK
  columns pointing at entities above and below can share one trunk unless the column
  nearer the top points at the entity above (`er_entity_move_columns`).
- Resolve a many-to-many relationship through a junction entity holding both
  foreign keys.

### `flow` — a column for a document body

Use `flow` for writing that reads top to bottom — a spec, a report, notes: its
children are stacked in array order, and when one grows (a paragraph gets
longer) the ones after it move down. A flow holds two kinds of child directly
and nothing else: each paragraph is a `text`, and everything else — a table, a
diagram, a chart, a single shape — goes in a `figure` (below).

- You state the column's `x` / `y` / `width` and the order of its children;
  `padding` and `gap` are optional. Each child is put at the inner left edge,
  one `gap` below the one before it, whatever `x` and `y` it holds, so write
  any; the flow's `height` is worked out the same way.
- A `text` always fills the inner width (`width - 2 * padding`): it is put in
  the block layout, its `width` set for you, and never turned.
- A `figure` is a region of the flow holding shapes placed freely inside it. It
  sits directly in a flow and nowhere else. The flow decides its `x`, `y` and
  `width` (the inner left edge and the inner width); its `height` is yours. Its
  `children` are in world coordinates like a group's members, move with it when
  the flow restacks it, and are neither laid out nor clipped. Writing the JSON
  yourself, place them against the `x` / `y` you give the figure: the reader
  moves the figure to its place and what it holds by the same amount. A figure
  is never turned and takes no connector; what it holds does.
- What a figure holds is ordinary objects: move, resize, turn, align,
  distribute, restack, group and ungroup them, and run `layout_objects` and
  `route_connectors` over them, as anywhere. Nothing keeps them inside the
  figure's box, whose height stays its own: read the result and resize the
  figure (`resize_objects`, its `height` alone) when they spill out. A selection
  mixing them with objects outside the figure is treated as any mixed one.
- These worked-out values are written into the file and worked out again
  whenever it is read. A flow's own `text` or `figure` is not moved, turned,
  aligned, distributed, restacked or laid out; a `text` in it is not resized,
  and `set_extra_props` refuses a value the flow works out (its `height`, a
  `text`'s `width` or `textLayout`, a `figure`'s `width`). Resize a flow by its
  `width`; move it and its children move with it.
- Make one with `add_objects` (`type: "flow"`, a `width`, no `height`). Give an
  entry `flow: { flowId, index }` to create a `text` or a `figure` straight into
  a flow (no `x` / `y` needed; a figure takes a `height` or none, no `width`),
  move texts and figures in or to another place with `place_in_flow`, and take
  texts out with `remove_from_flow`, which leaves them where they lie. `index`
  counts from 0 at the top, once the moved objects are out of the flow.
- Give an `add_objects` entry `figureId` to create a shape straight inside a
  figure, at the `x` / `y` you give. `place_in_figure` moves objects from the
  top level, or from another figure, into one, on top of what it holds and
  where they lie; `remove_from_figure` takes them out to the top level, where
  they lie. An object a group holds leaves the group first.
- The order of a flow's own children changes through `place_in_flow` and
  `remove_from_flow` alone: restacking and grouping them is refused;
  `remove_from_flow` refuses a `figure`, which sits in a flow alone. Objects
  from two figures, or from a figure and outside it, are not grouped together.
- `get_flow_outline` lists the children top to bottom with their boxes, the
  start of each text and the ids each figure holds, which is how to find the
  paragraph to change in a long column. `get_parent_group` names the figure an
  object sits in.
- A flow sits at the top level only; a figure holds no flow and no figure. A
  connector may run to a `text` in the flow or to what a figure holds, never to
  the flow or a figure itself.
- A flow draws no border unless `stroke` is stated.

### `markdown` — a rendered document card

Its text holds **Markdown source** and is rendered as HTML — headings, lists,
tables, code fences, links, and math (`$...$` inline, `$$...$$` block). Every
other shape draws text as plain text, so reach for `markdown` whenever the
content needs structure (notes, specs, summaries), and keep `rect` for one-line
labels. Its own typography is the ground the whole document is drawn on
(`fontSize` / `fontColor` / `fontFamily` and the alignment); it has **no**
`fontWeight` / `fontStyle` / `textDecoration`, those being what the Markdown
writes. Defaults suit a document: 300x200, `textAlign` `"left"`, `verticalAlign`
`"top"`, `fill` `"auto"`. Content taller than the height is clipped, so leave
headroom. A PNG export draws it rendered; an SVG export flattens it to plain
text.

### `svg` — the escape hatch for complex visuals

Use `svg` **only** when the built-in shapes (rect / ellipse / polyline / polygon)
genuinely cannot express what you need — e.g. icons, logos, gradients, or
ready-made technical figures. Prefer the built-in shapes for ordinary boxes,
nodes, and arrows; they stay editable, themeable, and connectable.

- It is an **opaque box**: its position and size define where and how big it is
  drawn, and the SVG content is scaled to fit that box.
- The markup must be **self-contained**: no `<script>`, no event handlers
  (`on*`), no `<style>` element, no `<a>`, no `<use>`, and no reference to
  anything outside the markup (an `href` / `xlink:href` or a `url()` that is
  not `#id`; a `data:` image on `<image>` is the one exception). These are
  stripped at render time, so anything relying on them will not show: a
  stylesheet inside the markup goes with its rules, so `class`-styled markup
  (Illustrator's "internal CSS" export) loses its colours — export with
  presentation attributes or `style="..."` on the elements instead. Inline
  `<defs>` / gradients / `<path>` are fine.
- `svg` has **no** text / stroke / fill / `rx` of its own (style lives inside the
  markup).
- When you place **multiple** `svg` objects, give every internal `id` (gradients,
  filters, clip paths, etc.) a **document-unique** name (e.g. `grad-logo1`, not
  `grad`). All markup shares one DOM, so duplicate ids make `url(#id)` references
  resolve to the wrong (first) definition.

### `image` — a picture file beside the `.jis`

Use `image` for a picture that already exists as a file: a photograph, a
screenshot, an exported figure. Reach for `svg` instead when you have the markup
itself, and for the built-in shapes for anything you could draw.

- The file may be an ordinary raster image or an SVG file; every host refuses any
  other extension.
- `src` is a path **relative to the directory the `.jis` is in**, and stays
  inside it (`/` separators; `..`, absolute paths and URLs are all rejected).
- The file is **not embedded**: whoever opens the document resolves it while
  drawing, so the image has to travel with the `.jis`. One that cannot be
  resolved is drawn as a placeholder box, which is visible but not the picture.
- It is an **opaque box** like `svg`: `width` and `height` say where and how big
  it is drawn, and the picture is stretched to fill that box exactly — give the
  file's own aspect ratio unless you mean to distort it.
- Unlike `svg` it **is** a connector target, an image being a node of the diagram
  rather than decoration. It has no text / stroke / fill of its own.

## Three things the canvas genuinely does not have

Take the substitute and say so plainly, rather than building an imitation out of
many shapes:

- **No gradients**: use a flat fill, and a border or a second lighter fill where you want depth.
- **No shadows**: separate a card from its background with a border or a fill, not a fake blurred layer.
- **No arcs**: an ellipse is always a whole ellipse, so show a ratio as a bar or a number rather than a ring.

Semi-transparency is not among them, and it is a **property** as well as a
color: `fillOpacity` / `strokeOpacity`, 0 (invisible) to 1 (opaque, the default),
each multiplying the alpha its own color already carries. Use the property when
the color is a shared token that should stay opaque and reusable, and write the
alpha into the color (`rgba(37, 99, 235, 0.15)`, `#2563EB26`) when the
transparency belongs to that color itself. The stroke is centered on the
outline and painted over the fill, so with both translucent the inner half of
the stroke reads darker; for an evenly faded shape, fade only one of the two. A
connector's `label` takes neither opacity field. When a fill hides a gridline or
a shape behind it, restyle the fill instead of removing what it covers.

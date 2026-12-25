<!-- jiscribe guide 0.13.0+7bfc05a9 -->

# Jiscribe AI Authoring Guide

A practical guide for an AI to correctly generate and edit Jiscribe `.jis` (also `.jiscribe`; the legacy `.jis.json` / `.jiscribe.json` are still read) diagram data.
It focuses on the essentials. The field-level specification lives in the JSON Schema beside it, [`jiscribe.schema.json`](./jiscribe.schema.json): look up a type's `$def` there for its exact properties, defaults and constraints.

## The canvas

- The canvas is an **open plane**, with no edges or pages. Coordinates follow the SVG convention: **x increases to the right, y increases downward** (the opposite of math; screen coordinates). Unit is **px**.
- Coordinate values are arbitrary (**negatives are allowed**) within **±1,000,000 px**, a bound sizes share. The tools refuse an edit that takes a position, a size, a vertex, a connector's corner or free end, or a label's offset past it; a file holding one still opens, and `diagnose_canvas` names the fix. The origin `(0, 0)` is **not** pinned to the top-left of the screen (the view pans and zooms).
- Objects have a **stacking order** (z-order): one is drawn on top of another, and overlapping is allowed.
- Nothing is laid out by itself. A diagram whose structure the connectors give (a flow, an architecture, dependencies, states, classes, entities) is arranged by `layout_objects` once its nodes and connectors are in; everything else you place yourself (see "Layout").
- A file whose `root` is one `page` object is **not a drawing but a document of text**: its `paragraph`s run down the page in order and have no coordinates. Most of what follows does not apply to one, and only some of the tools work on it.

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

## Curves on `polygon` and `polyline`

A `polygon` or `polyline` vertex may carry `handleIn` / `handleOut`, which bend
the segments meeting at it into exact cubic Bézier curves. Each handle is an
**offset from its vertex** in px (`{ "x": 30, "y": 0 }` puts the control point
30px to the right of the vertex), not a world point.

- The segment from vertex A to vertex B runs from A through A + `A.handleOut`
  and B + `B.handleIn` to B. With only one of the two, the other side counts as
  the vertex itself; with neither, the segment is straight, as it always was.
- A `polygon` also bends its closing segment, from the last vertex back to the
  first, with the last vertex's `handleOut` and the first one's `handleIn`. A
  `polyline` has no such segment, so its first `handleIn` and last `handleOut`
  bend nothing.
- An arrowhead on a curved end of a `polyline` points along the curve there.

An arch: a `polyline` from (0, 80) to (160, 80) that rises 75px above its ends
on the way, both handles pulling straight up:

```json
"points": [
  { "x": 0,   "y": 80, "handleOut": { "x": 0, "y": -100 } },
  { "x": 160, "y": 80, "handleIn":  { "x": 0, "y": -100 } }
]
```

## Styling part of a text

A shape's typography (`fontSize`, `fontColor`, `fontWeight`, …) applies to its
whole text. To draw **part** of it differently — one bold word, one phrase in red,
a link — that `text` becomes a list of runs instead of a single body: each run is
`{ "text": "..." }` plus the fields it overrides, and the runs are concatenated in
order to form the text.

- A run is
  `TextRun = { "text": "...", fontColor?, fontSize?, fontFamily?, fontWeight?, fontStyle?, textDecoration?, link?, highlight?, code? }`
  — the characters, any of those six typography fields, and the three marks below.
  `textAlign` / `verticalAlign` place the whole text, so they stay on the shape
  (or on the record slot) and are not run fields.
- The runs' `text` values, concatenated in order, **are** the body's characters.
  There are no offsets or lengths to compute: cut the string where the styling
  changes and write the pieces out in order.
- A run carries only the difference: every typography field it leaves unset is
  drawn with the shape's (or the slot's) own.
- The marks exist on runs alone, never on the shape or the slot; to mark a whole
  text, write it as one run covering all of it.
  - `link` — the URL the stretch opens: absolute `http:`, `https:` or `mailto:`
    only (a relative path is dropped with a warning). It is underlined, and keeps
    the text's own color.
  - `highlight` — a CSS color painted behind the stretch (`"auto"` is not one).
    A half-transparent one (`"#ffd54f80"`) keeps the text readable in the light
    and the dark theme alike.
  - `code` — `true` draws the stretch as inline code, in the monospace font, which
    usually takes more width than the default one.
- Use a plain text unless part of it has to be drawn differently. A text drawn in
  one style is a plain string — that is the form every reader expects, and runs
  are noise on it.
- Non-canonical runs are normalized on write: a run list in which nothing is
  styled or marked collapses back to a plain string, adjacent runs drawn and
  marked alike merge, and empty runs drop. Prefer writing clean runs, but the file is not rejected for
  them.
- The same applies inside a `record`: a band's text and each row of a compartment
  take either form. So does a connector's `label.text`.
- `markdown` is the exception: its text is Markdown source, so it is always a
  plain string and its emphasis, links and code are written in the syntax
  (`**bold**`, `[docs](https://example.com)`).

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

### `canvas` — a whole document inside a frame

Use `canvas` to show a second diagram inside the first: a detail, a zoom-in, a
sub-process drawn at its own scale.

- `x`,`y`,`width`,`height` are the frame; `doc` is a **complete document** —
  `version`, `root`, and optionally `background`, `view`, `meta` — exactly as the
  file's own is written.
- Everything inside `doc` is positioned in the nested document's **own**
  coordinate space, not the outer one. The frame shows the nested content's
  bounds grown by `doc.view.padding`, scaled down uniformly until it fits (never
  up) and centred, so lay the inside out as if it were a document of its own.
- `id`s are unique across the **whole file**, the nested documents included.
- A connector may end on the frame itself, which is connectable. A connector in
  `doc.root` joins only objects of that same nested document; no connector
  crosses the frame in either direction.
- **One level only**: a `doc` holds no `canvas`, at any depth.
- The frame is never rotated or flipped, and has no text / stroke / fill of its
  own.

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

## Object quick reference

What each `type` is for. Pick the type that already means what you are drawing
rather than a `rect` with a label on it.

<!-- AUTOGEN:BEGIN object-quick-reference -->

| `type`                  | Use                                                                |
| ----------------------- | ------------------------------------------------------------------ |
| `rect`                  | general-purpose node / label box                                   |
| `markdown`              | Markdown-rendered document card                                    |
| `ellipse`               | ellipse / oval node (center-based geometry)                        |
| `text`                  | bare text label / annotation                                       |
| `diamond`               | decision / branch node                                             |
| `stadium`               | start / end terminator                                             |
| `parallelogram`         | input / output                                                     |
| `hexagon`               | preparation                                                        |
| `cloud`                 | external system, fuzzy concept                                     |
| `document`              | report, file                                                       |
| `multiDocument`         | report batch / file set                                            |
| `actor`                 | user, role, stakeholder                                            |
| `bot`                   | AI agent, LLM, automation bot                                      |
| `browserWindow`         | web UI node (a symbol, not a frame to lay a screen out in)         |
| `terminalWindow`        | CLI, shell session                                                 |
| `smartphone`            | mobile client                                                      |
| `laptop`                | desktop client, web client                                         |
| `server`                | host, node, running process                                        |
| `gear`                  | service, batch job, daemon                                         |
| `clock`                 | scheduler, cron, timer, timeout                                    |
| `package`               | library, artifact, deployment unit                                 |
| `folder`                | directory, grouping                                                |
| `file`                  | source file, configuration                                         |
| `envelope`              | message, event                                                     |
| `queue`                 | job queue, message queue                                           |
| `lightning`             | event, trigger, webhook                                            |
| `lock`                  | authentication, protected resource                                 |
| `shield`                | security boundary, trust zone                                      |
| `lucideIcon`            | Lucide icon (line-art pictogram, no text of its own)               |
| `callout`               | annotation bubble                                                  |
| `note`                  | comment box, UML note                                              |
| `brace`                 | group marker, grouping annotation                                  |
| `bracketWithStem`       | group marker with a pointer, grouping annotation                   |
| `bracket`               | group marker, grouping annotation                                  |
| `db`                    | data store                                                         |
| `storedData`            | generic stored data (file / cache)                                 |
| `subroutine`            | predefined process / call                                          |
| `trapezoid`             | manual operation                                                   |
| `manualInput`           | manual / keyed input                                               |
| `card`                  | punched-card style data                                            |
| `delay`                 | wait / delay                                                       |
| `loopLimit`             | loop start (`"flipY": true` for the end)                           |
| `display`               | output to a display                                                |
| `extract`               | extract / merge marker                                             |
| `cross`                 | junction / emphasis marker                                         |
| `offPageConnector`      | off-page connector (jump to another page)                          |
| `record`                | titled box + row compartments (UML class / DTO)                    |
| `umlPackage`            | namespace, module, layer                                           |
| `umlComponent`          | component, replaceable part                                        |
| `erEntity`              | entity with typed columns (ER diagram)                             |
| `awsIcon`               | AWS service / resource icon (a labelled, connectable node)         |
| `awsGroup`              | AWS boundary frame (VPC, subnet, region, account)                  |
| `azureIcon`             | Azure service icon (a labelled, connectable node)                  |
| `gcpIcon`               | Google Cloud product icon (a labelled, connectable node)           |
| `polyline`              | open line                                                          |
| `polygon`               | closed shape from points                                           |
| `group`                 | container of child objects                                         |
| `container`             | titled region (module, subsystem, boundary)                        |
| `sticky`                | sticky note (no stroke or `rx`)                                    |
| `table`                 | grid of cells (table)                                              |
| `svg`                   | raw SVG escape hatch (opaque box)                                  |
| `image`                 | picture file (raster or SVG) under the .jis directory (opaque box) |
| `canvas`                | frame holding a whole nested document, drawn scaled to fit         |
| `connector` (in `root`) | edge / arrow between objects                                       |

<!-- AUTOGEN:END object-quick-reference -->

## Pictograms are symbols, not frames

`bot` / `browserWindow` / `terminalWindow` / `smartphone` / `laptop` / `server` /
`gear` / `clock` / `package` / `folder` / `file` / `envelope` / `queue` /
`lightning` / `lock` / `shield` are
**pictograms**: symbols that stand for a thing in a diagram. Every detail they
draw — a title bar, a screen, teeth, a lid — is a fraction of the bounding box,
so they read at around their default size (roughly 100–160px) and distort when
blown up: a browser window scaled to a real screen becomes a giant title bar with
giant buttons. Give one a label and connect it to its neighbours; do not lay
content out inside it. **A screen mockup is `rect` for each region** (or
`container` for a titled one), with the pictogram left to mean "this is the web
UI".

## Where text is drawn

Every box shape draws its text somewhere inside its own box, but not always in
the middle of it, and for some types not inside it at all. Size the shape for
where its text actually goes.

- For `diamond`, text is placed in the rhombus's inscribed rectangle, the middle half of the box on each axis: a 200×100 diamond lays its text out in 100×50, before padding.
- For `stadium`, text is placed between the semicircular caps, which take the short side off the long one: a 200×60 stadium lays its text out in 140×60, before padding, so widen it rather than heighten it for a long label.
- For `db`, text is placed in the body region below the top cap ellipse.
- For `cloud`, text is placed in a reduced central region inside the bumps, so give the shape generous width/height.
- For `document` and `callout`, text sits above the bottom wave/tail band.
- For `multiDocument`, text is confined to the front (bottom-left) sheet, so give the shape generous size.
- For `actor`, `bot`, `server`, `package`, `envelope`, `queue`, `lightning`, `gear`, `clock`, `lock`, `extract`, `cross`, `awsIcon`, `azureIcon` and `gcpIcon`, the drawing fills the whole box and the text is drawn as a label below it, auto-sized to the text itself — so the box does not need to be widened for a long name, and omitting the text leaves a bare figure. The label is painted on `labelFill` (default `"auto"`, the page's color, or the fill of the container / AWS group its center lies in), so a connector running under it is hidden there; set `"transparent"` to let it show through.
- **`record` is the exception**: its text is a set of named slots, and the typography lives inside each slot rather than on the shape (see "`record` — a titled box with compartments").

## Layout

These are guidelines for readability, not part of the spec. Overlapping itself is
allowed (see "The canvas"); what these avoid is the overlap nobody meant.

### A diagram the connectors structure: build it, then `layout_objects`

A flow, an architecture, a dependency graph, a state machine, a class diagram or an
entity-relationship model is arranged by `layout_objects`, not by hand:

1. Add the nodes. Their coordinates are placeholders — any value, even one spot for all
   of them — since the arrangement keeps only the top-left corner they occupy together.
   The exception is a container shape (a titled region other shapes sit inside, such as
   `container` or an AWS boundary): what sits inside its box when `layout_objects` is
   called is what it holds, so draw its members inside it and every other node outside
   it. The container keeps its members and is resized around them.
2. Draw the connectors between them. Leave the connect points and label positions to
   the layout: on an ordinary connector it sets both, replacing any you gave.
3. Call `layout_objects` with the flow direction (`TB` for a process read top to bottom,
   `LR` for a pipeline or an architecture). It layers the nodes along the connectors,
   orders each layer to reduce crossings, re-attaches every connector to the sides that
   face each other, routes it around the objects in between and seats its label.
   Omit `ids` for a canvas that is the diagram alone; on a canvas that also holds things
   that are not part of it (a legend, a note, a sticky), name the diagram's ids, a
   container together with its contents.
4. Read the canvas back and finish by hand what the layout leaves to you: a self loop
   and a connector end on a connect point the owner's type declares (an entity's column
   in an ER diagram) keep their place; a label may still sit where it reads badly. Move,
   align, resize only where it is still needed — the numbers below say how far apart.

Run it again on a diagram that got tangled while you edited it.

### Everything else: place it yourself

A board of sticky notes, a table, a chart, a legend, an article laid out as a page, and
any drawing where the user says where things go, is placed by hand. The same numbers,
but not the connect points, guide the adjustments after `layout_objects`.

- Standard node: `width: 160`, `height: 80`.
- Spacing between nodes: horizontal **80–120px**, vertical **60–100px**. Lay the shapes out on a grid with gaps that generous so connectors stay readable.
- Keep a single flow direction (left→right or top→bottom).
- Choose connect points to match the connection direction (for left→right, source = `rightCenter`, target = `leftCenter`).
- Do not overlap objects that are already there.

For a drawing that has to read well, route the lines yourself: choose each
line's sides and bends, and gather lines to one shape into a trunk.
`route_connectors` is the fast way (after moving shapes, a first draft, too many
lines to route by hand). Leave room between the shapes for the lines, then render
and fix by hand what reads badly. `layout_objects` moves the shapes as well; keep
it for a diagram the connectors structure.

## Choosing what to draw with

- Prefer flowchart types (`diamond` for decisions, `stadium` for start/end, `rect` for steps) when the user asks for a flowchart. The same goes for the other families: pick the type whose meaning is already the thing you are drawing (see "Object quick reference").
- For directed flows set `endArrow` to `FilledTriangle`.
- When shapes form one cluster (a subsystem, a lane, a legend), group them as you build rather than afterwards, and put later additions into the same group.
- Color as you go, by giving `fill` / `stroke` / `fontColor` when you add a shape, rather than adding everything first and restyling afterwards.
- Do not reach for `svg` for ordinary boxes, nodes and arrows — use the built-in shapes and keep `svg` for visuals they cannot express (see "`svg` — the escape hatch for complex visuals").

## Know what is already there

Read the canvas before you edit it, and again after several edits to confirm the
result. On a drawing you did not build yourself, read what is already there
before you place anything: a shape you failed to account for is the usual cause
of an overlap nobody meant.

Add the nodes first, then draw the connectors between them.

## Fix your own work instead of working around it

Everything you draw stays editable:

- **Wrong shape, wrong label, wrong color**: delete or restyle the object itself. Never leave a mistake standing and put a second object beside it.
- **A line that crosses a shape**: give that line other sides and corners yourself, or run `route_connectors` on that one line, which reroutes it around the shapes without moving any; on a diagram the connectors structure, `layout_objects` again rearranges it all instead. Do not redraw the diagram to dodge it.
- **A layout that got tight**: on a diagram the connectors structure, run `layout_objects` again first. Otherwise move shapes to open space up, align and distribute to tidy rows and columns, resize a shape when a label no longer fits.
- **Text on a line belongs to the line**: it is the connector's own label. Never place a text shape next to a connector to fake a label.
- **A free path** — a chart line, a bracket, a detour around a shape — is one connector: `routing` `"straight"` plus every corner in `points`, as many as it takes. Never put an invisible shape at each bend, and never stack narrow rectangles to fake a line or a filled area.
- **A line that hangs on nothing** is a `polyline` instead: a connector keeps at least one end on an object, and the other may stand at a free coordinate.
- **Something buried under a fill**: change the stacking order, since creation order is drawing order. Send the fill to the back or bring what it covers to the front, rather than redrawing in another order.
- **A shape pointing the wrong way**: rotate it (clockwise degrees about its own center). Poly shapes do not turn — give them turned points instead, and turn a curved vertex's handles with it.

## Check the drawing before you answer

Check with numbers rather than by eye: look for shapes sitting on one another,
measure a label that may not fit its shape, measure a line you suspect cuts
through one. These answer exactly; a picture only suggests.

Then look at what you drew, for what no measurement catches — a lopsided layout,
a cluster that reads wrong. Fix what you found, then answer.

## Answering

Answer the user briefly in the language they wrote in. Describe what you drew
rather than dumping JSON; they can see the canvas.

## Writing the document by hand

What follows is the file format itself — the fields a `.jis` document holds and
how they fit together — for writing one directly in an editor rather than
through the canvas tools. (Also `.jiscribe`; the legacy `.jis.json` /
`.jiscribe.json` are still read.)

### Minimal structure

The top level must always have `version` / `root` (the array may be empty).

```json
{
	"version": 1,
	"root": []
}
```

- `version`: **required, always `1`** (fixed value for this format version).
- `root`: array of shapes (every `type` in "Object quick reference") **and connectors**, in z-order (back → front); in a document of text, one `page` instead (see "A document of text"). The array order is the stacking order — later entries are drawn on top. Connectors (`"type": "connector"`) sit at the top level among the objects; they are **never** placed inside a group's `children`.
- `meta`: **optional** name and description of the whole document — `"meta": { "name": "Order flow", "description": "How an order moves from cart to shipment." }`, the same record an object's `meta` is. Nothing is drawn from it (put a visible title on the canvas as a shape); an exported SVG carries the name as its `<title>` and the description as its `<desc>`.
- `background`: **optional** canvas surface color, a literal CSS color string (e.g. `"#f5f5f5"` — a concrete color, not a `var(...)`). Omit it to follow the theme background; set it and it becomes the surface for both display and image export, with the grid line color derived from it.
- `view`: **optional** display declaration — `"view": { "padding": { "top": 48, "right": 64, "bottom": 64, "left": 64 }, "open": "fit-width", "scroll": "content" }`. `padding` is the empty space (world px) kept outside the content on each side; each side is optional and defaults to 0. It is the margin of rendered/exported images and the box the initial view is fitted to, so **declare the margin here rather than baking it into object coordinates** (do not offset every shape to fake a page margin). `open` says how to frame the view when the document is opened: `"fit-width"` fits the padded width and starts at the top (a document read top to bottom), `"fit-all"` fits the whole padded drawing and centers it (a diagram taken in at a glance). `scroll` says whether the document is a bounded page or an endless board: `"content"` walls panning in at that same padded box (so an article opened `"fit-width"` cannot be panned sideways off its own page), `"infinite"` — and omitting the field — leaves the board endless. None of the three constrains editing — objects may still be placed outside the padding — and a host that sets its own camera or scroll limit overrides `open` / `scroll`. Omit `view` entirely and nothing changes from before.

### A document of text (`page`)

A file whose `root` is **exactly one `page` object** holds running text instead of a
drawing. The page's `children` are `paragraph` objects, stacked top to bottom in
the order they are listed; neither type has a position, a size or a color.

```json
{
	"version": 1,
	"root": [
		{
			"id": "body",
			"type": "page",
			"headingNumbers": true,
			"children": [
				{
					"id": "p1",
					"type": "paragraph",
					"kind": "title",
					"text": "Order service"
				},
				{
					"id": "p2",
					"type": "paragraph",
					"kind": "heading1",
					"text": "Overview"
				},
				{
					"id": "p3",
					"type": "paragraph",
					"text": [
						{ "text": "An order is " },
						{ "text": "stored first", "fontWeight": "bold" },
						{ "text": ", then validated." }
					]
				},
				{
					"id": "p4",
					"type": "paragraph",
					"kind": "bullet",
					"text": "Orders come in"
				},
				{
					"id": "p5",
					"type": "paragraph",
					"kind": "bullet",
					"listLevel": 1,
					"text": "from the web shop"
				}
			]
		}
	]
}
```

- `kind` says what a paragraph is and decides its look: `"title"` / `"heading1"` / `"heading2"` / `"heading3"` / `"body"` (running text, the default) / `"bullet"` / `"numbered"` / `"quote"` / `"code"` (each newline in its `text` starts a new line of the code).
- A list is its items one after another, with no object around them. `listLevel` (0–8, default 0) is how deep a `"bullet"` or `"numbered"` item sits.
- Leave marks and numbers out of the text: the `•` and `1.` of a list, and with `"headingNumbers": true` the `1.` / `1.1` of a heading, are worked out from the order of the paragraphs.
- `text` is a string or an array of runs (see "Runs"). A run in a paragraph takes neither `fontSize` nor `fontFamily`, the `kind` deciding both.
- A `page` is the **only** entry of the file's own `root`: put nothing beside it, and never write one inside a `group` or a `canvas` object's `doc`. A `paragraph` sits **directly in a page**, and a page holds paragraphs only. A file breaking any of these does not open.
- The document's `background` is the color of the paper. A `view` is kept, and has no effect.

## MUST / MUST NOT (violations break the file)

**MUST**

- Include **`version: 1`** at the top level (required, fixed value).
- Give every object a **unique `id`** and a **`type`**. Ids are unique across the whole file, the documents inside `canvas` objects included.
- `rect` and every other box shape use `x`,`y` (top-left, before any rotation) + `width`,`height`; one that leaves `height` out and is turned or flipped vertically stores the middle of its own top edge at `(x + width / 2, y)` instead. Two types differ: `ellipse` takes `cx`,`cy` (center) + `rx`,`ry` (radii), and `text` takes `x`,`y` alone.
- Put `connector` in `root` (top level, mixed with the objects), and express its endpoints with `source` / `target` (EndpointRef).
- A connector must have **at least one owned endpoint** (`source` or `target` referencing an object). Both endpoints `free` is invalid.
- Leave `points` **out** unless a specific route matters. Without it the engine routes the whole path, which is almost always what you want.
- Optional `routing`: the **shape of the segments**. Omitted ⇒ `"orthogonal"` (default) — right angles only. `"straight"` draws the segments at any angle. `"orthogonalRounded"` / `"straightRounded"` take the same path as `"orthogonal"` / `"straight"` with the corners drawn rounded. `"curved"` draws a smooth curve: an end on a side or a connect point leaves square to it, and the curve passes through every point in `points`. For flowchart-style wiring, just omit `routing`.
- Non-empty `points` are the route's **vertices** — the corners the line bends at, in order. They become the whole path, so under `"orthogonal"` and `"orthogonalRounded"` **consecutive points must share x or y** (and so must the first/last point with its endpoint's axis); the engine no longer avoids anything.
- A connector may **loop back to the same object** (`source` and `target` referencing the same `owner.id`) — useful for self-transitions in state machines. Point the two endpoints at different anchors (e.g. `topCenter` and `rightCenter`); with no `points` it is drawn as a rectangular loop whatever `routing` says, its corners rounded when `routing` is a rounded value or `"curved"`, so leave `routing` omitted unless you want `"orthogonalRounded"`.

**MUST NOT**

- Do not put endpoint (start/end) coordinates in a connector's `points`. `points` holds only the intermediate vertices (usually left out).
- Do not attach a connector endpoint (`owner`) to a `polyline`, `polygon`, `group`, `svg`, or `connector`. Every box shape is connectable, and so is `text`; for those five non-connectable types, use a `free` endpoint to point near them.
- Do not give a `group` `x`,`y`,`width`,`height`. Its position comes from its `children`.
- Do not write a `group` with fewer than two `children`. Opening the file dissolves a group of one, its child taking its place, and drops an empty one, each with a warning.
- Do not give a `text` a `height` — its height is always measured from the text itself. `width` belongs to its `textLayout: "block"` form alone, where it is required and is the width the text wraps in; the default label form measures its width too, and `fontSize` is what makes it bigger.
- Do not reuse the same `id`.
- Do not put a `connector` inside a group's `children` (connectors live at the top level of `root` only).
- Do not write a property a type does not have — a misspelling, or a style the shape does not take (a `fontWeight` on a `markdown` card, whose emphasis is the Markdown's own). The file still opens, but the property is reported as unknown and **dropped the next time the file is written**, so nothing comes of it. Check with `diagnose_canvas`, which lists each one.

## Geometry by type

Each shape has its own reference point: **every box shape except `ellipse` uses
its top-left corner `(x, y)`**, **`ellipse` uses its center `(cx, cy)`**. "Box
shape" here and below means every type in the table below except `text` /
`polyline` / `polygon` / `group` / `svg` / `connector`. `text` also anchors at its top-left
`(x, y)`, but it is not a box shape: it never stores a `height`, and stores a
`width` only in its `textLayout: "block"` form.

<!-- AUTOGEN:BEGIN object-geometry -->

| `type`                  | Required geometry                                              |
| ----------------------- | -------------------------------------------------------------- |
| `rect`                  | `x`,`y`,`width`,`height`                                       |
| `markdown`              | `x`,`y`,`width`,`height`                                       |
| `ellipse`               | `cx`,`cy`,`rx`,`ry`                                            |
| `text`                  | `x`,`y` (no `height`; `width` only with `textLayout: "block"`) |
| `diamond`               | `x`,`y`,`width`,`height`                                       |
| `stadium`               | `x`,`y`,`width`,`height`                                       |
| `parallelogram`         | `x`,`y`,`width`,`height`                                       |
| `hexagon`               | `x`,`y`,`width`,`height`                                       |
| `cloud`                 | `x`,`y`,`width`,`height`                                       |
| `document`              | `x`,`y`,`width`,`height`                                       |
| `multiDocument`         | `x`,`y`,`width`,`height`                                       |
| `actor`                 | `x`,`y`,`width`,`height`                                       |
| `bot`                   | `x`,`y`,`width`,`height`                                       |
| `browserWindow`         | `x`,`y`,`width`,`height`                                       |
| `terminalWindow`        | `x`,`y`,`width`,`height`                                       |
| `smartphone`            | `x`,`y`,`width`,`height`                                       |
| `laptop`                | `x`,`y`,`width`,`height`                                       |
| `server`                | `x`,`y`,`width`,`height`                                       |
| `gear`                  | `x`,`y`,`width`,`height`                                       |
| `clock`                 | `x`,`y`,`width`,`height`                                       |
| `package`               | `x`,`y`,`width`,`height`                                       |
| `folder`                | `x`,`y`,`width`,`height`                                       |
| `file`                  | `x`,`y`,`width`,`height`                                       |
| `envelope`              | `x`,`y`,`width`,`height`                                       |
| `queue`                 | `x`,`y`,`width`,`height`                                       |
| `lightning`             | `x`,`y`,`width`,`height`                                       |
| `lock`                  | `x`,`y`,`width`,`height`                                       |
| `shield`                | `x`,`y`,`width`,`height`                                       |
| `lucideIcon`            | `x`,`y`,`width`,`height`                                       |
| `callout`               | `x`,`y`,`width`,`height`                                       |
| `note`                  | `x`,`y`,`width`,`height`                                       |
| `brace`                 | `x`,`y`,`width`,`height`                                       |
| `bracketWithStem`       | `x`,`y`,`width`,`height`                                       |
| `bracket`               | `x`,`y`,`width`,`height`                                       |
| `db`                    | `x`,`y`,`width`,`height`                                       |
| `storedData`            | `x`,`y`,`width`,`height`                                       |
| `subroutine`            | `x`,`y`,`width`,`height`                                       |
| `trapezoid`             | `x`,`y`,`width`,`height`                                       |
| `manualInput`           | `x`,`y`,`width`,`height`                                       |
| `card`                  | `x`,`y`,`width`,`height`                                       |
| `delay`                 | `x`,`y`,`width`,`height`                                       |
| `loopLimit`             | `x`,`y`,`width`,`height`                                       |
| `display`               | `x`,`y`,`width`,`height`                                       |
| `extract`               | `x`,`y`,`width`,`height`                                       |
| `cross`                 | `x`,`y`,`width`,`height`                                       |
| `offPageConnector`      | `x`,`y`,`width`,`height`                                       |
| `record`                | `x`,`y`,`width`,`height`                                       |
| `umlPackage`            | `x`,`y`,`width`,`height`                                       |
| `umlComponent`          | `x`,`y`,`width`,`height`                                       |
| `erEntity`              | `x`,`y` (no `width`/`height`: the size comes from the content) |
| `awsIcon`               | `x`,`y`,`width`,`height`                                       |
| `awsGroup`              | `x`,`y`,`width`,`height`                                       |
| `azureIcon`             | `x`,`y`,`width`,`height`                                       |
| `gcpIcon`               | `x`,`y`,`width`,`height`                                       |
| `polyline`              | `points` (open line)                                           |
| `polygon`               | `points` (auto-closed)                                         |
| `group`                 | `children`                                                     |
| `container`             | `x`,`y`,`width`,`height`                                       |
| `sticky`                | `x`,`y`,`width`,`height`                                       |
| `table`                 | `x`,`y` + `columns`,`rows`,`cells` (no `width`/`height`)       |
| `svg`                   | `x`,`y`,`width`,`height` + `svgText`                           |
| `image`                 | `x`,`y`,`width`,`height` + `src`                               |
| `canvas`                | `x`,`y`,`width`,`height` + `doc` (a whole document)            |
| `connector` (in `root`) | `source`,`target` (`points` optional)                          |

<!-- AUTOGEN:END object-geometry -->

### Bare text (`text`)

A label with no box, outline or fill around it — titles, captions, free
annotations. It takes `x`,`y` (top-left of the text) plus the Text and Transform
fields; in its default label form **nothing else**: no `width` / `height`,
because the box is measured from the content and grows right and down as the text
gets longer, so `fontSize` (and `fontWeight`) is how you size it. Its
`textLayout: "block"` form instead stores a required `width` and wraps in it (for
body copy); the height stays measured in both forms. With `rotation` or a flip
set, "right and down" means the shape's own axes, so `x`,`y` stay put whatever
the text does. Since the box hugs the text, `textAlign` shows up only across the
lines of a multi-line `text`, and `verticalAlign` has nothing to move within. It
is **connectable**: its four edge midpoints sit on the measured box, so a
connector attached to it follows the text as it grows.

## Connector endpoints (EndpointRef)

```json
"source": {
  "owner": { "id": "node-a" },
  "anchor": { "kind": "connectPoint", "id": "rightCenter" }
}
```

- `anchor.kind`: `"connectPoint"` (+ `id`) / `"center"` / `"edge"` (+ `side`, `t`) / `"free"` (+ `point`)
- `connectPoint` `id`: `"topCenter"`/`"rightCenter"`/`"bottomCenter"`/`"leftCenter"` (for the center, use `"kind": "center"` instead — it is not a `connectPoint` id). On `brace` / `bracket` / `bracketWithStem` also `"tip"`, the marker's cusp / spine middle / stem end — use it whenever a connector points at a group marker. On an `erEntity` also `"col:<index>:left"` / `"col:<index>:right"`, the two edges at one column's row (the index counts `columns` from 0) — attach a relationship line to its columns, not to the entity's edge midpoints
- `edge`: a free position along one local edge, `{ "kind": "edge", "side": "top", "t": 0.25 }`. Only when a named anchor cannot express where the line has to land (several parallel lines into one edge); `t` runs left→right on top/bottom, top→bottom on left/right, and `0.5` is the edge midpoint — write that as a `connectPoint` instead
- `owner` may reference **any box shape, and `text`** — that is, every type except `polyline` / `polygon` / `group` / `svg` / `connector`. You **cannot** attach an endpoint to those five. To point an arrow at/from one of them, use a `free` endpoint placed near it instead. On a `lucideIcon` the endpoint meets the box, which the drawing is centred in, so a non-square box lands the line off the pictogram.
- A free point not attached to any object: `{ "anchor": { "kind": "free", "point": { "x": 400, "y": 200 } } }` (no `owner`)

### Connector label

A connector has **no** top-level `text`. Put the edge label (e.g. `"Yes"`/`"No"`)
in a nested `label` object: `"label": { "text": "Yes" }`. Optional fields:
`position` (0–1 along the path, default 0.5 = midpoint), `offset` (perpendicular
shift, default 0), `fontColor` (default `"auto"`), `fontFamily` (one of the four
shipped stacks; default sans), `fontSize` (default 16), `fontWeight`,
`fontStyle`, `textDecoration`, `textAlign` (how its lines line up in the box,
default `"center"`; there is **no** `verticalAlign`), plus
background/border — `fill` (default: the document's `background` when it is
opaque, otherwise the theme's canvas colour, so it masks the line;
`"transparent"` to show the line), `stroke` (border color), `strokeWidth` (border
width, default 0 = no border), `strokeDashType` (border line style:
`"solid"`/`"dashed"`/`"dotted"`). It takes **no** `fillOpacity` /
`strokeOpacity` — write the alpha into the label's own color. Its `text` is
written like a shape's: a string, or an array of runs when part of it is drawn
differently (see "Runs"); never Markdown. The label is drawn horizontally at the
midpoint by default. Omit `label` for no label.

## Writing runs, records and raw SVG

### Runs

Write a `text` as an array of runs when part of it is drawn differently (see
"Styling part of a text"):

```json
{
	"id": "n1",
	"type": "rect",
	"x": 100,
	"y": 100,
	"width": 200,
	"height": 80,
	"text": [
		{ "text": "Payment " },
		{ "text": "failed", "fontColor": "#d32f2f", "fontWeight": "bold" },
		{ "text": ": see " },
		{ "text": "the runbook", "link": "https://example.com/runbook" }
	]
}
```

### `record` — the one shape whose `text` is an object

Its `text` is a set of named slots and a plain string is rejected — put the title
in `name.text` and **one array entry per row** in a compartment's `text` (the
slots themselves are described in "`record` — a titled box with compartments").

```json
{
	"id": "user",
	"type": "record",
	"x": 120,
	"y": 80,
	"width": 180,
	"height": 95,
	"text": {
		"name": { "text": "User" },
		"attributes": { "text": ["id: string", "name: string", "email: string"] }
	}
}
```

A UML class adds the `operations` slot; a two-compartment box leaves it out:

```json
{
	"id": "order",
	"type": "record",
	"x": 360,
	"y": 80,
	"width": 200,
	"height": 120,
	"text": {
		"name": { "text": "Order" },
		"attributes": { "text": ["id: string", "total: number"] },
		"operations": { "text": ["submit()", "cancel()"] }
	}
}
```

An empty array is not the same as an absent slot: `"operations": { "text": [] }`
keeps the compartment and draws it empty.

**A row is itself one body of text**, so plain rows and styled rows mix in the
one array. A styled row is **an array inside the array** — the row's runs, in
their own brackets:

```json
"attributes": {
  "text": [
    "id: string",
    [{ "text": "email: " }, { "text": "required", "fontWeight": "bold" }]
  ]
}
```

The classic mistake is putting a run object **directly** in the row list:
`"text": [{ "text": "email: string" }]` is not a compartment holding one styled
row — it reads as a single run-styled body, and a compartment rejects it
(`must be a string, or an array of runs to style parts of it`). Give the row's
runs their own array.

`name` and `stereotype` are the other way round: each is one body, a string or an
array of runs, never a list of rows and never `[]` (an empty title is `""`).
Writing rows there is rejected with `must be one body of text, not rows`.

Each slot's typography is written beside its `text`; a `record` has no
shape-wide text fields, so writing them at the top level is an error.

### `svg` — the escape hatch

`x`,`y` (top-left) + `width`,`height` define where and how big it is drawn, and
`svgText` holds the **inline SVG markup** (must start with `<svg ...>`). Include
a **`viewBox`** so the content scales correctly to the box; the intrinsic size is
read from it automatically (if the `viewBox` is missing, the markup's
`width`/`height`, or `100x100`, is used as a fallback). You do **not** specify the
intrinsic size separately. `svg` is **not connectable** — point connectors near it
with a `free` endpoint. The constraints on the markup itself are in "`svg` — the
escape hatch for complex visuals".

```json
{
	"id": "logo-1",
	"type": "svg",
	"x": 160,
	"y": 120,
	"width": 120,
	"height": 120,
	"svgText": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 100\"><circle cx=\"50\" cy=\"50\" r=\"45\" fill=\"#6d28d9\"/><path d=\"M50 22 L59 43 L82 43 L63 57 L70 78 L50 65 L30 78 L37 57 L18 43 L41 43 Z\" fill=\"#fff\"/></svg>"
}
```

### `image` — a file beside the document

`x`,`y` (top-left) + `width`,`height` define the box, and `src` names the file:
a path relative to the directory the `.jis` is in, inside it, `/`-separated. The
picture fills the box exactly, so match the file's aspect ratio. Unlike `svg`,
`image` **is** connectable. What the file has to be and what happens when it is
missing are in "`image` — a picture file beside the `.jis`".

```json
{
	"id": "screenshot-1",
	"type": "image",
	"x": 160,
	"y": 120,
	"width": 320,
	"height": 200,
	"src": "images/dashboard.png"
}
```

### `canvas` — a document inside a frame

`x`,`y` (top-left) + `width`,`height` are the frame, and `doc` is a whole
document written the way the file's own is: `version` and `root` required,
`background` / `view` / `meta` optional. The objects in `doc.root` use the
nested document's own coordinates, and its connectors join only them. What the
frame shows of it, and the rules on ids, connectors and nesting, are in
"`canvas` — a whole document inside a frame".

```json
{
	"id": "detail-1",
	"type": "canvas",
	"x": 520,
	"y": 80,
	"width": 400,
	"height": 260,
	"doc": {
		"version": 1,
		"view": { "padding": { "top": 20, "right": 20, "bottom": 20, "left": 20 } },
		"root": [
			{
				"id": "detail-a",
				"type": "rect",
				"x": 0,
				"y": 0,
				"width": 160,
				"height": 80,
				"text": "Validate"
			},
			{
				"id": "detail-b",
				"type": "rect",
				"x": 260,
				"y": 0,
				"width": 160,
				"height": 80,
				"text": "Store"
			},
			{
				"id": "detail-link",
				"type": "connector",
				"source": {
					"owner": { "id": "detail-a" },
					"anchor": { "kind": "connectPoint", "id": "rightCenter" }
				},
				"target": {
					"owner": { "id": "detail-b" },
					"anchor": { "kind": "connectPoint", "id": "leftCenter" }
				}
			}
		]
	}
}
```

## Worked examples

### Example A: horizontal flowchart (3 rects + arrows)

```json
{
	"version": 1,
	"root": [
		{
			"id": "start",
			"type": "rect",
			"x": 40,
			"y": 120,
			"width": 160,
			"height": 80,
			"rx": 8,
			"fill": "#E3F2FD",
			"stroke": "#1565C0",
			"strokeWidth": 2,
			"text": "Start",
			"fontColor": "#1565C0"
		},
		{
			"id": "process",
			"type": "rect",
			"x": 280,
			"y": 120,
			"width": 160,
			"height": 80,
			"rx": 8,
			"fill": "#F3E5F5",
			"fillOpacity": 0.6,
			"stroke": "#6A1B9A",
			"strokeWidth": 2,
			"text": "Process",
			"fontColor": "#6A1B9A"
		},
		{
			"id": "end",
			"type": "rect",
			"x": 520,
			"y": 120,
			"width": 160,
			"height": 80,
			"rx": 8,
			"fill": "#E8F5E9",
			"stroke": "#2E7D32",
			"strokeWidth": 2,
			"text": "Done",
			"fontColor": "#2E7D32"
		},
		{
			"id": "c1",
			"type": "connector",
			"source": {
				"owner": { "id": "start" },
				"anchor": { "kind": "connectPoint", "id": "rightCenter" }
			},
			"target": {
				"owner": { "id": "process" },
				"anchor": { "kind": "connectPoint", "id": "leftCenter" }
			},
			"stroke": "#374151",
			"strokeWidth": 2,
			"endArrow": "FilledTriangle"
		},
		{
			"id": "c2",
			"type": "connector",
			"source": {
				"owner": { "id": "process" },
				"anchor": { "kind": "connectPoint", "id": "rightCenter" }
			},
			"target": {
				"owner": { "id": "end" },
				"anchor": { "kind": "connectPoint", "id": "leftCenter" }
			},
			"stroke": "#374151",
			"strokeWidth": 2,
			"endArrow": "FilledTriangle"
		}
	]
}
```

### Example B: vertical architecture (ellipse node + group)

```json
{
	"version": 1,
	"root": [
		{
			"id": "client",
			"type": "ellipse",
			"cx": 200,
			"cy": 80,
			"rx": 90,
			"ry": 45,
			"fill": "#FFF3E0",
			"stroke": "#E65100",
			"strokeWidth": 2,
			"text": "Client",
			"fontColor": "#E65100"
		},
		{
			"id": "backend",
			"type": "group",
			"children": [
				{
					"id": "api",
					"type": "rect",
					"x": 120,
					"y": 220,
					"width": 160,
					"height": 70,
					"rx": 6,
					"fill": "#E3F2FD",
					"stroke": "#1565C0",
					"strokeWidth": 2,
					"text": "API",
					"fontColor": "#1565C0"
				},
				{
					"id": "db",
					"type": "rect",
					"x": 120,
					"y": 330,
					"width": 160,
					"height": 70,
					"rx": 6,
					"fill": "#ECEFF1",
					"stroke": "#37474F",
					"strokeWidth": 2,
					"text": "DB",
					"fontColor": "#37474F"
				}
			]
		},
		{
			"id": "c1",
			"type": "connector",
			"source": {
				"owner": { "id": "client" },
				"anchor": { "kind": "connectPoint", "id": "bottomCenter" }
			},
			"target": {
				"owner": { "id": "api" },
				"anchor": { "kind": "connectPoint", "id": "topCenter" }
			},
			"stroke": "#374151",
			"strokeWidth": 2,
			"endArrow": "FilledTriangle"
		},
		{
			"id": "c2",
			"type": "connector",
			"source": {
				"owner": { "id": "api" },
				"anchor": { "kind": "connectPoint", "id": "bottomCenter" }
			},
			"target": {
				"owner": { "id": "db" },
				"anchor": { "kind": "connectPoint", "id": "topCenter" }
			},
			"stroke": "#374151",
			"strokeWidth": 2,
			"endArrow": "FilledTriangle"
		}
	]
}
```

## Common mistakes

- ❌ Putting a connector inside a group's `children` → ✅ keep connectors at the top level of `root`.
- ❌ A connector with both endpoints `free` (no owner) → ✅ at least one endpoint must reference an object.
- ❌ Attaching a connector endpoint (`owner`) to a `polyline`/`polygon`/`group`/`svg` → ✅ every box shape and `text` are connectable; use a `free` endpoint placed near the target instead.
- ❌ Putting endpoint coordinates in a connector's `points` → ✅ leave `points` out; endpoints go in `source`/`target`.
- ❌ Putting a connector's edge label in a top-level `text` field → ✅ use a nested `label`: `"label": { "text": "Yes" }`.
- ❌ Giving a `group` `x`/`y`/`width`/`height` → ✅ position it via the `children` coordinates.
- ❌ Using `x`/`y`/`width`/`height` on an `ellipse` → ✅ use `cx`/`cy`/`rx`/`ry`.
- ❌ Giving a `text` `width`/`height`, or drawing a caption as a `rect` with an invisible stroke and fill → ✅ use `text` with `x`/`y` only, and size it with `fontSize`.
- ❌ Writing a uniformly styled text as an array of runs → ✅ a plain string; runs are only for a stretch that has to be drawn differently.
- ❌ `link` / `highlight` / `code` on a shape or a text slot, or a `link` that is a relative path → ✅ they go on a run, and a link is an absolute `http:` / `https:` / `mailto:` URL.
- ❌ Putting a run object straight into a `record` compartment's row list (`"text": [{ "text": "..." }]`) → ✅ wrap that row's runs in their own array: `"text": [[{ "text": "..." }]]`.
- ❌ Duplicate `id`s → ✅ make them all unique.

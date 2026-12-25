<!-- jiscribe guide 0.13.0+7bfc05a9 -->

# The Jiscribe file format

How a Jiscribe diagram is stored, for a reader who has decided to read or write one of these files directly.
The field-level specification lives in the JSON Schema beside it, [`jiscribe.schema.json`](./jiscribe.schema.json): look up a type's `$def` there for its exact properties, defaults and constraints.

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

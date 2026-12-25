# @jiscribe/doc-tools

Checking, measuring and diagnosing `.jis` documents from Node, reading and
writing them (`./file`), the editing tool set over the shipped shapes
(`./canvas-tools`) and the drawing guides (`./guides`). React- and DOM-free:
the document layer is reached through `@jiscribe/doc`, and the tool set through `@jiscribe/ai-tools`, so this
runs in a CI job, an MCP server or a CLI without a browser anywhere.

`@jiscribe/cli` is the command-line mouth on it (`jiscribe validate` /
`diagnose` / `measure` / `op` / `guide`); the same functions are what an MCP tool should call, so
the answers an AI gets and the answers CI gets cannot drift.

## API

| Function                                          | What it answers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `validateDoc(text)`                               | Is this a sound document? Reads it with the canvas parser and returns what it found.                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `measureWrappedText(text, font, availableWidth?)` | How many lines does this text become, and how big is the block?                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `resolveContentBox(shape)`                        | How much of a shape's box is its text actually laid out in — or is there no box to lay it in?                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `diagnoseDoc(doc, options?)`                      | Does any text land where it should not — overflowing its shape, a connector label wider than the gap it sits in, a line opening on a closing mark (行頭禁則), a frame-based body running over the shape's decoration? Is an svg's reference at risk of resolving to another svg's id? Is a shape stored with a width or height of 0, or holding a coordinate or size past 1,000,000 px? Which fonts were only estimated? Every document of the file is read, a finding inside a `canvas` object carrying its `canvasId`. |
| `listSourceTextObjects(doc)`                      | Which objects hold a body only a drawn canvas can measure (markdown), for a host to measure and hand back as `options.measuredSourceText`? The file's own document only, which is the one a canvas on screen measures as long as nobody has a `canvas` object open there.                                                                                                                                                                                                                                                |
| `formatDiagnostics(diagnostics)`                  | What do those findings read as, one line each, for a person or an AI?                                                                                                                                                                                                                                                                                                                                                                                                                                                    |

### Canvas files: `@jiscribe/doc-tools/file`

Reading and writing `.jis` files. The root has no file reading or writing layer;
this entry is where it lives.

- `toCanvasFilePath(path)` — the gate every canvas file's path goes through
  (`toCanvasImagePath` below is the image's): absolute, a canvas extension
  (`CANVAS_FILE_EXTENSIONS`), resolved through its links.
- `hasCanvasFileExtension(path)` — the name test that gate refuses a path by: a
  canvas extension with something before it, case ignored. The image's is
  `isCanvasImageName` below.
- `loadCanvasFile(path)` / `readCanvasFileText(path)` — the file parsed with the
  same parser `validateDoc` runs, or its raw text for diagnosing a broken one.
- `saveCanvasFile(path, doc, { validatorName, loaded, isNewFile, skipsGeometryMaxCheck })` — written back
  only if the edit adds no finding the loaded file did not carry, takes no shape
  past `GEOMETRY_MAGNITUDE_MAX` that was not past it already (unless
  `skipsGeometryMaxCheck`, for a write putting back what a file held), and only if the
  file has not changed since it was loaded. `validatorName` is what the caller's
  user knows the validation by (an MCP tool, a CLI command); the refusal names it.
  With no `loaded`, `isNewFile: true` refuses the write if a file has appeared at
  the path since the caller found it missing.
- `ensureCanvasFile(path)` — creates an empty canvas, or checks an existing one.
- `createEmptyCanvasDoc()` — the empty document a missing file starts as.
- `prepareAtomicWrite` / `writeFileAtomically` / `readFileSnapshot` — the temp file
  and rename under every write, and the file identity a write-back checks against.
- `realpathDeepestExisting(path)` / `isInsideRoot(rootPath, targetPath)` /
  `isErrnoWithCode(error, code)` — the link resolution under `toCanvasFilePath`,
  the containment test to apply to what it resolves, and the Node error test the
  layer uses.
- `diagnoseImageSources(doc, canvasFilePath)` — whether every `image` names a file
  a host can draw: a `src` relative to the `.jis`'s own directory, an image
  extension, a regular file there whose first bytes open as an image Chromium
  draws under that extension. Each failure is an error, the canvas drawing a
  placeholder box in its place; a link leading out of the directory is a warning,
  the MCP viewer alone refusing it. `diagnoseDoc` reads no file, so this is the
  half of `jiscribe diagnose` and `diagnose_canvas` that does.

- `toCanvasImagePath(path)` / `loadCanvasImageFile(path)` /
  `readCanvasImageFileText(path)` /
  `saveCanvasImageFile(path, doc, { validatorName, loaded, isNewFile, drawImage })`
  — the same four for an image carrying its diagram (`.jis.png` / `.jis.svg`):
  the document is read out of the embedding (as text, unparsed, for diagnosing
  a broken one), and written back by replacing the whole image with what
  `drawImage(doc, format)` draws, refused unless that image carries exactly the
  document. The layer draws nothing itself; the caller brings the browser.
- `writeCanvasImageFile(path, doc, drawImage)` — the same drawing and one write,
  for a document read from another file: no findings check, and whatever is at
  the path is replaced. jiscribe-mcp's `export_image` writes a `.jis.png` /
  `.jis.svg` through it.
- `RENDER_DEFAULT_SCALE` / `RENDER_CONTENT_MARGIN` /
  `resolveRenderContentMargin(doc)` / `resolveRenderBackground(doc, background)`
  — how a document is drawn as an image when nothing else is asked for, shared
  by `jiscribe render` and jiscribe-mcp's redraw of an image so the two draw
  alike: the scale, the margin around the content (none from here when the
  document sets `view.padding`), and the background painted (the colour asked
  for, else the document's own, else white; `"transparent"` paints none).
- `imageFormatOfPath(path)` / `readCanvasImageSource(image, format)` /
  `embedCanvasImageSource(image, format, doc)` /
  `embedCanvasImageSourceText(image, format, text)` — the embedding itself, on
  bytes: which of the two formats a name says, the embedded text or null, and an
  image with its document (or a text as given) replaced.
- `readCanvasImageDocText(image, format)` — the embedded text trimmed with one
  line break after it, or null: the form a host compares an image's document
  in, which a PNG and an SVG give alike (the SVG's embedding reads back trimmed).
  jiscribe-mcp's viewer mirrors an image on display as this text.
- `isCanvasImageName(path)` / `CANVAS_IMAGE_EXTENSIONS` — whether a path is named
  as an image carrying its diagram (`.jis.png` / `.jis.svg`, case ignored), and
  those two extensions. The name alone, the file never
  opened: `jiscribe render` and jiscribe-mcp's `export_image` embed the
  document in an output named so, and `export_image` refuses to write a plain
  picture over one.

Every refusal is a `CanvasFileError` whose message can be shown as it is.

### Canvas tools: `@jiscribe/doc-tools/canvas-tools`

`standardCanvasToolSet` and `standardDocOps`: the `@jiscribe/ai-tools`
declarations over the shipped shape set, with the doc-ops `applyCanvasOp` edits
through, built once from `standardDocPlugins` / `standardAiToolPlugins`.
jiscribe-mcp and the CLI's `jiscribe op` take theirs from here, so a tool is
declared and applied the same way in both. Importing it offers the Node text
measurement, which the doc-ops need for a shape that leaves its height out.

### Drawing a document to photograph: `@jiscribe/doc-tools/render-settle`

The one browser-side entry, imported by the two pages that draw a document into
an image: the CLI's render harness and jiscribe-mcp's drawer. It imports
nothing, so a browser bundle and the CLI's Node side can both take it.
`mountSettledDoc(mountDoc, scope)` mounts the document twice, waiting each
mount out for its fonts and for the images under `scope`, and hands back the
second mount with how many images were still loading when
`IMAGE_SETTLE_DEADLINE_MS` ran out; those are drawn as placeholders.

### Drawing guides: `@jiscribe/doc-tools/guides`

`readDrawingGuide(name)` reads one of the two guides `@jiscribe/doc-schema`
generates (`DRAWING_GUIDE_NAMES`: `drawing`, `json-format`) through node
resolution, and throws a `DrawingGuideError` when it is missing or empty rather
than returning nothing. A host that bundles this stages the guide files where
its bundle resolves them (jiscribe-mcp's `build.mjs`).

## Why validation is the parser

`validateDoc` reads the text with the canvas parser loaded with the shipped shape
set (`@jiscribe/standard-shapes/doc`) — the very thing that opens the file — and
reports nothing else. It covers what the official JSON schema
(`@jiscribe/doc-schema/schema`, what an editor completes and validates against)
covers, at every depth, plus the cross-object rules no schema can express:
duplicate ids, a connector pointing at nothing.

The two severities are the two outcomes a host has:

- **error** — the document does not open. A field missing or of the wrong type, a
  broken value, a rule between objects.
- **warning** — the document opens without the reported field. An unknown property,
  an unknown enum value, a link to a URL the canvas does not open, an object of a
  type this build does not ship (that one is kept as it is, undrawn). The `doc`
  handed back is already without them, so the field is gone from the file on the
  next save.

## Measurement in Node

The document layer measures through whichever implementation a host has offered
(`offerTextMeasurement`), and measuring with none offered throws rather than
guessing. In a browser `@jiscribe/canvas` offers its own offscreen canvas; the
only other candidate is `characters × fontSize × 0.6`, an estimate that gets line
breaking wrong by a wide margin for Japanese. This package supplies the middle
one, `nodeTextMeasurement()`: it reads the very `.woff` files `@jiscribe/canvas`
ships to the browser (`@fontsource/*`) and takes advances off them with fontkit.

- Fontsource splits a family into per-`unicode-range` subsets — 125 of them for
  Noto Sans JP — so `fontFaceIndex.ts` parses the `@font-face` stylesheet once and
  loads only the subsets a text actually reaches.
- A string is split into maximal stretches drawn from one file, and each stretch
  is laid out whole, so kerning and substitutions apply as they do in a browser.
- A family the canvas does not ship is charged the 0.6em estimate instead. A
  diagnosis of such a document is approximate, and says so: `diagnoseDoc` names
  each font stack it estimated in a document-wide warning, the default one
  included when the `@fontsource` packages are not installed.

Offering is idempotent and process-wide; every entry point here does it before
measuring. **A browser is unaffected** — the canvas's own measurement outranks
this one, so an offer made in a process that draws is declined.

## Where the content box comes from

`resolveContentBox` asks the shape's own type. Every shipped type declares where its
text goes on its doc definition (`ObjectDocDefinition.textRegion`), as a function
of the doc: the box, plus whatever field the outline depends on — the callout's
`tail`, the container's `headerHeight`. The rendering layer's
`ObjectTypeDefinition` registers **the same function**, so what a browser draws
the text in and what a Node-side diagnosis measures against are one declaration,
and this package restates nothing.

Four answers are possible, and `resolveContentBox` keeps them apart — a caller
that cannot tell "this shape holds no text" from "you misspelled the type" cannot
report either one usefully:

- **`{ kind: "region", rect }`** — the region, in the shape's own coordinates,
  with the shared text-box padding already subtracted. `isSourceText` marks a
  type that lays its body out itself (markdown, as HTML): plain text measured
  into the region only bounds what that body takes from below, so
  `jiscribe measure` and the MCP `measure_text` give no verdict for it, and
  `diagnoseDoc` judges it only from a measurement taken on a drawn canvas.
- **`{ kind: "outside" }`** — the box does not hold one body of text: the shape's
  text is a caption sized from its own text (`features.text: "label"`: the
  pictograms, the group markers; `"innerLabel"`: an AWS group's title), or its box is divided
  into slots (`record`, `table`), or it carries no text at all. Nothing about such
  a shape's size can make its text overflow, so `diagnoseDoc` does not measure it against the box (only where
  the author's newlines open a line, a label being wrapped by nothing) and
  `jiscribe measure` reports the text's own size with no verdict. A type that stacks its content by a rule of
  its own checks that content itself where it declares how
  (`ObjectDocDefinition.diagnoseOverflow`), and `diagnoseDoc` reports each
  finding as an error — a record too short for its compartments.
- **`{ kind: "boxless" }`** — a type of a page document (`page`, `paragraph`), where
  text wraps to the page and nothing has a box. `jiscribe measure` and the MCP
  `measure_text` tool refuse it with one sentence (`formatBoxlessMeasureRefusal`).
- **`{ kind: "unknown" }`** — the type is not one this build ships, so nothing
  declares anything about it. `jiscribe measure` and the MCP `measure_text` tool
  report it as an error. Within a document the case does not arise: a type the
  parser does not know never reaches `diagnoseDoc`, and a `"body"` / `"source"`
  type declaring no region is refused when the parser is built.

## The connector label check

A connector's label has no box of its own to overflow: it is drawn over the line
at whatever width its text comes to, so what it can run out of is the space
between the two shapes the line joins. `diagnoseDoc` warns when the label's
longest line is wider than that gap.

Only the one arrangement whose drawn path is certain is judged — both endpoints
attached to shapes the package can box, no stored waypoints, no label `offset`,
and the two boxes standing across from each other on an axis (overlapping on the
other). An elbow, a diagonal, a self loop or a free endpoint is passed over
rather than guessed at. The box's padding and border are left out of the width:
they are background, and a shape's own margin has room for them.

## What `diagnoseDoc` does not check

Only facts about what a reader of the document sees — text that cannot be read
where it is drawn (overflow, a label drawn over the shapes), typography that
breaks a convention every document shares (a line opening on a closing
punctuation mark, a frame-based body running over the shape's decoration), and
an svg reference that may resolve to another svg's markup. All but
overflow are warnings: the remark is what a careful author would make, and the
document may mean it.

Shapes overlapping are not reported, not even one hidden whole under another's
fill: shapes layered on purpose are common — in an illustration nearly every
overlap is — and telling which is meant needs the author (the `find_overlaps`
tool lists them). Spacing, aspect ratio and the rest of the
layout rules in a project's own design guide are matters of taste and belong in
a rule file, not in the default check.

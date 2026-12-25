# Changelog

All notable changes to the Jiscribe engine are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

What is recorded here is what moves with the engine as a whole: the `.jis`
format, the shapes, the canvas, the CLI and the packages under `packages/`. The
MCP server and the VSCode extension keep their own changelogs for their own
surface — [apps/mcp/CHANGELOG.md](apps/mcp/CHANGELOG.md) and
[apps/vscode-extension/CHANGELOG.md](apps/vscode-extension/CHANGELOG.md).

## [Unreleased]

### Added

- **A file can be a document of text: its `root` holds one `page` instead of a
  drawing (file format, `@jiscribe/doc`).** The page's `children` are
  `paragraph` objects, each a `text` and a `kind`: `title`, `heading1` to
  `heading3`, `body` (what a missing one means), `bullet`, `numbered`, `quote`
  or `code`, a list item with a `listLevel` of 0 to 8. The page may turn on
  `headingNumbers`, and the file's `background` is the color of the paper. How
  a paragraph looks follows from its `kind`, so it holds no style, and its runs
  no size or family; list marks and heading numbers follow from the order and
  are not stored. A page beside anything else, a page in a group or a `canvas`,
  a paragraph outside a page and a shape directly in one are errors, the first
  naming the objects to remove; an object of a type this build does not know is
  kept in a page as anywhere else. An unknown `kind` is dropped with a warning.
  The JSON schema and the AI guide describe both forms of `root`.
  `@jiscribe/doc` exports `isPageDocument`, `readPage`, the `PageDoc` and
  `ParagraphDoc` models (`ParagraphKinds`, `DEFAULT_PARAGRAPH_KIND`,
  `isParagraphKind`, `MAX_LIST_LEVEL`, `PARAGRAPH_TEXT_RUN_KEYS`),
  `isObjectId` (whether a value may be an object's `id`),
  `PARAGRAPH_LOOKS`, `calcParagraphSpaceBefore`, `calcParagraphMarkers` and
  `PageOnlyObjectTypes`, and `TextType` gains `"paragraph"`. A plugin's type may
  neither declare that text type nor be named `page` or `paragraph`.
- **`<Canvas>` shows a document of text as a page to write on
  (`@jiscribe/canvas`).** Headings, lists with their marks and numbers, quotes,
  code and the runs' styles are drawn in one column on a sheet in the
  document's `background`, which scrolls by wheel, keys or the handle's
  `viewport`. Text is typed, split, joined, moved by dragging and deleted
  across paragraphs, with an undo history of its own. Copied text goes to other
  programs with its headings, lists and formats and comes from them with the
  same; pasted into a page again it is as it was, a color and a highlight
  included, and what was cut keeps its ids. A paragraph's kind is picked from a list
  or typed as a symbol and a space at the start of a line (`#`, `-`, `1.`, `>`,
  ` ``` ` and their full-width forms), Tab and Shift+Tab move a list item in and
  out, and a menu over the selected text and the canvas's own keys make it bold,
  italic, struck through, code, highlighted, colored or a link. The numbers of
  the headings are a button's to turn on. A link opens
  on a click with Ctrl/Cmd, and on a plain one under `viewOnly`, which leaves
  the text to be read and copied. An object of an unknown type is a box with
  the type's name, to be selected and deleted. Every letter is an `onCommit`,
  and so is every word composed with an IME once it is over; a document that
  comes in meanwhile waits for that and is merged with the word by paragraph.
  `onCommit` takes a third argument, `CanvasCommitInfo`, whose `undoStepKey`
  names the undo step a letter belongs to for a host with a history of its own;
  it is null for every commit of a canvas. The handle's `selection` is of the
  page's blocks and `history` its own; there is nothing to measure or export.
  `onViewportChange` tells the scroll position as `minY`, and
  `initialConfig.viewport.minY` is where it starts. The handle's `notices` are
  shown as over a canvas. The screen changes with the document when a mounted
  canvas is given the other kind, and the notices stay up. Of the host's
  `toolbar.sections` a page draws the `slot` items and undo, redo and the
  shortcut help, which lists the keys of a page, as two pills over its top
  corners. A host whose
  `initialConfig.objectTypes` leaves out `page` shows an empty, view-only
  canvas for such a file and hears no `onCommit` of it. `CanvasMessages` gains
  `pageDocumentLabel`, `pageInputLost` and the words of these controls
  (`page…`). The CLI's `preview` shows such a
  file too, to be read only.
- **The document ops, the AI tools and the CLI answer for a document of text
  (`@jiscribe/doc`, `@jiscribe/ai-tools`, `@jiscribe/doc-tools`,
  `@jiscribe/cli`).** Reading, `setTexts`, `setInlineTextStyles`,
  `setExtraProps` (a paragraph's `kind` and `listLevel`, the page's
  `headingNumbers`), `setMeta`, `reorderObjects`, `deleteObjects` and
  `setBackground` work on its paragraphs. A run takes no size or family and
  code no run style; a `kind` that is no list drops `listLevel`; every
  paragraph may go, the page may not. A question about a box, a connector or a
  group is answered with none. An op that places, sizes, turns, connects,
  groups or adds shapes, or sets the view, and `getGroupMembers`, throws the new
  `CanvasOnlyOperationError`, which an AI reads as "a page document has no
  coordinates: set_positions works on a canvas only". The tools' results are
  worded for a page ("moved … to the top of the page"), and
  `get_interaction_status` asks an AI to wait for nothing there. A page
  document cannot be drawn as a picture yet: `jiscribe render`,
  `capture_canvas` and a change to a `.jis.png` / `.jis.svg` carrying one are
  refused with that sentence (`PAGE_PICTURE_REFUSAL`), before a browser is
  started. `jiscribe measure --shape paragraph` says that there is nothing to
  measure: `resolveContentBox` answers the new kind `boxless` for `page` and
  `paragraph`. `@jiscribe/doc` also exports `describeCanvasOnlyRefusal` and
  `isListParagraphKind`, and `@jiscribe/doc-tools`
  `formatBoxlessMeasureRefusal`.
- **A `canvas` object type holds a whole document inside a frame (file
  format, `@jiscribe/doc`).** `x` / `y` / `width` / `height` are the frame;
  `doc` is a complete document (`version`, `root`, and optionally `meta`,
  `background`, `view`) with a coordinate space of its own. A file is now a set
  of documents: its own and one per `canvas`. Ids are unique across all of
  them; a connector may end on the frame, but one inside `doc` joins only
  objects of that same document. One level only: a `canvas` inside a `doc`, at
  any depth, is refused as "a canvas inside a canvas is not supported". The
  frame is never turned or flipped and has no text, stroke or fill; a new one
  is 320×200 with an empty document. Every parse stage reads the nested
  document as it reads the file's own, and reports its errors with full paths
  (`root[0].doc.root[1].x`), save the nesting depth, which is counted through the
  whole file. `ObjectFeatures.nestedDoc` declares the type;
  a plugin may not declare it or use `doc` as an extra key. `@jiscribe/doc`
  exports `readNestedDoc`, `readFileDocuments` (`FileDocument`),
  `reissueNestedDocIds`, `calcNestedCanvasFit` (`NestedCanvasFit`),
  `checkNestedDoc` (`DocDataParseResult`), `holdsNestedDoc`, and the
  `NestedCanvasDoc` model with its defaults. The JSON schema describes the
  nested document as `NestedDocument`, whose `root` and groups admit no
  `canvas`.
- **The canvas draws a `canvas` object's document inside its frame
  (`@jiscribe/canvas`).** The nested document is scaled down to fit the frame,
  never up, centered and clipped to it, over its own `background` (the page's
  color shows through where it has none). A text too small to read at the
  fitted size is left undrawn as elsewhere, and a label knocks out the nested
  surface. A thin outline marks the frame on screen and is left out of an
  export. The frame is picked, moved, resized freely, deleted, ordered, grouped
  and connected to like a shape, and offers no rotation knob, no flip and no
  text; the property panel shows its position and size only. Paste, Duplicate
  and an Alt-drag give the copied document fresh ids throughout; a pasted
  nested document is checked in full against the canvas's shape set and the
  paste refused if it fails. The fonts and images the nested document draws are
  loaded with the page's own.
- **A `canvas` object is opened on a screen of its own and edited there
  (`@jiscribe/canvas`).** A double-click, Enter or the new button in its
  selection menu shows its document alone, whole and no larger than life; the
  new item left of undo on the toolbar, or Escape once nothing is selected or
  open, goes back. An edit made there is one edit of the file: one save, one
  step of the one undo history, in which an undo that changed something else
  goes back to show it. Objects are copied, cut and pasted between the two;
  a `canvas` object is neither offered nor pasted inside one. The file's own
  document stays mounted underneath, `inert`, so an export taken meanwhile is
  still of the whole file. New commands `openCanvas`, `closeCanvas` and
  `escapeCanvas`: a host listing `CanvasConfig.commands` names them to have
  this, and without `openCanvas` a canvas object stays display-only (with it but
  without `closeCanvas` the canvas throws at mount). New
  toolbar item `closeCanvas` (in `DEFAULT_TOOLBAR_HISTORY_SECTION`; put before
  a host's sections holding none), and a floating button in its place while
  `toolbar.show` is false. `interaction.getStatus()` gains `openCanvasId`. The
  ref's `viewport`, `selection`, `measure` and `interaction`, and
  `onSelectionChange`, answer for the document on screen, in its own ids and
  coordinates; `onViewportChange` keeps to the file's own, as does `ref.export`
  unless `CanvasExportOptions.document` is `"open"`, and `ref.history` is the
  file's one stack.
- **An empty `canvas` object is placed from the shape library
  (`@jiscribe/canvas`, `@jiscribe/standard-shapes`).** Drawn over an area once
  picked, or dragged onto the canvas, as a rectangle is: the type registers a
  `canvas` preset, and the exported `basicStencilCategory` lists it, so every
  host spreading that category gains it, as does one left on the default
  library. Neither bar pins it by default. An opened `canvas` object offers it
  nowhere, on a bar that does pin it included. The frame's outline takes the
  secondary text color (`foregroundMuted`, before `border`), to be seen on a
  dark page and a light one: an empty frame shows nothing else.
- **The document ops and the AI tools reach inside a `canvas` object
  (`@jiscribe/doc`, `@jiscribe/ai-tools`, `@jiscribe/doc-tools`).** An op
  naming ids works on the document holding them, in that document's
  coordinates; ids from two documents at once are refused, naming where each
  sits. New ids are unique across the whole file. `DocOps` methods that add,
  connect, route, lay out, measure the whole drawing or set a document's
  background, view or meta take an optional trailing `canvasId` (a nested
  document's view takes a padding only), and `addObject` takes a `doc` for a
  `canvas`, checked as the parser checks one. `replaceObject` checks a
  canvas's replacement `doc` the same way, and `setExtraProps` refuses `doc`.
  `listObjects` and `findObjects` walk the whole file, a nested object's
  summary carrying `canvasId` straight after its canvas, and
  `ObjectFilter.inCanvas` keeps one document's objects.
  The tools follow: `add_objects` takes `parentCanvasId`, `find_objects`
  `inCanvas`, and `get_combined_bounds`, `connect_many`, `set_background`,
  `set_document_view`, `set_meta`, `layout_objects` and `route_connectors`
  `canvasId`. Screen tools are about the document on screen, that of the
  `canvas` object the person has open or the file's own: an id held in another
  is refused, naming where it is, and while one is open every answer names it
  (`@jiscribe/ai-tools/client` exports `findOtherDocumentIdRefusal`,
  `findOnScreenDoc`, `readOpenCanvasId` and `appendOpenCanvasNote` for a
  host's own tools; `applyHandleOp` and `captureCanvasImage` take the drawn
  document, and `CapturePng` has to pass `options.document` on).
  `diagnoseDoc`, `diagnoseImageSources` and the write-back's coordinate bound
  check every document of the file, a finding inside a canvas carrying
  `canvasId` (`Diagnostic.canvasId`).
- **Part of a text can carry a link, a highlight and inline code.** A run
  (`TextRun`) takes three more fields: `link`, an absolute `http:` / `https:` /
  `mailto:` URL; `highlight`, a CSS color painted behind the characters (not
  `"auto"`); and `code: true`, drawn and measured in the monospace family unless
  the run sets a `fontFamily`. They exist on a run alone, so a shape or a slot
  has none, and styling the whole shape leaves them. The format stays at
  `version: 1`, and an older build opens such a file and draws the text without
  them. A `link` to any other URL (a relative path, `javascript:`) is dropped
  with a warning and the file opens; any other malformed mark is an error.
  Rewriting a text keeps a link on the characters that stay, and gives it to new
  ones only inside the link or in place of part of it. The canvas draws them, on
  shapes and connector labels alike: a link underlined in the text's own color,
  a highlight behind the characters, inline code on a rounded tint. The text
  editor shows the same and keeps them through an edit, and an exported SVG
  carries each link as an `<a>`. While editing, pressing a link picks the shape
  or the label it is in, or the `canvas` object drawing it, and opens nothing; a
  link in a Markdown shape, which a very short click used to open, now does the
  same. In preview (`viewOnly` included) a click or a tap on a link opens it in
  a new tab, a drag from one still pans, and a right-click gives the browser's
  own menu; in a Markdown shape that goes for `http:`, `https:` and `mailto:`
  links, and any other (a relative path, `#heading`, `tel:`) takes no press. A
  paste whose text holds a malformed mark is refused; inside a pasted `canvas`
  object, a link to a URL that is not allowed is dropped instead.

  All three go on and come off by hand, over the characters selected in the
  text editor or the whole text of the selected shapes and labels: inline code
  with Ctrl/Cmd+E, a highlight with Ctrl/Cmd+Shift+H (in the color picked last)
  and a link with Ctrl/Cmd+K, which opens the field its URL is typed into. The
  floating menu carries a highlight button (six colors, and none) and a link
  button beside Bold, the properties sidebar all three, wherever the `textFormat`
  item is listed; text with no character is offered none of them. The field
  completes `example.com` to `https://` and a mail address to `mailto:`, refuses
  what makes neither, and has buttons that open the link in a new tab and take it
  off. With the caret in a link and nothing selected, the field is about that
  whole link. A Markdown body takes none of this.

  For a host and a plugin (`@jiscribe/canvas`): `CoreStyleIntent` gains `link`
  (`url`), `highlight` (`color`, `undefined` in either taking it off) and `code`
  (`on`), and `TEXT_STYLE_INTENT_KINDS` lists them. A part kind that spells the
  text kinds out by hand in `styleIntentKinds` loses every text item of the menu
  and the sidebar until it adds the three; take them from the constant instead. A type
  with a style kind of its own named `link`, `highlight` or `code` has to rename
  it, as those names now belong to the core. `ICanvasRegistries` gains
  `objectMenu` and `propertyPanel`; `CanvasControllerState` gains
  `linkFieldFocusRequest` and `lastHighlightColor`, required fields; and
  `CanvasMessages` gains `menuCode`, `menuHighlight`, `menuNoHighlight`,
  `menuLink`, `menuOpenLink`, `menuRemoveLink` and `menuLinkRefused`. The keys
  are three new commands, `toggleCode`, `toggleHighlight` and `editLink`: a host
  whose `initialConfig.commands` lists the commands it enables has to add them,
  or the keys, the inline code button and the floating menu's link button do
  nothing.

- **`docOps.setInlineTextStyle(s)` set the marks, and `null` takes one off**
  (`jiscribe op … set_text_styles` and `table_set_text_style` too).
- **`@jiscribe/doc` exports the run style**: `TextRunMarks`, `TextRunStyle`,
  `TextRunStyleChange`, `TEXT_RUN_MARK_KEYS`, `TEXT_RUN_STYLE_KEYS`,
  `hasValidTextRunStyle`, `isSameTextRunStyle`, `pickDefinedTextRunStyle`,
  `resolveRunFontFamily` (the family a run is drawn in), `isTextLinkUrl` with
  `TEXT_LINK_URL_PATTERN` / `TEXT_LINK_URL_MAX_LENGTH`, and
  `findTextRunStyleProblem` (why a style may not be written on a run).
  `@jiscribe/ai-tools-sdk` exports `textRunMarkSchema` for a plugin tool
  decorating part of a text.
- **Canvas: a host can tell the user something over the drawing
  (`CanvasHandle.notices`).** `ref.current.notices.show(notice)` puts a short
  text at the bottom centre of the canvas area, and `clear(id)` takes it down;
  `show` with an id already up replaces that notice instead of stacking another.
  A notice's `lifetime` says how it goes away: `"untilCleared"` stays until the
  host clears it, and the user can only minimize it to a ⚠ mark that brings it
  back; `"untilDismissed"` stays until the user closes it; `"timed"` goes away on
  its own, after 2 seconds as an `"info"` and 6 as a `"warning"`. The first two
  take `details`, lines a "Show details" button opens and that can be selected
  and copied, 100 at most (`MAX_NOTICE_DETAIL_LINES`). What the user closed or minimized stays so through further `show`s
  of the id, until it is cleared. The pointer passes through a notice to the
  drawing, except over its buttons and its opened details. Notices are drawn in
  preview and under `viewOnly` too, and are not in exported images. The types are
  `CanvasNotice` and `CanvasNoticesHandle`, and `messages` takes six new strings,
  `noticeShowDetails`, `noticeHideDetails`, `noticeDismiss`, `noticeMinimize`,
  `noticeRestoreMinimized` and `noticeMoreDetails`, the last two with a `{count}`
  that is replaced with a number.
- **`collectLossyContent` (`@jiscribe/doc`).** What saving a just-parsed document
  would drop or rewrite, from its `ok.warnings`: `{ count, details }`
  (`LossyContent`), with one line per piece of content, cut to the number of lines
  given and to 300 characters each. A warning about content that is written back as
  it was, an object of an unknown type that has an id, is not counted; it now
  carries `keptOnSave: true`.
- **`formatDetailLine` (`@jiscribe/doc`).** Makes any text one line of a list shown
  to a person: 300 characters at most, a longer one ending in "…", with its line
  breaks turned into spaces. The lines of `collectLossyContent` go through it.
- **`readCachedLabelTextBoxSize` from `@jiscribe/doc`.** What `calcLabelTextBoxSize`
  answers, measured once per body object.
- **`ObjectFeatures.transform` takes an object form, one flag per part
  (`@jiscribe/doc`).** `{ turnAndFlip?: boolean; aspectLock?: boolean }`:
  `turnAndFlip` gives the type's doc `rotation` / `flipX` / `flipY` and its
  state `rotation` / `scaleX` / `scaleY`; `aspectLock` gives both
  `lockAspectRatio`. `true` still means both; omitted, `false` or `{}` means
  neither. A frame type without `turnAndFlip` is a frame on the canvas all the
  same: it is resized, snapped, hit, anchored by connectors (edge anchors and
  outline snapping included) and exported as an unturned one is, its state
  carries no turn fields and none is written back. A selection holding such an
  object at any depth offers no rotation knob or field, refuses a rotation
  gesture and a stated rotation, and stops a resize at the opposite edge
  instead of flipping; `docOps.setRotation` skips such an object into
  `ignoredIds` and refuses a group holding one, naming it (a polyline, a
  polygon or a connector, which declare no `transform`, are skipped too, but a
  group holding one still turns). `readTransformFeatures` reads the
  declaration as a `TransformFeatures` (`{ turnAndFlip, aspectLock }`),
  `collectTransformKeys` gives the transform fields a doc of the type may
  carry, and `isUnturnableFrame` tells a type a selection or a group holding it
  may not be turned for. `docOps.listTypes` gives every type's `transform`
  flags.
- **A coordinate or size past 1,000,000 px either way is held off.**
  `@jiscribe/doc` exports the bound as `GEOMETRY_MAGNITUDE_MAX`, and
  `findGeometryValuesOverMax` (with its result types `GeometryValueOverMax` /
  `GeometryValueOverMaxKind`) lists every stored value past it: a geometry's
  position and size, each vertex and handle of `points`, a connector's free
  end and its label's offset, a block text's width, group children included.
  `diagnoseDoc` warns about each shape holding one, naming the tool that
  brings it back (`jiscribe diagnose` reports it), and doc-tools'
  `saveCanvasFile` / `saveCanvasImageFile` refuse, with
  `IntroducedDiagnosticsError`, a write that takes a shape past it — judged by
  shape (id and type), so a file already holding one stays editable, the shape
  itself included. The option `skipsGeometryMaxCheck` lets a write that puts
  back only what a file held (an undo) through; `jiscribe extract` writes with
  it, the image already carrying the values. The parser does not check the
  bound, so such a file opens as before, and the JSON schema does not state
  it. A capture or an export of the whole canvas has to take such a shape in,
  and draws the rest too small to read or not at all.
- **`diagnoseDoc` warns about a shape stored with a width or height of 0**
  (an `ellipse`'s `rx` / `ry`), which is drawn as a line or not at all and
  leaves next to no box to select; `jiscribe diagnose` reports it. The parser
  still takes 0, so such a file opens as before. Which fields count is decided
  by the type's `features.geometry` (`rect` and `ellipse` only), so a rect's
  corner radius of 0 or a horizontal polyline is not reported.
- **`@jiscribe/doc` exports `collectGeometryExtentKeys`**: the doc fields that
  hold a geometry's size (a rect's `width` / `height`, an ellipse's `rx` /
  `ry`), read off the same declaration the parser validates them by.
- **`@jiscribe/ai-tools` exports `MIN_OBJECT_BOX_SIZE`**: the smallest width
  and height `add_objects` and `resize_objects` give a shape's box, for a host
  whose own tools size a box another way to derive its floor from.
- **`@jiscribe/geometry` exports `calcRotatedFrameScaleFactors`** (and its
  result type `RotatedFrameScaleFactors`): what a rotated frame's own width and
  height are multiplied by when the space it sits in is stretched along the
  axes, the rule the canvas resizes a group's rotated children by and the doc
  ops `resizeObject(s)` now do too.
- **`@jiscribe/geometry` exports `IDENTITY_TRANSFORM`**: the `Transform` of a
  frame never turned or flipped (rotation 0, scale 1), frozen and shared.
- **Canvas: Alt-dragging a shape duplicates it.** A move drag that starts with
  Alt held drags a copy of the selection and leaves the original in place; the
  copy is selected, and one undo takes it away. Released where it started (a
  short drag snapping back onto the original included), the drag copies
  nothing and leaves no history entry. What is copied and where the copy goes
  match Duplicate (Ctrl/Cmd+D): the selection with its descendants, and the
  connectors attached only to copied shapes. Only the Alt at the start of the
  drag counts, and touch drags never copy. `CanvasDrag` gains
  `objectsBeforeDrag`, a required field: the objects the drag opened on.
- **Canvas: a polyline or polygon can be drawn one vertex at a time.** With
  either tool armed, a click on the canvas places the first vertex, and each
  click after it places the next, over shapes already there as well; once one
  is placed, a drag places a vertex where it is let go. With a mouse or pen, a
  rubber band runs from the last vertex to the pointer, under the same Shift
  axis lock and snap guides as drawing by dragging, and the first vertex
  carries a marker that fills in where a press would close the path on it. A
  double click, Enter, Escape or a click on the first vertex finishes the
  path: a polygon closes, and a polyline closed on its first vertex ends on a
  copy of it. The shape is placed and selected and the tool disarmed in one
  history entry; too few vertices for the type place nothing and disarm the
  tool. Backspace, Delete and Ctrl/Cmd+Z take back the last vertex, and taking
  back the only one leaves the tool armed. On touch, a tap places a vertex and
  a double tap finishes, with no rubber band. While a path is open, undo and
  redo are out of reach, the toolbar's buttons and the history handle's `undo`
  / `redo` / `revertTo` included. Dragging with no vertex placed still draws a
  line or a regular pentagon as before, but a click with these tools no longer
  disarms them. The keys are two new commands, `finishPathDraw` and
  `removeLastPathPoint`: a host whose `initialConfig.commands` lists the
  commands it enables has to add both, or Escape, Enter, Backspace and Delete
  do nothing while a path is open (a double click and a click on the first
  vertex still finish it), and Ctrl/Cmd+Z goes to its `onUndo`, if it has one.
  A shape type takes part through `ObjectFactory.createDocFromPoints`, an
  optional method building a doc from vertices: a type whose factory has it
  beside `createDocFromBounds` is drawn this way
  (`ObjectFactoryRegistry.supportsPathDrawing` / `createDocFromPoints`). The
  state gains `CanvasControllerState.pathPreview`, a required field, and the
  `"draw"` `CanvasMode` an optional `path`. `interaction.getStatus()` reports
  an open path as `isDrawingPath` and counts it toward `isBusy`, beside a
  drag, a coasting pan and an open text editor.
- **Canvas: a preview, to look at a diagram without editing it.** A toggle (the
  `previewToggle` toolbar item and the `togglePreview` command) at the end of
  `DEFAULT_TOOLBAR_VIEW_SECTION`, set off from zoom to fit by a divider, enters it:
  the chrome is hidden — the toolbar, the stencil bar, both sidebars, the
  ObjectMenu and the context menu — and the only control left is an exit at
  the top right, a faint icon that shows as a pressed toggle in a pill while
  hovered or keyboard-focused; Escape leaves too. A drag with any button pans, a mouse or pen drag coasting on after release, and the wheel,
  pinch and zoom commands zoom, and a click on a link opens it; nothing is
  selected, edited, drawn or pasted, and the shortcuts outside the view category
  do nothing. Leaving brings back
  the chrome in the form and with the panels it had. It is not persisted with
  the sidebars. A host showing the default view section gets the toggle with
  no change; one passing its own sections adds the item to offer it. A host
  can also hold the canvas in preview itself with the new `viewOnly` prop on
  `Canvas`: from the first paint, with no chrome at all and no way out on the
  canvas (`togglePreview` is refused while it is set). It is live; turning it
  on mid-drag cancels the drag and commits an open text edit, and turning it
  off returns to editing, not to a preview the toggle had entered before. In
  preview the selection handle selects nothing, and an AI's `select_objects`
  names preview among the reasons an id was not selected.
  `interaction.getStatus()` reports it as `isPreviewing`, whoever entered it,
  and leaves it out of `isBusy`. `CanvasMessages` gains `toolbarPreview` (the
  toggle) and `previewExit` (the exit).
- **Canvas: Space and a left drag pan.** While the canvas has focus and Space
  is held, a mouse or pen left drag pans the view wherever it starts, over a
  shape, a handle or with a drawing tool armed included, and coasts on after
  release like a middle-button pan; it changes nothing else, and a click does
  nothing. Everything in the canvas area shows `grab` meanwhile, and the drag
  `grabbing`. Letting go of Space mid-drag keeps the pan to the release. A
  polyline or polygon being placed keeps its vertices and hides its rubber
  band while Space is held. Space
  stays a typed space in a text field or a text edit, is left alone with a
  modifier held or under `gestureHandling: "cooperative"`, and yields to a
  command bound to it. The state gains `CanvasControllerState.isPanKeyHeld`, a
  required field.
- **CLI: an image can be the only file a diagram is kept in.** `validate`,
  `diagnose`, `render` and `preview` take a `.png` or `.svg` with a document
  embedded (one `render` or an editor's export wrote) wherever they take a
  document, so `jiscribe render fig.jis.png -o fig.jis.png` draws a diagram
  again in place. `jiscribe extract <image> -o <out.jis.json>` writes the
  embedded document out as a canvas file. An image carrying no
  document is an error, where it used to be reported as a JSON syntax error.
- **CLI: `op` edits a `.jis.png` / `.jis.svg` in place.** The tools run on the
  document embedded in the image, and the image is written back as a fresh
  drawing of the result, taking `render`'s `--scale`, `--region`, `--background`
  and `--browser`. Drawing needs a Chromium: without one the run fails and the
  image is left as it was, so the picture and the document it carries never
  part. Where there is no browser, `extract` the document and edit that.
- **`@jiscribe/doc-tools/file`: reading and writing an image that carries its
  diagram** — `toCanvasImagePath`, `loadCanvasImageFile`, `saveCanvasImageFile`
  (the caller supplies the drawing), and the embedding on bytes
  (`imageFormatOfPath`, `readCanvasImageSource`, `embedCanvasImageSource`).
  `readCanvasImageFileText` reads the embedded document as text, unparsed. How
  an image is drawn when nothing else is asked for — `RENDER_DEFAULT_SCALE`,
  `RENDER_CONTENT_MARGIN`, `resolveRenderContentMargin`,
  `resolveRenderBackground` — is exported from here too, so `jiscribe render`
  and jiscribe-mcp draw alike.
  `embedCanvasImageSourceText` embeds a text as given,
  `readCanvasImageDocText` reads the embedded text in the one form a PNG and
  an SVG give alike (trimmed, one line break after it), and
  `CANVAS_IMAGE_EXTENSIONS` names the two extensions. `writeCanvasImageFile`
  draws and writes a document read from elsewhere into an image, replacing
  what is there without the findings check `saveCanvasImageFile` applies.
  `hasCanvasFileExtension` tells a path named as a canvas file, the test
  `toCanvasFilePath` refuses a path by.
- **Canvas: a single polygon or polyline turns on a rotation knob.** Selecting
  one shows the knob beside its vertex handles, with no resize handles. The
  shape keeps no angle: turning it moves its vertices. Its frame and knob stay
  turned while it stays selected, so the next turn starts from where the knob
  was left; selecting it anew or undo frames it upright again. The canvas holds
  that angle in `CanvasControllerState.selectionPolyRotation`, which is never
  saved.
- **Canvas: a polygon's or a polyline's curve handles can be edited by hand.**
  Picking a vertex shows a knob at the tip of each handle it holds; dragging
  one reshapes the curve, the opposite handle turning along while the two are
  in one line (hold Alt to move one alone), and a double click removes it.
  An Alt-drag on a vertex pulls a symmetric pair of handles out of it, the
  vertex staying put. A curved segment's insert handle sits on the curve and
  splits it without changing its shape.
- **`.jis`: a polygon or a polyline can curve.** A vertex in `points` may carry
  `handleIn` / `handleOut`, offsets from the vertex that make the segment to
  its neighbour a cubic Bézier; a polygon's closing segment takes the last
  vertex's `handleOut` and the first vertex's `handleIn`. The canvas draws such
  a shape as a path, measures its box and its hit area by the curve, aims an
  arrowhead on a curved end from the point the head's length back along the
  curve to the end, so the head runs along the stretch of curve it covers, and
  keeps the handles through a move, a
  rotation, a group resize, a vertex drag, copy and paste. `add_objects` and `set_points_many` (MCP, and `jiscribe op`) take
  them. A connector's waypoints stay plain points.
- **`@jiscribe/geometry`: lengths along a cubic Bézier, and where a poly line's
  arrowheads are aimed from.** `calcCubicBezierArcLengths` measures a curve at
  equal steps of t, and `calcCubicBezierTAtArcLength` reads from that one
  measurement the t a distance along the curve is reached at;
  `calcCubicBezierTAtArcLengthFromEnd` does the same for a distance back from
  the curve's end. `POLY_CURVED_END_LENGTH_STEPS` is the step count a poly line's curved
  end segment is measured over, both where the canvas stops the line under a
  head and where the head is aimed from. `calcPolyEndAimPoints` gives the point
  each end aims its head from: on a curved end segment the point a given
  distance back along the curve, otherwise the tangent point
  `calcPolyEndTangentPoints` gives. `@jiscribe/doc`'s `calcArrowHeadRadians`
  takes an optional second argument, `headLengths` (`{ start, end }`, world
  units), and aims a curved end from that point when it is given; left out, both
  ends aim along the tangent as before. `calcCubicBezierPointAtArcLength` and
  `calcCubicBezierPointAtArcLengthFromEnd` give the point a distance along a
  curve from its start and back from its end. `@jiscribe/doc`'s
  `calcCurvedConnectorArrowHeadRadians` aims the heads of a curved connector
  the same way, from its spans.
- **Canvas: the state says whether a pointer press is held.**
  `CanvasControllerState.isPressHeld`, a required field, is true from a press
  on the canvas until it is let go, cancelled, held into a long press or turned
  into a pinch, whether or not it has started a drag.
- **Canvas: align and distribute the selection from the sidebar.** Eight new
  commands, `alignLeft`, `alignHorizontalCenter`, `alignRight`, `alignTop`,
  `alignVerticalCenter`, `alignBottom`, `distributeHorizontally` and
  `distributeVertically`, sit as icon buttons in two new rows of the properties
  sidebar's Arrange section, labelled by the new messages `propertyPanelAlign`
  and `propertyPanelDistribute`. Each selected object moves as one block along
  one axis only: a group with its children, measured by the box around the
  shapes in it (a connector among them left out); a rotated shape by the
  axis-aligned box it occupies; a container shape without what lies inside it.
  Align brings every object's edge or centre onto that of the box around them
  all (two objects or more); distribute takes the objects in the order of their
  leading (left or top) edge, keeps the first and the last in that order and
  spaces the ones between with equal gaps (three or more). One press is
  one undo step, and a press that moves nothing records nothing. They have no
  shortcut and no menu entry; a command a host's `commands` leave out gets no
  button, and a row left with none is not drawn. The Japanese label of the
  Arrange section is 「重なり・整列・グループ」 instead of 「重なりとグループ」.
- **`@jiscribe/doc`: `calcAlignDeltas` and `calcDistributeDeltas`.** How far
  each of a list of boxes moves to align it on an edge or to spread the list
  along an axis, the calculation behind both the doc ops `alignObjects` /
  `distributeObjects` and the canvas's align and distribute commands.
  `isHorizontalAlignEdge` tells which axis an edge's deltas are along.
  `AlignEdge` and `DistributeAxis` are exported from the root as before.

### Changed

- **`BUILTIN_OBJECT_DEFINITIONS` (`@jiscribe/canvas`) is typed by the names it
  holds.** Its keys were typed `ObjectType`, which takes any string, so reading
  a name it does not hold compiled and gave `undefined`; that is now a type
  error. What it holds is unchanged: the types of a page document, which are
  no objects of a canvas, are not among them.
- **`docOps.setInlineTextStyle(s)`, `set_text_styles` and `table_set_text_style`
  refuse a value the document could not hold**, before anything is written. An
  unsafe `fontColor` used to be written, and the file then failed to open.
- **`docOps.setBackground` and `set_background` refuse a color that is not safe
  CSS** (`background: must be a safe CSS color value`), for the same reason.
- **The desktop app (proof of concept) opens a `mailto:` link in the mail app.**
  It used to open `http:` and `https:` links only, in the system browser; any
  other scheme still opens nothing.
- **Canvas: a failed copy or image export is reported at the bottom centre, for
  6 seconds.** It used to be a red box at the bottom right that went away after 4.
  It is now one of the canvas's notices, stacked with those the host shows
  through `CanvasHandle.notices`.
- **Canvas: a shape whose drawing throws is marked, and a notice says so.** It
  used to vanish with nothing but a console warning, while its data stayed in the
  document. A dashed frame with a ⚠ now stands in its place, exported images
  included, and can be selected, moved and deleted as the shape itself. A notice
  gives the number of such shapes and, under "Show details", the type, id and
  reason of each; both go once the shape draws again. `messages` takes the new
  string `noticeUndrawnObjects`, with a `{count}`.
- **`calcLabelTextBoxSize` (`@jiscribe/doc`) measures on every call.** It used to
  keep the size on the body it was given, which its name did not say. The size is
  the same. The cached form is the new `readCachedLabelTextBoxSize`, with the same
  arguments; call that one where the same body is sized again and again, as in a
  drag. `calcLabelTextRegion` and `calcLabelBoxSize` (`@jiscribe/canvas-sdk`) read
  through it, so they measure as rarely as before.
- **A shape with its text on the whole height and no stored height is drawn
  only as tall as its text (`@jiscribe/doc`).** With
  `textVerticalBasis: "frame"` (Text box: Full height) and no `height` (Fit
  Height to Text), the derived height made room for the type's own decoration
  on both sides of the centred text, which left wide blank bands above and
  below it. It is now the text plus its padding, what a plain box derives, and
  the same whatever `verticalAlign` is. In existing documents such shapes are
  drawn shorter: 200px wide with three 16px lines, a `browserWindow` goes from
  250px to 100px and a `db` from 193px to 100px, and so do the types whose
  region is centred, a `diamond` from 200px to 100px. A single line
  aligned to the middle still clears the decoration; one aligned to the top or
  bottom, or taller text, runs over it, and in a long text the
  first and last lines can leave the outline of a `diamond`, `cloud` or
  `shield`. `diagnose` reports both as before. A row of mixed types read as
  one line of text wants a stated height. A `shield` on this basis, which had
  no derivable height, now gets one.
- **A shield lays its text out lower and narrower
  (`@jiscribe/plugin-general-shapes`).** The text region ran from 7% to 45% of
  the height at 86% of the width, which left the box's centre outside it; it
  now runs from 7% to 70% at 76% of the width, clear of the tip. A line placed
  on the whole height (`textVerticalBasis: "frame"`) of a shield with a stated
  height therefore lands inside the region, where `diagnose` warned about it
  at every height. In existing documents a shield's text sits lower, and one with no
  stored height is drawn shorter (200px wide with one 14px line: 122px before,
  74px now). A narrow shield wraps sooner, so a low one with a stated height
  may now report its text as overflowing.
- **Breaking: connection anchors stand off a shape's border, not its edge.**
  The dots around a selected shape were placed a fixed distance on screen from
  its edge, so a thick border, or an ordinary one zoomed far in, ran under
  them. The distance is now measured from the border's outer side on every
  side of every shape: `ConnectionAnchorSpec.offset` and the theme's
  `handleDimensions.connectionAnchorOffset` keep their values, and a dot moves
  out by half the border's width. A type that added the border to its own
  `offset` leaves it out. An ER entity's grips and a table's stand off the
  border the same way, and so does the menu below a selected shape, which
  would otherwise cover the dot under it. At the pointed corners of a shape
  such as a diamond the border reaches further than half its width, so a thick
  one still comes closer to the dots there.
- **Breaking: the selection outline keeps its width on screen, and
  `SELECTION_OUTLINE_WIDTH` is in screen px.** The outline around a selected
  object, and around a part picked inside one, was stroked in world units and
  grew with the zoom; it is now 1.5 px on screen at any zoom, what it was at
  100%. The constant (`@jiscribe/canvas`, `@jiscribe/canvas-sdk`) keeps its
  value, so a control stroked with it to match the outline divides it by its
  `zoom` prop. A table's grips keep their border in world units, as the grips
  themselves are.
- **Batch text and vertex edits look their objects up once (`@jiscribe/doc`).**
  `setTexts`, `setInlineTextStyles` and `setPointsMany` walked the tree from the
  top for every entry; they now find every entry's object in one walk, as the
  other batch ops do. Retexting all 5,000 shapes of a document in one call
  takes about 4 ms instead of 520. What the ops write, and the errors they
  give, are unchanged.
- **Routing connectors around shapes is faster (`@jiscribe/layout`).** The
  search worked out a state's estimate of the cost left again each time it
  queued the state at a lower cost; it now works it out once per search. A
  hundred connectors among a hundred shapes route in roughly 15 to 20% less
  time. The routes are unchanged.
- **Routing a connector as it is drawn is faster (`@jiscribe/canvas`).** An
  orthogonal connector without vertices is routed again in every frame that
  moves one of its ends, by comparing about a dozen candidate lines. Two of them
  repeated others, and every candidate was costed in full, even one that already
  crossed the shapes more often than the best so far; neither happens any more.
  A hundred connectors on a dragged shape route in roughly 30 to 40% less time.
  The routes are unchanged.
- **Ordering a few shapes by depth no longer costs an entry for every root of
  the document (`@jiscribe/canvas`).** A hit test over two overlapping shapes,
  run on every pointer event while a connector end is dragged, indexed all the
  roots to compare those two; with far fewer shapes than roots it now indexes
  only the roots they sit under. Among 5,000 roots, ordering two shapes takes
  about 0.05 ms instead of 0.45 at worst, and next to nothing when both are
  near the back. Ordering most of the document costs what it did.
- **Dragging a connector end or a marquee is faster on a large document
  (`@jiscribe/canvas`).** Every pointer event of either drag looked at the box
  of every object by walking a record of them; the drag now also holds the
  boxes as an array, listed once as it starts, and walks that. Among 5,000
  shapes, finding the one under a connector end takes about 0.02 ms an event
  instead of 0.6, and collecting what a marquee encloses about 0.01 ms instead
  of 1.2; listing the boxes adds about 0.6 ms to the start of every drag. What
  is found, and its order, are unchanged. The snapshot in
  `CanvasDrag.startSnapshot` gains a required `bboxEntries`, which only code
  building a snapshot itself has to set.
- **Panning, zooming, dragging and nudging are faster on a large document
  (`@jiscribe/canvas`).** Working out which objects are on screen went through
  the whole document on every frame and every edit; it now re-measures only
  what changed and compares the boxes it kept with the view. Among 5,000
  objects, in Chromium, that takes about 0.1 ms a frame instead of 1.1 for a
  pan, 0.2 ms instead of 1.8 for a drag of one shape, and 0.4 ms instead of 1.1
  for a nudge with the arrow keys; a drag of most of the document costs what it
  did. What is drawn is unchanged.
- **Adding to a large selection with a marquee is faster (`@jiscribe/canvas`).**
  Each time what the marquee encloses changed, every enclosed shape was looked
  up in the selection it started from by walking that selection. With 5,000
  shapes selected and 5,000 more enclosed, such an event takes about 4 ms
  instead of 40 to 60; a plain marquee costs what it did.
- **Resizing or rotating a group of nested groups is faster (`@jiscribe/canvas`).**
  Each frame of the drag built the changed objects of every nested group as a
  record of its own and copied it into its parent's, so an object was copied
  once for every group above it. They are now written into one record. For
  2,000 objects nested four deep, gathering them takes about 0.15 ms a frame
  instead of 1.1, the shapes' own transforms aside; a group holding its objects
  directly costs what it did.
- **Dragging a shape with the properties sidebar open is faster
  (`@jiscribe/canvas`).** Every row of the sidebar was drawn again on each
  frame of the drag; the rows that state only style now stay as they are, and
  so do the floating menu's items of that kind while the view zooms or scrolls
  under it. With 200 shapes, in Chromium, the scripts of a drag frame take
  about 3.2 ms instead of 3.6. What is shown is unchanged.
- **The properties sidebar offers the vertical alignment for a table and an ER
  entity**, as their floating menu already did. The sidebar and the menu
  derived from a type's features (`createDefaultPropertyPanel`, and the menu of
  a type declaring none) left it out of every `geometry: "point"` type; they
  now leave it out only where such a type holds a single body, which its box is
  measured from. A plugin type of `geometry: "point"` and `text: "slots"` gains
  the row on both; one that does not want it declares its own `propertyPanel` /
  `menu`.
- **An ER entity's column names and types are centered on their row by
  default** (`verticalAlign: "middle"`, formerly `"top"`), as its keys were. In
  a row whose texts differ in size, a smaller name or type that states no
  `verticalAlign` moves to the row's middle, in saved documents too. One holding
  a line break is cut at the row's top and bottom edges instead of keeping its
  first line, and `jiscribe diagnose` words it so.
- **An ER entity's row and lane grips are thin bars.** The numbered heading
  cells down the left edge and the named ones (Key / Name / Type) across the
  top are replaced by a rounded bar per row and per lane, standing a little
  clear of the entity and painted in the canvas's handle paints: the handle
  fill outlined in the accent, the two swapped while picked. They carry no
  label, and keep their thickness and their distance from the entity on screen
  at any zoom, as the handles do. They are drawn over the selection outline.
  What is pressed is wider than the bar: from the entity's border to past the
  bar, the full length of the row or lane. The connection points on the top
  and left edges move in with them, the grips reaching less far out, and stand
  the same distance out at any zoom.
- **Breaking: `mapTransformDocToState` and `mapTransformStateToDoc`
  (`@jiscribe/canvas`, `@jiscribe/canvas-sdk`) take the type's
  features as a second argument.** They map the fields of each flag its
  `transform` declares and no others, so a type without `turnAndFlip` gets no
  `rotation` / `scaleX` / `scaleY` on its state and writes no `rotation` /
  `flipX` / `flipY` back. Pass the type's own features constant. The doc or
  state argument may be of a type that declares none of the transform fields.
- **`createFrameObject` and `createFrameBehavior` (`@jiscribe/canvas`,
  `@jiscribe/canvas-sdk`) take any frame state.** `createFrameObject`'s state
  was required to carry `rotation` / `scaleX` / `scaleY` and now needs only the
  frame (`cx` / `cy` / `width` / `height`); `createFrameBehavior`'s was
  required to be a `TransformedFrame` and now is an `ObjectState & Frame`. A
  state of a type without `turnAndFlip` is drawn and computed with unturned,
  and written back with its frame alone.
- **Wrapping a long line of text measures it far fewer times
  (`@jiscribe/doc`).** A visual line was measured from its start once for
  every word or CJK character added to it; where it ends is now searched for,
  so a 600-character Japanese paragraph wraps in about a third of the time and
  an English one in about two thirds, in the browser and in the Node tools
  alike. Only a line made up entirely of characters whose width never shrinks
  as the stretch grows (Latin, Greek, Cyrillic, kana, Han, Hangul syllables,
  digits, punctuation and plain symbols) is searched; a line holding anything
  else (emoji, Arabic, combining marks) is wrapped piece by piece as before.
  Where lines break is unchanged, with one caveat in Chrome: `measureText` can
  report a slightly different width for the same string depending on what was
  measured before it, so a break that sits exactly on the edge can move (2 of
  28,152 lines in a sweep over eight fonts).
- **The AI tools refuse a coordinate, size, offset or spacing past
  `GEOMETRY_MAGNITUDE_MAX` in their arguments**: `add_objects`,
  `set_positions`, `resize_objects`, `set_height_mode`, `translate_objects`,
  `distribute_objects`' `spacing`, `layout_objects`' `nodeSpacing` /
  `rankSpacing`, `set_points_many`, and `connect_many` / `update_connectors`'
  points and `labelOffset` (`hit_test`'s point shares the schema). An edit
  whose arguments are inside the bound but whose result is not is refused by
  the write-back instead.
- **The doc op `resizeObject(s)` refuses a shape whose box is too large to be
  finite** (an ellipse whose radius doubles past the largest number), which it
  used to scale by 0 into a shape 0 wide.
- **The AI tool `add_objects` refuses a `width` or `height` below 1**, as
  `resize_objects` already did; it used to take 0 and leave a zero-size shape.
- **A shape that states no `height` and is turned or flipped vertically is
  anchored by its own top edge.** Its stored `x` / `y` now put the middle of
  the side its first line of text is on at `(x + width / 2, y)`, rotation and
  flips applied, so a growing text moves its own bottom edge alone: typing
  into a rect turned 90° no longer widens it on both sides and slides it down,
  and one turned 180° or flipped vertically no longer pushes its first line
  away. A shape that states its height, and one neither turned nor flipped
  vertically, keeps reading `x` / `y` as its box's top-left before the turn, so
  its numbers do not change. The canvas (its mapper and the height derivation)
  and the doc layer (`getObjectBounds`, the frame it is turned in, connector
  paths, and the ops that turn, scale, resize, create or switch the height mode
  of such a shape) follow the same rule. `resizeObject(s)` keeps the top-left
  of the box such a shape, or a group holding one, reports. **An existing
  document holding a turned or vertically flipped shape with no `height` draws
  it somewhere else**: where its stored pair now puts its top edge.
  `@jiscribe/geometry` exports `calcFrameCenterFromTopCenter`, the inverse of
  the `topCenter` key point.
- **Canvas: a right click on the background drops the selection, and the
  context menu follows what is selected.** A right click (or a touch long
  press) on empty canvas now clears the selection as a left click there does,
  except while a drawing tool is armed. The menu then lists the canvas's own
  commands (Undo, Redo, Paste, Select All, Export); over a selection it lists
  the selection's commands as before, the ones that cannot run drawn disabled.
  A press on the menu between its items, or on a disabled item, stays with the
  menu: it no longer closes it or reaches the canvas underneath.
- **The doc ops `alignObjects` / `distributeObjects` and the AI tools
  `align_objects` / `distribute_objects` measure each object by the box it
  occupies as drawn**, rotation and flips applied, a group by the union of what
  its shapes occupy, as the canvas measures them. A rotated shape used to be
  aligned by its untransformed box. Both ops also refuse an id given more than
  once.
- **The doc ops `getObjectBounds` / `getCombinedBounds` / `listObjects` /
  `findObjects` / `setPosition(s)` and the AI tools `get_object_bounds`,
  `get_combined_bounds`, `list_objects`, `find_objects` and `set_positions` work
  on the box an object occupies as drawn**, as align and distribute do: the
  axis-aligned box around its frame turned by its own rotation. A 160x60 rect
  turned 90° now reports 60 x 160 where it is drawn, `find_objects` `within`
  tests that box, and `set_positions` puts that box's top-left where it is told,
  so a box read back from `get_object_bounds` and handed to it leaves the shape
  where it is. An unrotated object (a flipped one or one turned 180° included)
  is measured as before, the reported box now rounded to 4 decimals;
  `layout_objects` and `add_objects` still take the box before the rotation, and
  `resize_objects` a shape's size before it (see below).
- **The doc ops `resizeObject(s)` and the AI tool `resize_objects` keep the
  top-left of the box `getObjectBounds` / `get_object_bounds` reports.** A
  rotated shape still takes the size as its own extents before the rotation,
  but used to be scaled about its untransformed corner, moving all four drawn
  corners and its centre; it is now put back so the box it occupies as drawn
  starts where it did. A group takes the size as that of the box it reports and
  is scaled about that box's top-left, which for a group holding a rotated
  shape used to be its untransformed union. A block text in `textLayout:
"block"` that is rotated or flipped keeps that top-left too: its stored corner
  is the one drawn top-left, so a wider wrap used to shift the box it reports.
  An object neither rotated (off a multiple of 180°, or for a block text at all)
  nor holding one is resized exactly as before.
- **Breaking: the connector's geometry is `"route"`.** `GeometryType` gains
  `"route"`, the waypoints a line passes through, and `ConnectorFeatures.geometry`
  is `"route"` where it was `"poly"`; `"poly"` is now the polygon and the
  polyline alone, whose vertices may carry handles. Code that picked out the
  connector by `features.geometry === "poly"` no longer does. A plugin's type
  cannot declare `"poly"` or `"route"`: the mapper and state validator such a
  type is built from are not exported. The `.jis` format is unchanged.
- **Breaking: `@jiscribe/doc`'s `Poly` holds `PolyVertex[]`, and `isPoly`
  refuses a vertex whose handle is not an offset of finite numbers.** The
  plain-point form is `Route` / `isRoute`, new exports beside
  `isPointsGeometry` (whether a geometry holds `points`: `"poly"` or
  `"route"`). `CurvedPoly`, `isCurvedPoly` and `checkCurveFeature` are gone, as
  is `ObjectFeatures.curve`: whether a vertex may carry handles follows from
  `geometry: "poly"`.
- **CLI: `render` embeds the document only in an output named `.jis.png` /
  `.jis.svg`.** It used to embed it in every image it wrote, which nothing
  documented, so a picture handed to someone carried the whole diagram. Any
  other `.png` / `.svg` is now only a picture; rename the output to keep an
  image that reopens as a diagram. When it did, the line `render` prints ends in
  `document embedded`.
- **CLI: the document `render` embeds is the one it read.** The background the
  render paints — `--background`, or white for a document naming none — used to
  be written into the embedded document, so an image reopened with a
  `background` its source never had.

- **Canvas: resize cursors point both ways.** Every resize handle and
  boundary (the transform handles, table and ER boundaries and trailing edges,
  a container's header height) shows one of the four two-way cursors
  (`ew-resize`, `ns-resize`, `nwse-resize`, `nesw-resize`), since each is
  dragged both ways along its axis. `getResizeCursorForRotation` returns these
  four in place of the eight one-way names.
- **Canvas: shapes show the plain arrow.** A shape's body, a plugin shape's
  included, and a connector's label (which showed `move`) no longer show
  `grab`, which now means panning (Space and a left drag). Handles keep their
  own cursors, the rotation knob its `grab`.
- **Canvas: Duplicate and a repeated Paste pan to copies that land off
  screen.** The view moves just far enough to show them with a margin, keeps
  its zoom, and stops at the scroll wall. A repeated Paste no longer jumps its
  copy to the middle of the view when the next step would leave it: the copy
  keeps its spacing from the one before, and the view follows it.
- **A commit converts to a doc only the objects it changed and the groups and
  containers holding them (`@jiscribe/canvas`).** Every commit used to rebuild
  the whole document for `onCommit`; the conversion now reuses the object
  nodes of the conversion before it for everything else. With 5,000 objects, a
  commit that moves one of them converts in about 2 ms instead of 18 ms; a
  commit that changes every object costs what it did. Two contracts are now
  stated where they were assumed: the doc handed to `onCommit` is read-only,
  because its nodes are shared with other docs the canvas builds (copy it
  before editing), and a plugin mapper's `toDoc` depends on its state alone
  and never writes to a node it has returned.
- **A document nested more than 256 levels deep is refused.** Every object and
  array counts, those in `meta` and under unknown keys included, and a group
  takes two levels, so about 120 groups fit inside one another; the document a
  `canvas` holds counts from the file's top. The parser
  answers `structure-error` naming the entry of `root`, or the key of the
  document, that goes too deep. A document of some 1,800 nested groups used to
  fail with an `internal-error` reading "Maximum call stack size exceeded"; one
  between the two limits opened, but could overflow when drawn or saved.

### Removed

- **Breaking: `validateInlineTextStyleFields` (`@jiscribe/doc`) is gone.** Use
  `validateTextRunStyleFields`, which checks a run's marks along with its
  typography.
- **Breaking: `ObjectTransformHandles.rotate` (`@jiscribe/canvas`) is gone.**
  Whether the rotation knob is drawn follows the selection: it is drawn unless
  the selection holds, at any depth, an object of a frame type whose
  `features.transform` gives no `turnAndFlip`.
- **Breaking: `@jiscribe/canvas/unstable`, `@jiscribe/doc/unstable` and every
  deeper `@jiscribe/doc` path are gone.** What they exported is on the package
  roots, but for the `validateInlineTextStyleFields` removed above: import from
  `@jiscribe/canvas` and `@jiscribe/doc` instead. That
  includes `@jiscribe/doc/parse`, `@jiscribe/doc/ops`, `@jiscribe/doc/png-source`,
  `@jiscribe/doc/svg-source` and the module paths the canvas reached into
  (`@jiscribe/doc/rules/…` and the like); only `./testing` stays. A plugin's `src/` and `e2e/` now take the canvas and
  the document layer only through `@jiscribe/canvas-sdk` and
  `@jiscribe/canvas-sdk/doc`, which name the parts they pass on one by one
  instead of re-exporting everything; ESLint rejects `@jiscribe/canvas` and
  `@jiscribe/doc` there.

### Fixed

- **A key named `__proto__` in a file is dropped with a warning, as any key
  the object's type does not hold is (`@jiscribe/doc`).** On an object that
  also carried a value the parser strips, such as an unknown `textAlign`, what
  the key held was read as the object's own fields, without a word.
- **Canvas: selecting or editing a shape that cannot be drawn no longer takes the
  canvas down.** Its selection controls and the place of its text are worked out by
  the same code the drawing threw in, and nothing caught it there. A control that
  throws is now left out, and a text with no place opens no editor, each with a
  console warning.
- **Canvas: Enter presses the focused button of the chrome around a selected
  shape.** With a shape holding text selected, Enter on a button reached by Tab
  opened the shape's text for editing instead of pressing the button. A plain
  Enter is now left to every button that takes its own events
  (`data-gesture="none"`), among them a host's in a toolbar slot, the dropdowns of
  the properties sidebar, the shape library's "Show all" and back buttons with the
  group headers behind them, the "open reference" buttons, and the buttons of the
  export and shortcut dialogs. Enter with a modifier held, and Enter on a button
  the gestures drive, are the canvas's as before.
- **Canvas: a resize no longer leaves a shape 0 wide or 0 tall.** Dragging a
  handle onto the opposite edge stops the shape at 1px, the floor a group
  already had; the size the property panel states is floored at the same
  1px. A type's own larger minimum (a table, an ER entity) still wins, and
  dragging past the opposite edge still flips the shape as before.
- **The doc op `setHeightMode` and the AI tool `set_height_mode` keep a rotated
  shape where it is drawn.** Its height was changed about its untransformed
  corner, so a rect turned 90° and made taller slid sideways; the shape's own
  top edge, turned and flipped with it, now stays where it was, as the canvas's
  Auto Height switch keeps it.
- **A group's rotated shapes are scaled along their own axes when the group is
  resized by `resizeObject(s)` / `resize_objects`.** Every member took the
  world-axis factors on its own width and height and was scaled about its
  stored corner, so a member turned 90° in a group widened grew taller on
  screen and drifted. A member rotated off a multiple of 180° now has its
  centre scaled and its own width and height multiplied by the factors its
  rotation gives them, as the canvas scales one (exact at a quarter turn, the
  canvas's approximation in between), its height written even where it stated
  none. The group's own stored rotation is left out, as the reported box leaves
  it out, so a rotated group's members are scaled along the world axes rather
  than the group's, unlike on the canvas. The box a group ends at can miss the
  size asked for when it holds a member rotated other than by a quarter turn or
  one sized by its content (a text, table or ER entity, whose centre alone
  moves).
- **Canvas: a context menu opened while a drawing tool is armed closes on the
  next press.** A right click mid-path, or before dragging out a shape, used to
  leave the menu open over the canvas while the vertices or the shape went on
  being placed.
- **The doc ops `alignObjects` / `distributeObjects` and the AI tools
  `align_objects` / `distribute_objects` no longer move an object twice when
  its group is listed with it.** An id inside another listed id now moves only
  with that one, as on the canvas; when too few ids are left to move on their
  own, the error names the ones set aside.
- **A shortcut pressed with the button held, before the pointer moves far
  enough to drag, no longer acts on what the press is about to drag.** Delete,
  Ctrl/Cmd+D, an arrow nudge, Enter opening a text edit, undo and the rest
  went through and the press then dragged the state they left. The keyboard
  now refuses the same commands it refuses mid-drag until the button is let
  go; the view commands still run, and in preview Escape no longer leaves it
  while the button is held. A key pressed with the release itself applies.
- **Repeated Duplicate and Paste keep the spacing you set.** After moving a
  copy and duplicating or pasting again, the next copy was spaced by only how
  far the copy had been moved, leaving out the step it had already been placed
  at, so each correction became the next spacing and the copies drifted. The
  next copy is now spaced by the whole gap between the moved copy and the shape
  it was copied from.
- **A drag keeps the cursor it started with.** The cursor followed whatever
  passed under the pointer, so turning the rotation knob, pulling a resize
  handle sideways or re-anchoring a connector end dropped to the arrow or to
  another shape's cursor. The canvas now holds the pressed element's cursor
  until release; the rotation knob and a pan show `grabbing`.
- **CLI: `render` no longer waits forever on a deeply nested document.** About
  60 groups inside one another, or a `meta` some 120 levels deep, was enough;
  such a document is now drawn.
- **Operations on a very large document no longer fail with "Maximum call stack
  size exceeded".** With well over a hundred thousand objects in the document,
  in one group or in one call, operations such as adding objects, dissolving a
  group, Bring to Front and Duplicate threw instead of doing their work, and a
  file holding one shape with that many invalid entries, such as a polyline
  whose vertices each carry an unknown value, failed to open with that error.
- **A connector's arrowheads show the line's cursor.** They showed `grab` though
  the connector as a whole cannot be dragged; they now show `pointer` like the
  line. A polyline's arrowheads show what its line shows.
- **An arrowhead on a curved connector follows the curve into it.** The head
  faced along the tangent at its tip while the line stopped short along the
  curve, so where the curve turned tightly into an end (a vertex near the
  target) the line met the head at its shoulder. The head now faces from the
  point its own length back along the curve to its tip, as a head on a curved
  polyline does.
- **Text a browser keeps joined no longer wraps between characters.** Where a
  line breaks was computed as if private-use characters, scripts such as Lisu
  and Vai, mathematical alphanumerics and emoji like 🔴 💯 🎵 could be parted
  anywhere, where the browser moves a run of them to the next line whole, so the
  line count, the auto height and the exported SVG could differ from the drawing.
  CJK, kana, Hangul syllables and the emoji the browser breaks between wrap as
  before.
- **Letting go of the rotation knob or a resize handle where the drag started
  no longer adds an undo step.** A turn brought back to its starting angle, or
  a resize brought back to its starting frame (at the precision the document
  stores), used to leave a history entry that undid nothing; polygons and
  polylines included. A resize that took a shape's height off its text at the start still records
  one, since that changed the document.
- **A shape sized from its text no longer stalls on a styled paragraph.** Where
  the text region narrows as the box grows (`stadium`, `delay`,
  `multiDocument`, `note`), a text with any run setting its own size, family,
  weight or style was laid out once for every pixel of height tried: a
  900-character paragraph with styled runs took 8 to 18 seconds to derive one
  height, and now takes about 0.1. Plain text in those four types derives two to
  three times faster as well. The heights derived are unchanged.
- **A `delay` sized from its text no longer shoots thousands of pixels tall.**
  Its rounded side takes width as the box grows, and once the side took all of
  it before the text fit, the height was derived from the text set a character
  per line in no width at all: 604px for 26 characters 120px wide, 1,564px for
  71 characters 160px wide, with the text drawn outside the shape. A text with
  any character in it, a space or a newline included, now fits no height that
  leaves it no width, so such a shape has no derived height. The canvas draws it
  as a one-line box, or at the height it was last drawn at; the document ops now
  read it as that same one-line box (`calcOneLineAutoHeight`, exported from
  `@jiscribe/doc`) where they read a height of 0; and `diagnose` reports it as
  an error naming the type, the width and the font size.
- **CLI: a reader that stops early no longer fails the command.** With the output
  piped into `head` and the like, a write after the pipe had closed ended the
  command with an `EPIPE` stack trace and exit code 1, an `op` that had already
  saved its edit included. The command now runs to its end and exits with the
  code it gives any other reader.
- **CLI: `op` names a file it cannot read.** A directory where the file should
  be was answered `failed to read file: EISDIR: illegal operation on a
directory, read`, naming nothing; the path is now in the message whenever
  Node's own message leaves it out.
- **Canvas: text typed in place of a styled stretch is drawn as it is stored.**
  After deleting the whole of a stretch with a size, weight or other style of its
  own and typing there, the new characters took the style of the stretch before
  it but, where that one set the same property, were drawn in the deleted one's
  until the text was committed, and changed then. They are now drawn right from
  the first character.
- **An image whose file is not a picture draws its placeholder, and is
  reported.** An `image` whose `src` named a file that was there but could not
  be decoded (text saved as `.png`, an SVG named `.png`, an empty file) drew
  nothing at all, where a missing file draws the placeholder box. The canvas
  now decodes the bytes `resolveImage` hands it before drawing them, and draws
  the placeholder when they are no image. `diagnose` reports such a file as an
  error, judging it by its first bytes as Chromium does (a raster image draws
  whatever raster extension it carries, an SVG only as `.svg`); `render` and
  `op`, redrawing a `.jis.png` / `.jis.svg`, warn of it by its `src`.

## [0.13.0] - 2026-12-08

### Security

- **DOMPurify is now 3.5.1.** The advisories fixed there
  (GHSA-qm7q-q8h9-jg8q, GHSA-hrxw-jjj6-2g2j) concern `SAFE_FOR_TEMPLATES`,
  which neither `@jiscribe/canvas` nor `@jiscribe/markdown` turns on, so no
  drawing was exposed; the bump keeps the shipped version off the advisory list.

### Added

- **`isEmptyRichText` from `@jiscribe/doc`.** Whether a `RichText` holds no
  character (`""`, `[]`, or runs whose texts are all empty) without building the
  flattened string; a lone `"\n"` is not empty.
- **`routeConnectors`: redraw the connectors without moving a shape.** The
  doc-op (`DocOps.routeConnectors`, the ai-tools `route_connectors`) gives each
  connector between two shapes the sides and the right-angled route that go
  around every other shape, the caption hung below a `"label"` type and a
  container's title band, running flush along none of their edges, paying for
  running within its margin (`EDGE_ROUTE_MARGIN`) of them or of a container's
  frame (the nearer, the dearer) and crossing and running along the other routes
  drawn in the same call as little as it can; the corners are written as `points` and
  `routing` is dropped. It runs once: a shape moved
  afterwards is not followed. Omitted ids redraw every connector; named shapes
  (a group or a container shape standing for its contents) redraw the
  connectors among them. An end on a container shape sits on
  the container's side and leaves outward (the new `RoutableNode.isHollow` of
  `@jiscribe/layout`). Two connectors between facing shapes run straight side
  by side where the gap between the shapes is clear. A self loop, an end that
  is free or on a rotated or flipped shape, a connector between a container
  shape and a shape standing in it, an end on a declared connect point, ends
  whose boxes overlap and a connector no
  way is found for are left as they are and reported by reason
  (`ConnectorRouteKeptReasons`). A connector leaving
  through its own end's caption is moved to just beneath that shape, as
  `layoutObjects` does. The routing itself is `routeEdgesAroundNodes`
  (`@jiscribe/layout`): edge by edge in the order given, an A* search over an
  orthogonal visibility graph run from the obstacles' corners, their margins and
  the ends' stubs, first close around the two ends and further out only when
  no route is found there; once every edge has a route, each one that a later
  route runs along or crosses is taken back and found again against all the
  others, up to twice, so an early edge gives way where a later one needed the
  room. An end's stub runs to the middle of a channel between its side and
  what faces it (up to four margins wide), so the lines between two columns of
  boxes bend down the middle. A route between two boxes inside one border stays
  inside the innermost such border where it finds a way there, and a run within
  a third of the margin of a box costs much more (`ROUTE_COSTS.hugWeight`). Then
  the routes running together are spread `GAP_LANE_SPACING` apart (less in a
  tight channel, and a pair that has no room to part at all is left as it
  stands) in an order that keeps them from crossing
  where they need not, which can bring a run within half that of a shape,
  caption or frame, but never nearer than it already was. A route's first and
  last segments are spread too, each end sliding along its side within the
  stretch a layered layout fans a side's ends over (`EDGE_ANCHOR_FAN_RANGE`), so
  the ends sharing a side stand up to `EDGE_END_SPACING` apart (closer on a side
  too short for that, before any run is drawn closer); an end that slides gets
  its `t` rewritten. A jog, however long, is then straightened out where one of
  the segments either side of it can move onto the other's line without coming
  within `GAP_LANE_SPACING` of a shape, frame or other run, unless already
  nearer, or crossing more lines. Last, a connector's label is moved
  (`position` and `offset`) to where it covers as little of any shape, and as few
  of the other labels and of the lines redrawn in the same call, as it can: an
  edge given a `label` box (`RoutableEdge.label`) comes back with `labelPosition`
  and `labelOffset` (`RoutedEdge`).
  `doRectsOverlap` (`@jiscribe/geometry`) tells whether two rects share area.

- **`features.text: "label"`: a body drawn as a caption sized from its own
  text.** A type whose drawing fills its box, or that places its label off the
  box itself, declares it. By default the caption is centred under the box, 4px
  below it, by `calcLabelTextRegion` / `calcLabelTextVisualBounds` /
  `calcLabelTextBoxSize` (`@jiscribe/doc`, with `LABEL_TEXT_GAP`), measured with
  the type's own text defaults, so a headless reader and the canvas place it
  alike. A type placing it elsewhere declares a `"textSlot"` part kind and
  `visualBounds` together on its UI definition (`createFrameObjectDefinition`'s
  `textRegion` and `visualBounds`), and the core registers them in place of its
  own. The doc declares no `textRegion`: `resolveDocDefinitions` and
  `applyObjectDefinition` refuse one on a `"label"` type, along with
  `textVerticalBasis` and a geometry other than `"rect"`, and
  `applyObjectDefinition` refuses a `"textSlot"` kind or `visualBounds` declared
  without the other, or a kind with no `region` / `regions`;
  `createFrameObjectDefinition` refuses a `textRegion` or `visualBounds` passed
  alone. Its doc takes the `"body"` typography less `verticalAlign`
  (`LabelTextStyleDoc`, `textStyleKeysOf("label")`); `LABEL_TEXT_STYLE_DEFAULTS`
  is the creation typography to spread into its defaults. The fifteen shapes
  whose label is sized from its own text and stands off their drawing are
  `"label"` types now: actor, server, package, envelope, queue, gear and lock
  (general), extract and cross (flowchart), brace, bracket and bracketWithStem
  (annotation), and awsIcon, azureIcon and gcpIcon.
- **`features.text: "innerLabel"`: a caption sized from its own text that the
  shape places on itself.** It is a `"label"` caption in every rule above —
  one body, no `verticalAlign` or `textVerticalBasis`, geometry `"rect"`, no
  doc `textRegion` — but has no default place and no `labelFill`: its UI
  definition always declares a `"textSlot"` part kind and `visualBounds`
  (`createFrameObjectDefinition`'s `textRegion` and `visualBounds`), and
  `applyObjectDefinition` and `createFrameObjectDefinition` refuse it with
  either missing. Its doc is `InnerLabelTextStyleDoc` (`@jiscribe/doc`), the
  form `LabelTextStyleDoc` now extends with `labelFill`. awsGroup, whose title
  sits inside the frame on its own fill, is the one shipped `"innerLabel"`
  type. `isCaptionText` (true for both) and `hasLabelFill` (`"label"` alone),
  from `@jiscribe/doc`, are the two questions the core asks of a text type.
- **`labelFill`: the background of a `"label"` caption.** The caption is drawn
  over a box painted in `labelFill`, which `set_style` / `add_objects`, the
  ObjectMenu and the properties sidebar (a `label-style` section, built-in item
  `labelBackgroundColor`) set; omitted or `"auto"` knocks out what lies behind
  in the page's color, with the fill of any frame it lies on painted over it
  (`labelBackdrop`, below), the way a connector's label does. The field is
  `LABEL_TEXT_KEYS` (`@jiscribe/doc`), held by a `"label"` type alone; on any
  other type, a connector included, `setStyle` reports it as not taken. A
  component written without `createFrameObject` draws the box itself with
  `LabelTextFill` (`@jiscribe/canvas/unstable`, and so `@jiscribe/canvas-sdk`),
  passing the shape's id as its required `ownerId`, under which an `"auto"`
  caption finds the frames it lies on.
- **`labelBackdrop`: a frame's fill under the `"auto"` labels lying on it.**
  `ObjectTypeDefinition` takes `labelBackdrop`, returning the regions a frame
  paints, bottom first (`ObjectLabelBackdropRegion`, from `@jiscribe/canvas`: a
  rect in the shape's local coordinates, a resolved color and an opacity); it is
  handed the body fill the core resolved (`fillColor` / `fillAlpha`, as
  `createFrameObject` draws it), and `createFrameObjectDefinition` passes it
  through. An `"auto"` caption background or connector label `fill` lying on such
  a frame is painted in the page's color and then, over the whole box, in each
  region the center of the label's box lies in (its edge included), so the label
  blends into a filled container or awsGroup instead of standing out as a
  page-colored box. A label straddling a frame's edge takes the frame's fill
  when its center is inside, and the page's color alone when it is outside.
  Only the frames drawn before the label count, rotated or flipped ones by the
  same rule. It is worked out again whenever the drawing changes, each frame of
  a drag included, so a label follows a frame or a shape as it is dragged; an
  export of a subset counts only the frames in it. container and awsGroup
  declare one; a filled rectangle is no backdrop. A connector label being
  edited is painted the same way, judged at the anchor the editor sits on, an
  empty one being created included; the box follows the text as typed.
- **`@jiscribe/geometry` exports `isPointInBoundingBox`**, whether a point lies
  inside a box or on its edge, `false` for an inverted box or a `NaN`
  coordinate.
- **A type can measure the text body it draws itself.** `ObjectTypeDefinition`
  takes `textMeasurer` (`ObjectTextMeasurer`, returning an
  `ObjectTextMeasurement`), which `CanvasHandle.measure.textSlot` calls in place
  of the plain-text layout; core still adds the region and the overflow verdict.
  `measureTextOverlayContent` (`@jiscribe/canvas/unstable`, and so
  `@jiscribe/canvas-sdk`) lays content out in a `TextOverlayFrame` off screen and
  returns its size, the building block for one. The markdown card declares one,
  so `measure.textSlot` on it now measures the body as it is drawn — headings at
  their larger size, block margins, tables — and reports a card the rendering
  overflows as `isOverflowing: true` where the plain-text layout said it fit.
  The ai-tools `measure_text` result says so too ("laid out as HTML blocks (no
  line count)") and carries the numbers as `AiCanvasOpOutcome.textMeasurement`,
  for a host to judge; while the page's fonts are still loading it measures
  once more after `document.fonts.ready`, so a heading is not measured in its
  fallback face.
- **A type can settle values it derives from other objects.**
  `ObjectTypeDefinition` takes `settleSteps`: steps the reducer runs after every
  transition that edits, drag frames included, kind by kind in the order
  `SETTLE_KINDS` holds (`structure`, `content`, `frame`, `dependents`, `view`).
  The step's types — `SettleStep`, `SettleKind`, `SettleContext` — and
  `SETTLE_KINDS` are on `@jiscribe/canvas/unstable` (and so
  `@jiscribe/canvas-sdk`). A step naming another kind throws when the canvas is
  built. Core's own settling now runs on the same steps: the content-sized
  boxes and the selection are core's, the connector's vertices are the
  built-in connector's step, and the frames of groups are the built-in group's. `CanvasRegistries` gains `settleStep`, the
  registry the steps are kept in. Loading a document and an external sync are
  not settled, as before.
- **`diagnoseDoc` takes measurements of the bodies it cannot measure itself.**
  `diagnoseDoc(doc, { measuredSourceText })` (`@jiscribe/doc-tools`) judges a
  `"source"` body (the markdown card) from a `MeasuredSourceText` a browser
  took, reporting an overflow as an error on the object and leaving a measured
  body out of the "not checked" warning; `listSourceTextObjects(doc)` lists the
  objects such a caller has to measure, and `resolveContentBox` reports
  `isSourceText` on a `region`, so a tool can tell a plain-text lower bound
  from a verdict (`formatSourceTextMeasureNote` is the sentence that says so,
  shared by `jiscribe measure` and the MCP server). The MCP server's
  `diagnose_canvas` is the first caller (see its changelog).
- **`diagnoseDoc` reports three more things a reader cannot see as written**,
  and `jiscribe diagnose` with it. An `svg` that references an internal id an
  earlier `svg` also defines is a warning, all markup sharing one page. A Japanese line-start prohibition is
  now looked for in text nothing wraps too — a `text` in its label layout and a
  label drawn outside its shape — at the breaks the author typed. And a font
  stack naming no family the canvas ships (or none installed) is one
  document-wide warning, since text in it is measured by estimate.
- **`@jiscribe/doc-tools/file` exports `diagnoseImageSources`**, which checks
  the file each `image` `src` names against the `.jis` file's directory: a
  missing file, a `src` no host accepts or an extension no host serves is an
  error (the canvas draws a placeholder), and a link leading out of the
  directory is a warning (the MCP viewer refuses it, other hosts follow it).
  `jiscribe diagnose` runs it; `validate` does not. `isInsideRoot`, the
  containment test the MCP host already used, moves here with it.
- **Automatic layout for graphs.** `docOps.layoutObjects` (and the `layout_objects`
  AI tool over it) arranges objects as a layered graph the way a flowchart renderer
  does: the connectors between them decide the layers, each layer is ordered to
  reduce crossings, and every connector between two placed objects is re-anchored
  onto the facing sides (straight on the column it travels in where that crosses
  the side, at the midpoint when it is the side's only connector, fanned out
  along a side several of them share; one between neighbouring ranks whose sides
  are both shared runs on a single straight column where both sides have room for
  it) and given
  a right-angled route around the objects between them, on a lane of its own where
  it overlaps another route crossing the same gap sideways; two connectors joining
  the same pair run side by side, and the ends sharing a side sit in the order their
  lines are headed, opened to arrowhead width where they would touch; a labelled connector gets room for its label, which
  moves onto a stretch of the line that holds it clear of every corner and of the
  boxes it joins (beside the line when none does). A route leaves a box straight
  for at least a stub's length before it first bends, and a gap too narrow for the
  routes crossing it is widened. A group, and a shape whose type declares the new
  `ObjectDocDefinition.layoutContainer` hook (`container`, `awsGroup`), is a container:
  what lies inside it is laid out inside it, the container is resized around them,
  and the title band the hook answers for it (the container's own `headerHeight`)
  is kept clear below its top edge; a connector
  with an end on a container shape is redrawn between the facing sides afterwards;
  one holding nothing is placed as a box of its own. An end on a connect point the
  owner's type declares (an ER entity's column) stays where it is, with that
  connector's route left to the engine, as is a self loop's. A `"label"` shape's
  caption is laid out as part of it (`LayoutGraphNode.visualMargin`, which
  `calcLabelTextLayoutMargin` measures): its neighbours, the border of the
  container around it and the other routes keep clear of it, the boxes of a rank
  stay lined up on their centres, and a connector leaving or entering through it
  runs straight through it before it first bends, with no label put there. Such a
  connector is moved to just beneath the shape in the stacking order (within its
  own parent, beneath the group holding the shape), so the caption reads over it;
  `LayoutObjectsResult.restackedConnectorIds` lists them. The layout reads the
  connectors in the stacking order of the shapes they join (source, then target,
  then the connector itself; `sortEdgesByEndOrder`), so restacking leaves a second
  run nothing to change. A spacing below 0 or a
  direction outside `LayoutDirections` is refused before anything moves. Direction (`TB` /
  `LR` / `BT` / `RL`) and the two gaps are parameters; omitting ids lays out the
  whole canvas, and the top-left corner of the objects' boxes stays where it was (a
  caption may reach past it). The algorithm is dagre's,
  wrapped in the new headless `@jiscribe/layout` package.
- **Automatic layout from the canvas.** Two new commands, `layoutTopToBottom` and
  `layoutLeftToRight`, run the same layout from a new
  Tidy up section of the properties sidebar, which follows the Canvas section with
  nothing selected and the Arrange section for a selection; its heading is the new
  message `propertyPanelSectionTidyUp`, and a host whose `commands` leave out both
  directions and `routeConnectors` gets no such section. With a selection, the
  selected objects are arranged as one graph, and a selected container shape
  brings what lies inside it along; with nothing selected, each part of the
  drawing joined by lines is arranged in place and a part with no line is left
  alone. One run is one undo step, the restacking
  of the connectors under a caption included, and a second run that changes
  nothing records nothing. `@jiscribe/layout` now also exports the
  pure steps the doc op and the canvas share: `resolvePlacements` (which objects
  are nodes and which are containers), `splitLayoutGraph` (connected parts),
  `isRectInside`, `calcFacingSides` and `createTakenEnds`.
- **Redraw the lines only, from the canvas.** A new command, `routeConnectors`,
  runs the doc-op `routeConnectors` from the properties sidebar (a row of its own
  after auto layout, in the Tidy up section). What it
  redraws is what the op's `ids` means: every connector with nothing selected; a
  selected connector, or the connectors joining the shapes the selection stands
  for. Shapes do not
  move, hand-shaped routes and moved labels in scope are redrawn, one run is one
  undo step, and a run that changes nothing records nothing. A command, a
  plugin's included, may now declare `busyLabel`: a press from any entry paints
  a small indicator with that text at the top centre of the canvas before the
  run blocks the main thread, fading in after 300 ms so a quick run shows
  nothing, its ring turning through the block. The redraw declares one,
  "Redrawing lines…". The Japanese label of the Arrange section is
  「重なりとグループ」 instead of 「重ね順」.
- **A stencil bar floats over the canvas.** `<Canvas stencilBar>` draws a
  column of buttons over the viewport's left edge, centred top to bottom below
  the top-left pill and scrolling when the room there is shorter, over the
  canvas rather than shrinking it. It shows while the chrome is collapsed and
  hides while it is expanded, the shape library then holding the shapes. It pins
  presets (`presetIds`, default `DEFAULT_STENCIL_BAR_PRESET_IDS`, core's
  basic primitives) that click to draw and drag to place as the top bar's do,
  then an "Other shapes" button that opens a popover to the right of the bar,
  as tall as the room below the pill, listing every shape in the shape library,
  with the sidebar's search and sections.
  Choosing a shape, Escape, a press outside it and expanding the chrome close
  it. Its sections fold together with the sidebar's, so a fold there reaches
  `onSidebarsChange` too. `show: false` removes it. `@jiscribe/standard-shapes` exports
  `standardStencilBarPresetIds` for it.
- **The canvas chrome has two forms, collapsed and expanded.** Collapsed, the
  full-width top bar gives its row back to the canvas and splits into two pills
  floating over the canvas's top corners along the same sides, in the stencil
  bar's look; shortcut help is hidden (`?` still opens it); the stencil
  bar and the floating ObjectMenu show, and no sidebar does. Expanded, the
  full-width bar is back with whichever sidebars are open, and neither the
  stencil bar nor the ObjectMenu shows — with both sidebars closed too. The form
  is state of its own, not read off the sidebars, so closing both sidebars
  does not collapse it. The drawing stays put on screen as the canvas area's
  top edge moves. The new `ToolbarSection.collapsedAlign` (`"start"` / `"end"` /
  `"hidden"`, omitted = the section's `align`) overrides a section's pill;
  within a pill sections keep their array order, exactly one divider separates
  neighbours, and an empty pill is not drawn. A host listing its own sections
  sets `collapsedAlign: "hidden"` on those that only matter while editing (a
  settings menu, say).
- **One switch collapses and expands the chrome.** The `sidebarsToggle`
  toolbar item runs the new `toggleSidebars` command, the only way to
  collapse, and shows pressed while expanded. Expanding brings back the
  sidebars the user left open, or opens both when that was neither.
  `DEFAULT_TOOLBAR_SIDEBARS_SECTION` places it at the far right.
  `toggleStencilLibrary` / `togglePropertyPanel` and a sidebar's own close
  button move that sidebar alone within the expanded form; pressed while
  collapsed (a host keeping one in the pills), a sidebar toggle expands with
  its own sidebar alone open.
- **Each sidebar has its own toggle beside the switch.** The new
  `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION` holds the shape library and
  properties toggles (each pressed while its own panel is shown), and
  `DEFAULT_TOOLBAR_SECTIONS` and `standardToolbarSections` place it just before
  the switch. It is hidden while the chrome is collapsed, where the switch
  alone expands it. A host
  composing the default sections itself adds it before
  `DEFAULT_TOOLBAR_SIDEBARS_SECTION` to match.

- **The chrome's form is saved and restored with the sidebars.**
  `CanvasSidebarsState` (the `onSidebarsChange` payload) carries `isExpanded`,
  and `CanvasInitialSidebars` (`initialConfig.sidebars`) takes it; omitted, the
  canvas mounts collapsed. A sidebar's `left` / `right` `isOpen` now means open
  within the expanded form, and is kept while collapsed. Restoring the
  expanded form does not move the camera.
- **A canvas declaring no shape library gets a default one.** With
  `stencilLibrary` omitted, the library sidebar shows one section, headed by
  the new `messages.stencilLibraryAllShapes` ("All shapes" / "すべての図形"),
  listing the first few dozen registered presets in registration order; the
  section's search reaches every registered preset, icon sets included. A host
  applying an icon set still declares its own sections to get them grouped. The library toggle and
  the switch work the same with or without a declared library.
- **A connector's label is placed as it is drawn.** `ConnectParams` (`connect` /
  `connectMany` in `@jiscribe/doc`) takes `labelPosition` and `labelOffset`,
  and so does a `jiscribe op <file> connect_many` entry, so placing the label
  no longer takes a second `update_connectors`. Either one without non-empty
  `label` text is refused.
- For plugin authors: `ObjectDocDefinition.autoHeightPaddingEm` (also taken by
  `createFrameObjectDoc`) sets the room a type's derived height leaves above
  and below its text, in multiples of the body's font size, where it was
  0.75em for every type. Omitted, it stays 0.75em.
  The canvas, the doc ops and `diagnoseDoc` all derive with it; documents do
  not carry it.
- **A shape library section can open its whole category.** The new
  `StencilCategory.browseGroups` (`StencilCategoryBrowseGroup[]`: `id`, `label`,
  `presetIds`) lists everything a category holds, in sections. A section
  declaring it shows **Show all ›** under its grid, in place of **Find more
  shapes**, in the sidebar and the Other shapes popover alike. It opens a view of
  that category alone: a back button, the search box, now matching that category
  only, and the groups as collapsible sections, the first one open. The groups
  are drawn a batch at a time as the list scrolls. Using a shape there
  works as anywhere in the library. The toolbar flyout ignores the field. Two
  groups sharing an `id`, or one group naming a preset twice, throw on
  resolution; unregistered ids are dropped, and a group left empty is not
  shown. `CanvasMessages` gains `stencilLibraryShowAll` and
  `stencilLibraryBack`. `awsStencilCategory` declares 25 groups, one per AWS
  category ordered for architecture diagrams, holding all 781 icons;
  `lucideIconStencilCategory` declares 42 groups, one per Lucide category
  ordered for diagrams, holding all 1767 icons; an icon in several categories
  is listed in each.
- **`TextOverlayFrame` takes `exportAs`.** `"html"` keeps the box's rendered
  HTML in the PNG export instead of converting it to `<text>`; the SVG export
  still writes plain `<text>`, since a viewer such as GitHub strips
  foreignObject. The default `"text"` is what every box did before. The
  markdown card passes `"html"`.
- **canvas-sdk carries a kit for icon sets shipped as generated data.**
  `createIconSetCatalog` (`@jiscribe/canvas-sdk/doc`) closes one set's name
  tables into its lookup: resolution through aliases, mechanical shorthands and
  spelling variants, suggestions, the library search, the "show all" sections
  and the `icon` validator. On the drawing side, `createIconSetObject`,
  `createIconSetStencils` and `createIconSetStencilCategory` build the shape's
  component, its presets and its stencil category from that lookup and the
  generated drawings. `IconSetArt` suffixes the ids a drawing defines per
  instance, so the same icon drawn twice never puts one id in the document
  twice. `@jiscribe/canvas-sdk/icon-set-generator` is the set-independent half
  of a generator: it converts an SVG on allow-lists and fails on anything not
  on them, and writes the catalog and the drawings as two modules.
- **Azure architecture diagrams: `@jiscribe/plugin-azure-shapes`.** The new
  `azureIcon` draws any of the 636 Microsoft Azure Architecture Icons (V24),
  and Microsoft Entra ID (`entra-id`, also `entra` / `aad`) from the Microsoft
  Entra architecture icons (Oct 2023), which the Azure package does not carry,
  all redistributed unmodified under Microsoft's icon terms (the plugin's
  `LICENSE-ICONS.md`). It is built the way `awsIcon` is — a labelled,
  connectable node whose label hangs under the box, with no stroke or fill — and
  `icon` takes a flat kebab-case name (`virtual-machine`, `azure-cosmos-db`), the
  short names diagrams use (`vm`, `aks`, `vnet`, `kv`) and the name with
  `azure-` / `microsoft-` dropped (`cosmos-db`). `azureStencilCategory` lays out
  a palette of 54 icons labelled with the products' official names, searches the
  whole set and browses it in 25 sections. `@jiscribe/standard-shapes` now
  carries twelve plugins: `standardPlugins`, `standardDocPlugins` and
  `standardStencilLibrarySections` include it, so every host — the editors, the
  VSCode extension, the MCP viewer, the CLI — draws Azure icons. There is no
  Azure frame shape; the container plugin's frames serve.
- **An arrowhead's size can be set apart from the line width.** Polyline and
  connector take `arrowScale` (0.2 to 4, omitted = 1, both ends alike), and each
  head is drawn `9 × strokeWidth × arrowScale` px with its outline kept at the
  stroke width down to 0.5 and thinning with the head below it; the line still
  stops at the scaled head's base. The property panel's Arrows section gains a
  size row in percent (20–400%), `set_style`, `connect_many` and
  `update_connectors` take it, and `docOps.connect` / `updateConnector` refuse a value outside the range
  before writing. `@jiscribe/doc` exports `ARROW_SCALE_MIN`, `ARROW_SCALE_MAX`,
  `DEFAULT_ARROW_SCALE` and `ARROW_OUTLINE_THINNING_SCALE`; `CanvasMessages` gains `propertyPanelRowArrowScale`
  and `menuArrowScale`.
- **Google Cloud architecture diagrams: `@jiscribe/plugin-gcp-shapes`.** The
  new `gcpIcon` draws the 45 Google Cloud product icons (May 2026): the 19 core
  products' own icons and the 26 category icons Google draws every other
  product with, redistributed unmodified with attribution (Google publishes
  them for diagrams and documentation with no license attached; the plugin's
  `LICENSE-ICONS.md`). It is built the way `awsIcon` is — a labelled,
  connectable node whose label hangs under the box, with no stroke or fill —
  and `icon` takes a flat kebab-case name (`compute-engine`, `cloud-run`,
  `networking`), the short names diagrams use (`gce`, `gcs`, `spanner`) and the
  name of any product on Google's icon overview, which resolves to its
  category's icon (`pubsub` → `data-analytics`, `vpc` → `networking`).
  `gcpStencilCategory` lays out a palette of 42 icons labelled with Google's
  official names, searches the whole set and browses it in 10 sections.
  `@jiscribe/standard-shapes` now carries thirteen plugins, so every host
  draws Google Cloud icons. There is no Google Cloud frame shape; the
  container plugin's frames serve.
- **general-shapes: `clock`, `lightning` and `bot`.** Three more pictograms
  whose drawing fills the box and whose label hangs below it
  (`features.text: "label"`): `clock` (a face with hour and minute hands) for
  schedulers, cron jobs, timers and timeouts, `lightning` (a bolt) for events,
  triggers and webhooks, and `bot` (a robot head with an antenna) for AI
  agents, LLMs and automation bots. Each declares an outline that follows its
  drawing, so a connector aimed at the center stops on the face, the bolt or
  the head and antenna; `bot` also hit-tests the area its antenna stands in.
  They sit in `generalStencilCategory` after `actor` (`bot`), `gear` (`clock`)
  and `queue` (`lightning`).
- **canvas: a connector's label can be picked, and its drag snaps.** A click on
  the label box (or the drag that moves it, or a right click) selects the
  connector with its label picked one level below it, as the connector's one
  text slot (`textSlot:label`, below): the label is tinted inside and outlined
  along the inside of its border, the ObjectMenu and
  the properties sidebar narrow to the label's own controls, Delete takes the
  label away alone (as emptying it in the editor does, styles kept) and Escape
  steps back to the connector. Editing the label picks it too, the outline
  following the editor's box as it grows, and the pick stays once text is
  committed; a label committed empty, or one being created and cancelled,
  leaves the connector selected. A click or right click on the line, or a
  segment grabbed, leaves nothing picked, so the context menu's Delete removes
  the connector rather than its label. While dragged, the label snaps onto the middle of the
  route or of one of its segments as well as onto the line, and lines its box up
  with other objects the way a moved shape does, guides included, on whichever
  axes keep it on those snaps; Ctrl stands every snap down.
- **`ObjectPartKindDefinition.place`**: where a part sits on the canvas, for a
  kind whose parts are not laid out inside a box of the owner's own (a
  connector's label, placed along its routed path). It is handed
  `context: ObjectPartPlacementContext` (`{ objects }`), what a part placed
  against other objects is worked out from, and answers an
  `ObjectPartPlacement` — `{ region, transform }`, the box and the
  `ObjectPartPlacementTransform` that carries it to world coordinates — or null
  for a part with no place right now. All three types are exported from
  `@jiscribe/canvas`. A kind declaring no `place` is placed by its `region`,
  carried by the owner's transform, so `region` / `regions` keep answering the
  box inside the owner's own, from the owner alone. The part outline, the text
  editor, the ObjectMenu's position and the reveal of a picked part all read a
  part's place this one way, through
  `ICanvasRegistries["objectPartKind"].resolvePlacement(owner, kind, partId, objects)`
  (`@jiscribe/canvas/unstable`, and so `@jiscribe/canvas-sdk`), which answers
  null for a type or a kind nobody registered. A kind declaring `region` alone on a type with no
  transformed box now throws when one of its parts is placed, naming the kind
  and the type, rather than leaving the part unplaced.
- **A `"textSlot"` kind's `delete` is also asked when a text edit's commit
  takes a slot away**: where the kind's `has` holds the slot before the commit
  and not after it (a connector's label emptied), `delete` is handed the object
  as it stood before the commit, and its answer lands as a Delete of the slot
  would — `connectPointRemap` applied, the part pick and `lastDuplicate`
  cleared, the bounds of the groups above the object updated, in the commit's
  one undo step. A kind refusing (`null`) or declaring no `delete` has the
  written text kept.
- **`features.text: "pathLabel"`: a caption placed along a path, the
  connector's text type.** `TextType` takes a sixth value, which
  `ConnectorFeatures` declares: one body held in the doc's nested `label`,
  beside its place on the path and the style of its box, styled in runs as a
  shape's body is and taking a caption's style fields, every slot field but
  `verticalAlign` (`textStyleKeysOf("pathLabel")`). `isCaptionText`,
  `hasLabelFill` and `isSingleBodyText` answer false for it,
  `acceptsTextEmphasisStyle` true. A new predicate, `isPlainText`
  (`@jiscribe/doc`), answers whether a text type holds a plain string alone and
  never styled runs: `"source"` alone. `resolveDocDefinitions` and `applyObjectDefinition` refuse
  `"pathLabel"` on any type but `"connector"`, and a doc `textRegion` beside
  it; the schema generator refuses to build a `$def` for one. The connector's
  label text-style defaults are declared on its doc definition
  (`textSlotStyleDefaults`), and its label's `"textSlot"` part kind comes with
  the text type rather than being registered by type name. The derived menu
  and sidebar (`createDefaultMenu`, `createDefaultPropertyPanel`) offer an
  alignment item or row only for a text type taking that field, and the
  horizontal one alone for a type taking no `verticalAlign`, a `"pathLabel"`
  text among them.
- **`ObjectMenuSection.isShown`**, the ObjectMenu counterpart of
  `PropertyPanelSection.isShown`: `(selection: ObjectMenuSelection) => boolean`,
  `ObjectMenuSelection` being `Pick<ObjectMenuItemProps, "objects" |
"selection">` (both exported from `@jiscribe/canvas`). It is asked of each
  selected type's sections before they are merged, so a section one selected
  type turns down is not offered; omitted, the section is always offered. The
  connector's text section uses it to stay hidden while the label is empty.
- **A host can write a connector's label text** through the content intent
  (`textContent`, `set:text:…`), which the connector answers for itself: an
  empty string takes the label away as Delete of the picked label does, its
  placement dropped and its style kept; any other string replaces the label's
  text alone, the characters it keeps keeping their runs. The label is read and
  compared as its plain characters.
- **`diagnoseDoc` warns about an arrowhead drawn over its line's bend**, and
  `jiscribe diagnose` with it. A head is drawn straight back along its end's
  segment, so where the line turns closer to the end than the head is long, the
  head covers the corner and points off the line. A connector with stored
  `points` is measured on the path the canvas draws, and a polyline on its
  points, each with every point within 0.5px of the last point kept dropped as
  the drawing drops them; the warning names the end, the distance to the bend
  and the head's length. A connector the canvas routes itself (no `points`), an end on
  a connect point its owner's type declares and an end that cannot be resolved
  from the document are passed over. Behind it, `@jiscribe/doc/unstable`
  exports `resolveConnectorDocPath` (a connector's drawn path from the document
  alone), `calcObjectTransformedFrame`, `resolveArrowHeadPath` (the path a
  line is drawn and its heads aimed along), `calcArrowHeadRadians`,
  `readArrowExtent` and `calcArrowHeadLength`.

- **`ObjectFeatures.children`: a type declares that it holds child objects.**
  Its objects keep them in a `children` array, and the walks over the object
  tree — the parser's checks, the doc-ops' id lookup, deletion and settling of
  groups, doc-tools' diagnostics, the canvas's loading of a document and its
  paste check — read the declaration to decide where to
  descend, rather than the type name `"group"`. The group declares it. Only a
  built-in type may: a plugin's declaring it is refused when the definitions are
  resolved (`resolveDocDefinitions`, `<Canvas plugins>`), so the group cannot be
  swapped out for a plugin's own definition. `readChildren` (`@jiscribe/doc`)
  reads an object's children by the declaration.

- **`diffCanvasDocs` from `@jiscribe/doc`.** What changed from one document to
  another, by object id at every depth: the objects added, removed, changed (with
  the keys that differ), moved to another container, the containers whose members
  were reordered, and the document fields that differ. It reads documents the
  parser would refuse without throwing and needs no type table.

- **`revertCanvasDocDiff` from `@jiscribe/doc`.** Takes a `diffCanvasDocs`
  result back off the document it led to, keeping what others changed since in
  objects the diff does not name. Groupings, ungroupings and objects moved
  between containers come apart; a removed or moved object goes back to its
  earlier position among the members there now. It throws when an object or a
  container the diff names is not in the document.

- **`IntroducedDiagnosticsError` from `@jiscribe/doc-tools/file`.** The
  `CanvasFileError` `saveCanvasFile` throws when the edit would add a finding,
  so a caller can answer that refusal apart from a failed write.

- **`isSameJsonValue` and `isSameJsonFieldsExcept` from `@jiscribe/doc`.**
  Whether two values hold the same JSON, key order aside, the latter with one
  top-level key left out.

- **Rounded connector corners: `routing` takes `"straightRounded"` and
  `"orthogonalRounded"`.** Each takes the same path as `"straight"` /
  `"orthogonal"` — the same vertices, the same meaning of `points`, the same
  handles and hit bands — and draws the corners rounded (a quadratic curve
  starting 8 units before each vertex, less where a segment is too short). Only
  the visible line changes: it is a `<path>` instead of a `<polyline>`, while the
  hit area, the arrowheads and the label still follow the sharp vertices. A
  self-loop, drawn at right angles whatever `routing` says, is drawn rounded under
  either rounded value. The canvas offers them as two more options of the
  ObjectMenu's routing menu and the properties sidebar's routing row
  (`setRoutingStraightRounded` / `setRoutingOrthogonalRounded`). A `.jis` file that uses one of
  the two values, opened in an earlier version, has the value dropped on load
  (as an unknown enum value) and the connector drawn with the default right
  angles.

- **Curved connectors: `routing` takes `"curved"`.** The line is drawn as a
  smooth curve through its vertices (`points`), one cubic Bézier between each
  pair: an end attached to a side or a connect point leaves square to it — to the
  rotated side on a rotated shape — and a center or unattached end heads for the
  next point. Vertices are edited as under `"straight"` (dragging the insert
  handle, now at each span's length midpoint, adds one); the hit area, the label,
  the bounds and `measure.connectorPath` follow the drawn curve. A self-loop
  carrying it is drawn as a rounded right-angled loop. The canvas offers it as
  the last option of the ObjectMenu's routing menu and the properties sidebar's
  routing row (`setRoutingCurved`). A `.jis` file that uses it, opened in an
  earlier version, has the value dropped on load and the connector drawn with the
  default right angles.

- **Auto layout and `routeConnectors` keep rounded and curved lines.** Laying
  a connector again at right angles (`layoutObjects`, `routeConnectors`, the
  canvas's auto layout commands) drops its `routing`, except that a rounded one
  becomes `"orthogonalRounded"` instead of losing its rounding, and a
  `"curved"` one stays curved, its `points` removed and its label left where it
  was.

### Changed

- **Breaking: a plugin's type can no longer declare `geometry: "none"`.** A
  type with no box of its own takes it from the children it holds, which only a
  built-in type can (`ObjectFeatures.children`); such a plugin is refused when
  the definitions are resolved, as one declaring `children` is.
- **Breaking: a plugin's type can no longer name `children` or `childIds` in
  its `extraKeys`.** They are the names the core keeps child objects under, in
  the document and in the canvas state, where a state holding a `childIds`
  array is taken for a parent; such a plugin is refused when the definitions
  are resolved, in the parser and in `<Canvas>` alike.
- **Breaking: `collectDocImageSources` takes the type table as its second
  argument** (type → `ObjectDocDefinition`, such as `standardObjectDocDefinitions`),
  to know which objects hold children to look into; `readChildren` takes the same.
  `@jiscribe/doc-tools/file` exports `collectImageSources`, the same read against
  the standard shape set.
- **A host whose definitions leave out the group reads a `group` as an unknown
  type everywhere.** The doc-ops' lookups and the parser's stages before its
  checks walked into a `group` by its name whatever the definitions held.
- **Breaking: a connector's label is styled in runs, and takes the rest of a
  caption's typography.** `label.text` in a `.jis` is written as a shape's
  `text` is, a string or the runs it is styled in (`ConnectorLabel.text` and the
  slot's `text` on `ConnectorState` are `RichText`), and the label takes
  `fontStyle`, `textDecoration` and `textAlign` beside `fontColor`,
  `fontFamily`, `fontSize` and `fontWeight`: everything a caption takes, every
  slot field but `verticalAlign`. Omitted, they read `"normal"`, `"none"` and
  `"center"` (`CONNECTOR_LABEL_DEFAULTS`), so a label written before draws as it
  did. The mapper normalizes the text both ways as it does a body's, so runs
  styling nothing are the plain string and runs holding no character
  (`[{ "text": "" }]`) are no label, which drops its `position` and `offset`;
  every reader asks whether the label holds a character rather than whether it
  is `""`. A label of runs is a document an earlier engine refuses. The parser
  reports and drops a name unknown inside a label's runs, as it does one on the
  label itself (`verticalAlign` among them). In the editor a stretch selected in the label is bolded,
  italicised or coloured on its own as in a shape's text, the format row
  offers italic, underline and strikethrough too, and the menu and the
  sidebar carry a horizontal alignment item and row. The label is drawn in a
  block inside its box (`foreignObject > LabelBox > block > runs`), which the
  image export reads its runs from and the box's `text-align` off. The doc-ops
  style a stretch of a connector's label (`setInlineTextStyle(s)`, ai-tools
  `set_text_styles`) rather than refusing the connector, and refuse a
  connector carrying no label with an error saying so; on a connector, the
  text ops (`setText`, `setTexts`, `getText`, the stretch styling) take `slot`
  omitted or `"label"` and refuse any other. `setText` keeps the runs of the
  characters it leaves, `getText` and `listObjects` read a label of runs as
  its characters, and `setStyle` writes every caption field onto the label
  (`fontFamily` included) and drops what it wrote from the label's runs.
  `updateConnector` refuses a placement on a label holding no character.
- **Breaking: `docOps.setRotation` turns a group the way the canvas does.** A
  group's members turn about the centre of the group's frame by the difference
  between its new angle and its old one, each member's own angle growing by
  the same difference (a polygon or polyline has its vertices turned instead),
  and the group's `rotation` takes the new angle rounded as the canvas rounds
  it. Before, only the group's `rotation` was written and nothing moved. A
  group and an object inside it can no longer be named in the same call, and a
  group holding an object of a type the build does not know is refused, as the
  canvas cannot turn it either. The ai-tools `set_rotation` follows.
- **Breaking: the doc-ops dissolve a group left with one member.**
  `deleteObjects`, `removeObjectsFromGroup`, `addObjectsToGroup` and
  `groupObjects` finish by removing every group holding nothing and dissolving
  every group holding one member, that member taking its place and the group's
  own fields (`meta`, `rotation`, flips, `lockAspectRatio`) going with it, as
  the canvas does after an edit. Grouping every member of a group dissolves
  it, the new group taking its place. Each reports the dissolved groups as
  `dissolvedGroupIds`, apart from what it deleted: `DeleteObjectsResult` and
  `RemoveObjectsFromGroupResult` gain the field, `addObjectsToGroup` returns the
  new `AddObjectsToGroupResult` (`droppedGroupIds`, `dissolvedGroupIds`) in
  place of a bare list of dropped ids, and `groupObjects` returns the new
  `GroupObjectsResult` (`groupId`, `dissolvedGroupIds`) in place of the id. The
  ai-tools `delete_objects`, `remove_from_group`, `add_to_group` and
  `group_objects` name the dissolved groups in their result sentence.
- **A file holding an empty group or a group of one member opens, settled,
  with a warning.** The parser's last stage (`settleGroupTree`, after
  `checkSemantics` and the unknown-key removal) drops every group holding
  nothing and dissolves every group holding one member, that member taking its
  place and the group's own fields going with it, innermost first, with one
  `ok.warnings` entry per group; `ok.doc` is the settled doc. A group written
  empty used to be a `structure-error` ("group must have at least one child")
  and is now dropped. The strip no longer drops a group its removals empty
  (that group is settled with the rest), so a group it empties that has no `id`
  of its own is now reported as a `structure-error`, as any group without an
  `id` is, and a connector ending on a group it empties as a `semantic-error`,
  as one ending on any group is. A corrupt group (a connector among its children, a broken `id` or
  `rotation`) is still an error, not settled. The JSON Schema's `GroupDoc`
  takes `minItems: 2` for `children`, and its `rotation` says it is the frame's
  angle, not applied to the children.
- **A group's frame is fitted to its children by one settle step after every
  edit, and held still while a drag is under way.** The built-in group's
  `frame` step fits every group above what an edit rewrote, added, removed or
  moved to another parent, so a plugin's command or selection control needs
  no call of its own, and the groups above a removed child are fitted too. A
  drag leaves those frames as they were until its release, where they are
  fitted against where the drag started; a plugin's selection control now
  does the same, where it refitted the surrounding group on every frame (a
  table's column dragged inside a group moves the group's outline on release).
  A box re-measured from its content mid-drag still refits the groups above
  it at once, and a single group being resized or rotated still fits its own
  frame as it goes. A group whose frame already fits keeps the same object.
- **A group an edit leaves with one member is dissolved, and one it leaves
  empty is removed, after any edit.** This was done by Delete and Group alone;
  it is now the built-in group's `structure` settle step, so cut, paste,
  duplicate, a plugin's command or selection control and every other edit
  that changes what a group holds settle the same way. The one member takes
  the group's place in its parent (or the root), a rotated group included,
  and the group's own `meta`, rotation, flips and aspect lock go with it; a
  selected group passes its selection to that member. Only groups whose
  members the edit changed are looked at, so a group a document loads with
  one member stays until an edit changes what it holds — pasting or
  duplicating a copy of one, or restacking its member, dissolves the copy or
  the group. Loading a document, an external sync, undo and redo leave such a
  group as it is.
- **A group holding an object of a type the canvas does not know is no longer
  drawn.** It was held aside only when every child was of an unknown type;
  now one such object anywhere below a group holds the group aside whole, out
  to the outermost group, with the known objects in it and the connectors
  ending on them. Nothing is lost: saving writes the group back where it sat,
  as it came.
- **Breaking: a connector's label is a text slot, edited as a shape's text
  is.** Opening it, typing, styling the text and committing go through the
  same editor and the same commit as a shape's text; the label's own editor is
  gone. The ObjectMenu stays up while the label is edited. `ConnectorState`
  holds the label as its one text slot `text.label`, in the shape the `.jis`
  keeps its `label` (`ConnectorLabel`): the text, its typography (above), and
  the `position`, `offset`,
  `fill`, `stroke`, `strokeWidth` and `strokeDashType`; `ConnectorState` has
  no `label` field. A connector copied in the old shape, with a `label` field
  of its own, is refused on paste. A document's `label: { text: "" }` holding nothing else reads as no
  label and is written back without one; an empty label holding another field
  (`{ text: "", fill }`) is kept, less its `position` and `offset`: an empty
  label has no place on the line, so such a document loses them when saved
  again, and a pasted connector whose empty label carries one is refused.
- **Breaking: `TextEditDraft.kind` (`@jiscribe/canvas/unstable`) is gone.** A connector's label being a text
  slot, there is one kind of draft, and a draft is `{ text }` with the optional
  `selection` and `slotFieldsAlongsideText`, whose type names no `text`. Code opening a text edit drops `kind: "shape"`
  from the draft it builds.
- **Breaking: a connector's label text is styled through the core text rows.**
  The style intents `label.fontColor`, `label.fontSize`, `label.fontFamily` and
  `label.fontWeight` are gone; the label's text answers to `fontColor`,
  `fontSize`, `fontFamily` and `fontWeight` as a shape's text does, while the
  box keeps `label.fill`, `label.stroke`, `label.strokeWidth` and
  `label.strokeDashType`. Ctrl/Cmd+B makes a selected connector's label bold
  (and does nothing on one whose label is empty), and a value equal to the
  label's default is no longer written. The ObjectMenu's label font items
  (`label-font-family`, `label-font-size`, `label-font-color`, `label-bold`)
  give way to the core `font` and `textFormat` items in a `text` section, and
  the sidebar's label text rows to the core rows in the Text section the
  connector's features derive, which comes after Line and Arrows and before
  Label and Label border; the Label section keeps the background alone. Both
  text sections are offered only while the label has text. The `CanvasMessages`
  keys `menuLabelBold`, `menuLabelFontSize`, `menuLabelFontFamily` and
  `menuLabelFontColor`, read by the removed items alone, are gone with them; a
  host's own message set drops the four.
- **`PropertyPanelSection.isShown` is asked of each selected type's sections
  before they are merged**, as `ObjectMenuSection.isShown` is, so a section one
  of several selected types turns down is not offered, whichever type comes
  first; before, only the first type's `isShown` was asked, after the merge.
- **The sidebar's format row draws only the formats the selection answers
  for**: a format whose style intent no selected place takes has no button.
- **`resolveTextSlotIds` (`@jiscribe/canvas-sdk`) reaches the slots the type's
  `"textSlot"` kind lists** (`list`) with nothing picked or under a kind
  declaring no `textSlotIds`, rather than every key of the object's `text`,
  and throws for a type holding text with no such kind registered. Every
  built-in and shipped kind lists the keys of `text`, so a shape answers as
  before; a connector's label kind lists nothing while the label is empty.
- **Thirteen shape library icons are redrawn so each reads as its shape at
  24px.** UML: the class is three empty compartments, the abstract class a solid
  box with a slanted A (it was a dashed box), the object a box of two
  `attribute = value` rows (it was a filled title band), the enum three short
  rows without bullets, and the UML category shows the class. The sticky note
  folds at its bottom-right corner, apart from the file and the note. The
  terminal window shows a `>_` prompt, the browser window three separate dots,
  the Markdown shape the M↓ mark, the clock two hands, the smartphone one case
  with a home bar, the ellipse an ellipse rather than a circle, the boundary a
  dashed frame with no dashed band, and the multi-document two outlined sheets.
- **Adding a column to an `erEntity` picks the new column instead of opening
  its name.** Add Above, Add Below and Add at Bottom leave the editor closed,
  as a table's row insertion does, and Enter opens the new column's name. Tab
  off the last slot still adds a column and carries on editing.
- **The label below a pictogram, an icon or a flowchart marker is painted on
  the page's color.** The twelve `"label"` shapes hanging their label below the
  box draw a box in `labelFill` behind it, so a connector or a shape lying under
  it is hidden where the label is, in images exported too, with the fill of any
  frame it lies on painted over it (`labelBackdrop`, under Added). Set
  `labelFill` to `"transparent"` for the old look, or reorder the objects. The
  group markers create with `labelFill: "transparent"`, and look as they did;
  one saved before this release carries no `labelFill`, so its label is painted
  on the page's color too. Set its `labelFill` to `"transparent"` for the old
  look.
- **The group markers (brace, bracket, bracketWithStem) are `"label"` types,
  and awsGroup an `"innerLabel"` one.** Their label is sized from its own text
  as before; they now take no `verticalAlign`, and awsGroup's menu offers no
  vertical alignment. The group markers take `labelFill`; awsGroup's title,
  drawn on the frame's own fill, takes none, and neither its menu nor the
  properties sidebar offers the label's background.
- **Breaking: `ObjectDocTextRegionCalculator` answers a rectangle, never
  `null`.** A shape whose label is not laid out inside its box is a `"label"`
  or `"innerLabel"` type instead; one that places that label itself declares a `"textSlot"` part
  kind and `visualBounds` together on its UI definition. A `"body"` /
  `"source"` type has to declare one: `resolveDocDefinitions` refuses it
  otherwise (`calcFullBoxTextRegion` for the whole box). `supportsAutoHeight` reads `features` and `autoHeight` alone
  (`AutoHeightDeclaration` loses `textRegion`, and so does
  `createFrameDocValidator`'s third argument), so a `geometry: "rect"`,
  `text: "body"` type may leave `height` out unless it declares
  `autoHeight: false`.
- **A `verticalAlign` on a `"label"` or `"innerLabel"` shape is dropped on open.** It never
  moved the label, whose box is sized from its text; the parser's migration
  removes it with a warning, and the next save writes the object without it.
- **`calcLabelBoxSize` (`@jiscribe/canvas-sdk`) is for a `"label"` or
  `"innerLabel"` shape that places its caption itself** (the group markers,
  awsGroup). It measures through `calcLabelTextBoxSize` over
  `LABEL_TEXT_STYLE_DEFAULTS`, or over the type's own text defaults handed as
  its new third argument (as awsGroup does with its 14px bold).
  `BelowLabelHitArea` places its grab area with `calcLabelTextRegion` from the
  shape's `type`, which its `state` now has to carry; it serves a type on the
  core's placement under the box. `resolveLabelFill` resolves a caption's `labelFill` as well as a
  connector label's `fill`.
- **Breaking: `ObjectDocValidateFn` is renamed `ObjectDocValidator`.** The type
  of a type's own doc check (`ObjectDocDefinition.validateDoc`, and what
  `createFrameDocValidator` returns), under `@jiscribe/doc`,
  `@jiscribe/doc/unstable` and `@jiscribe/canvas-sdk/doc`. Its shape is
  unchanged; a plugin naming the type renames it.
- **Breaking: a type declares its `outline` and `anchorRegion` on its doc
  definition.** Both move from `ObjectTypeDefinition` to `ObjectDocDefinition`
  (typed `ObjectDocOutlineCalculator` / `ObjectDocAnchorRegionCalculator`, new
  exports of `@jiscribe/doc`), which `ObjectTypeDefinition` inherits, so the
  headless layer can read where a shape's silhouette runs. A plugin passing
  `outline` / `anchorRegion` to `createFrameObjectDefinition` gets a type error:
  pass them to `createFrameObjectDoc` (`@jiscribe/canvas-sdk/doc`), which now
  takes both and carries them into the definition, and the UI definition picks
  them up from `doc`. The calculator reads only fields a doc and a state share
  under the same name, since the canvas calls it with the state and the doc
  layer with the doc. `ObjectOutlineCalculator` / `ObjectAnchorRegionCalculator`
  (`@jiscribe/canvas`) remain as aliases of the doc types, and their default
  type argument is now `Dimensions` rather than `ObjectState & Dimensions`.
  `centeredPolygonOutline`, `OUTLINE_CURVE_SEGMENTS` and
  `calcRoundedRectOutline` are exported from `@jiscribe/canvas-sdk/doc` as well
  as from `@jiscribe/canvas-sdk`. The shipped plugins' outline functions move
  into their headless `schema/` layer and keep their package-root exports.
- **Breaking: `TextSlotMeasurement.lineCount` is `number | null`.** A body laid
  out as HTML blocks (the markdown card, or any type declaring `textMeasurer`)
  has no line count and reports `null`; code that does arithmetic on it has to
  handle that.
- **`jiscribe measure` gives no verdict for a markdown card.** It still prints
  the plain-text lines, the text box and the content box, but in place of
  `fits` a note says those are only a lower bound on the rendered body, since
  the card lays it out as HTML, and names the MCP server's
  `measure_rendered_text` as what measures it as drawn. The JSON form carries
  `fits: null` beside the note, and the exit code is 0, as for a type that
  draws its label outside its box. `--height` is still required.
- **Breaking: `ObjectOverlap.covers` gains `"both"`, for two boxes with all four
  edges equal.** `CanvasHandle.measure.findOverlaps` used to report such a pair as
  `"first"`; it now reports `"both"`. Code that reads the containing shape as
  `covers === "first" ? ids[0] : ids[1]`, or switches over `covers` with a
  `never` default, has to handle the new value.
- **Breaking: `DocOps.resizeObjects` takes one entry per object.**
  `resizeObjects(doc, entries)` takes `ResizeObjectEntry[]` (an `id` with an
  optional `width` and `height`, exported from `@jiscribe/doc`) in place of
  `(doc, ids, params)`, so each object gets a size of its own, as
  `setPositions` gives each its own place. An id given twice is refused, and so
  is a group given together with an object inside it; an entry naming neither
  axis leaves its object as it is, and a refused entry is named
  `entries[i] (id)` with nothing resized. The `resize_objects` tool (and
  `jiscribe op <file> resize_objects`) takes the same `entries`, and its reply
  names each object with its new size.
- **Breaking: the AI tool set (`@jiscribe/ai-tools`, and so `jiscribe op` and
  `jiscribe tools`) keeps only the batch form of each edit,** taking one entry
  as well as many; see Removed for the tools that went. Each batch tool's
  description now states on its own every rule the single form's carried.

- **A line's drawn extent takes its arrowheads in.** Zoom-to-fit, the export
  viewBox, viewport culling, zoom-to-selection, the object menu's placement and
  `measure.visualBounds` (with the AI's `measure_visual_bounds`) now count each
  head as a square of its reach around the tip, so a large head is no longer
  cropped from an exported image. Exports and fits of a drawing whose lines end
  in heads come out slightly larger than before. The selection frame, hit test,
  snapping and group bounds still use the line alone.
- **A sticky or note whose height follows its text no longer leaves extra
  room above and below it.** Both hold top-left prose, where the 0.75em every
  other shape keeps opened the top alone while the text sat 6px off the left
  edge; they now declare `autoHeightPaddingEm: 0`, so the text sits about as
  far from the top and bottom as from the left. A document that leaves their
  `height` out draws them shorter.
- **The sticky note's properties sidebar offers its own pastel palette.** The
  Fill section's color row lays out the same ten swatches as the sticky's
  ObjectMenu, in the row itself, in place of the generic color dropdown.
- **The Icon and AWS sections of the shape library fill whole rows of six.**
  The Lucide icon category's presets add `bot`, `smartphone`, `send` and `x`
  (24 icons), and the AWS palette (tier 1) adds EBS `Volume` and `IAM Role`
  (102 icons). The rest of each set is still a search away.
- **Migration: restored sidebars mount collapsed unless they say otherwise.**
  A host that passes `initialConfig.sidebars` saved before `isExpanded`
  existed, or builds one by hand, gets the collapsed chrome with those
  sidebars kept for the next expand; add `isExpanded: true` to mount expanded.
  Code building a `CanvasSidebarsState` itself has to add `isExpanded`.
- **The default top bar no longer carries the shape presets.**
  `DEFAULT_TOOLBAR_SECTIONS` is now history, view, help, the per-sidebar toggles
  and the sidebars switch; the presets moved to the stencil bar.
  `standardToolbarSections` changed the same way.
  `DEFAULT_TOOLBAR_TOOLS_SECTION`, `DEFAULT_TOOLBAR_PROPERTIES_SECTION` and
  `standardToolbarToolsSection` are still exported.
- **Migration: the stencil bar is shown unless you hide it.**
  `stencilBar.show` is independent of `toolbar.show`. A host that keeps
  presets on the top bar (composing `DEFAULT_TOOLBAR_TOOLS_SECTION` /
  `standardToolbarToolsSection`), or passes `toolbar={{ show: false }}`, must
  also pass `stencilBar={{ show: false }}`; otherwise each preset shows
  twice, or a canvas meant to have no bar keeps one.
- **Shortcut help has a section of its own.** `DEFAULT_TOOLBAR_VIEW_SECTION`
  is now zoom and zoom to fit; the help button moved to the new
  `DEFAULT_TOOLBAR_HELP_SECTION`, which `DEFAULT_TOOLBAR_SECTIONS` and
  `standardToolbarSections` place right after it, so the full-width bar looks
  as before. A host composing `DEFAULT_TOOLBAR_VIEW_SECTION` itself adds
  `DEFAULT_TOOLBAR_HELP_SECTION` after it, or loses the help button.
- **A divider no longer opens or closes the whole top bar, nor stands doubled
  between sections.** One left at the very start or end of the resolved bar is
  dropped, since it separates the bar from nothing; so is the leading divider
  of a section that follows one ending in a divider, unless the free space
  before the first end-aligned section lies between them.
- **Both sidebars are 280px wide with one content inset.** The shape library
  was 248px.
- **The PNG export draws a markdown card's body as rendered.** Headings,
  lists, tables, code and KaTeX math come out as on the canvas rather than as
  plain text, in every PNG path (`exportCanvasToPng`, `rasterizeSvgToPng`,
  `export.capturePng`, `jiscribe render -o x.png`). The SVG export is
  unchanged: the body is still flattened to `<text>`. Not drawn: what KaTeX
  draws with pseudo-elements (parts of its stretchy
  constructs, `\tag` numbers). Rarely, a value that matches the browser's
  default for a bare element but not the one for its context (`ul ul`
  margins) reverts to the browser's. In Firefox, which has no Typed OM, every
  `auto` width and height is pinned to its size on the canvas, so the spacing
  between blocks can come out tighter. Should a browser taint the canvas over
  the HTML (WebKit is untested), the PNG falls back to the plain text it
  carried before, and a `console.warn` says how many cards were drawn so.
- **A PNG export of a drawing with a markdown card needs `img-src data:` in
  the host's CSP.** The rasterizer hands such an SVG to an `<img>` as a data
  URL rather than a `blob:` URL, which a foreignObject would taint the canvas
  through. A drawing without one still goes through a `blob:` URL. A page whose
  CSP allows `img-src blob:` alone fails to export a markdown card to PNG
  until `data:` is added.
- **Breaking: `@jiscribe/plugin-aws-shapes` keeps its icon names and its
  drawings in two modules.** `@jiscribe/plugin-aws-shapes/doc` loads the
  catalog alone (names, labels, categories, viewBoxes) and no drawing, so a
  headless host no longer reads the 2.4 MB of drawings. The per-function name
  API is folded into `awsIconCatalog` (`resolveName`, `isKnownName`,
  `readEntry`, `readLabel`, `suggestNames`, `search`, `listBrowseGroups`,
  `categories`, `validateIconName`), and the drawings are `AWS_ICON_DRAWINGS`.
  Gone: `AWS_ICON_ENTRIES` (now `AWS_ICON_CATALOG_ENTRIES`, without drawings),
  `AwsIconEntry` / `AwsIconNode` (now `AwsIconCatalogEntry` / canvas-sdk's
  `IconSetNode`), `resolveAwsIconName`, `isKnownAwsIconName`, `readAwsIcon`,
  `normalizeAwsIconName`, `suggestAwsIconNames`, `searchAwsIcons` with
  `AwsIconFilter` / `AwsIconSearchResult`, `AWS_ICON_CATEGORIES`,
  `validateAwsIconName`, `AwsIconArt`, `renderAwsIconNodes`,
  `calcAwsIconArtPlacement`, `readViewBoxSize`, `AwsIconArtPlacement`,
  `readAwsIconDrawing` and `createAwsStencilIcon`; their counterparts are the
  canvas-sdk icon-set kit's. Every name an `awsIcon`'s `icon` could hold
  resolves to the same icon as before, and the diagnostics read the same.
- **An icon's `icon` takes the product name as it is written under the icon.**
  `awsIcon`, `azureIcon` and `gcpIcon` resolve camel case, spaces, `&` and
  parentheses as the vendor writes them (`Amazon DynamoDB`, `Azure DevOps`,
  `BigQuery`, `Web & Mobile`, `Cloud Services (Classic)`), and a camel-case name
  split into words (`big-query`). `normalizeIconSetName` turns every character
  other than a letter, a digit or `/` into `-`, and `createIconSetCatalog`'s
  `resolveName` tries a last round with every `-` and `/` dropped, where a
  canonical name wins over an alias or a shorthand. `microsoft-entra-id` is an
  alias of `entra-id`. A library search for a term that normalizes to nothing
  (`&`, a term in Japanese) now matches nothing instead of laying out the palette.
- **Hit testing and snapping to a polygon outline are faster, with the same
  results.** `calcDistanceToSegment` (and so `isPointInPolygon`) takes a plain
  square root in place of `Math.hypot`, `calcOutlinePointTowardForPolygon`
  casts its ray in the shape's local space and transforms only the hit instead
  of the whole polygon, and `calcBoundingBox` derives a rotated frame's extents
  without turning its four corners.
- **Typing in a markdown card no longer renders its Markdown on every
  keystroke.** The card draws nothing over the editor, so it renders the body
  once, when editing closes.
- **Widening an ER entity no longer measures its texts on every frame.** A
  drag on a slot boundary or the right edge, and a resize of the box, lay the
  entity out from the texts as last measured; only the title band is wrapped
  again at the new width.
- **The AI tool descriptions are shorter.** `@jiscribe/ai-tools`, the style
  vocabularies of `@jiscribe/ai-tools-sdk` and the table, ER entity and record
  tools keep what a call depends on and drop reasons, examples and advice, so
  `jiscribe tools` prints shorter summaries and descriptions. `connect_many`
  points to `list_types` for the types an end attaches to instead of listing
  them; `AiCanvasCapabilities.connectableObjectTypes` is still filled in, but no
  tool wording reads it. `get_interaction_status` asks to hold off on edits
  while a text is open or a drag that changes the document is under way, and no
  longer calls an idle canvas safe to write to.
- **A caption sized from its own text is measured once per text, not per
  frame.** `calcLabelTextBoxSize` caches the size on the body it is given,
  matched on its text and resolved font, so moving, rotating or resizing a
  `features.text: "label"` shape, an annotation bracket or an AWS group measures
  nothing while the caption is unchanged.
- **An AWS, Azure or Google Cloud icon is not rebuilt while the shape around it
  is rotated, resized or has its label edited.** `IconSetArt` (canvas-sdk) is
  memoized on its `drawing`.
- **Searching the stencil library no longer re-ranks every icon on each
  keystroke.** The AWS, Azure and Google Cloud catalogs (`createIconSetCatalog`)
  and the Lucide set build a ranked search index on the first search and filter
  it after that; the results are unchanged.
- **A shape's outline is computed once per state, not per frame.** A connector
  redrawn while the shape at its other end stands still reuses that shape's
  outline, as do the connection anchors, hit testing and auto layout.

- **A self-loop now shows the routing menu, offering the two right-angled
  shapes.** The ObjectMenu's routing menu and the properties sidebar's routing
  row were hidden for a self-loop; they now offer orthogonal and rounded
  orthogonal, lighting the one the loop is drawn with.

- **The doc-ops write a document the way the canvas saves it.** A single body
  left empty, whether omitted at creation, given as `""` or emptied with
  `setText` / `setTexts`, is written as no `text` field (its typography stays);
  a connector with no waypoints as no `points` field (`connect`,
  `updateConnector` given `[]`, `layoutObjects`, `routeConnectors`); and the
  coordinates, sizes, vertices and waypoints they write are rounded to the
  precision the canvas saves them at, angles rounded
  (`normalizeDocRotation`), so 359.9999 is stored as no rotation. A canvas save
  that leaves an object a doc-op wrote alone now writes it back unchanged. The
  UML record's `record_set_compartments` rounds the height it fits the record
  to the same way. Objects written before are left as they are until they are
  next saved from the canvas.

### Removed

- **Breaking: `calcOutsideBoxTextRegion` (`@jiscribe/doc`) and
  `BELOW_LABEL_STYLE_DEFAULTS` (`@jiscribe/canvas-sdk`) are gone.** A shape
  placing a label sized from its own text off the box declares
  `features.text: "label"`, spreads `LABEL_TEXT_STYLE_DEFAULTS`
  (`@jiscribe/doc`) into its defaults, and passes its UI definition a
  `textRegion` and `visualBounds` together.
- **Breaking: `calcBelowLabelTextRegion`, `calcBelowLabelVisualBounds` and
  `BELOW_LABEL_GAP` are gone from `@jiscribe/canvas-sdk`.** A shape hanging its
  text below the box declares `features.text: "label"` and passes neither a
  `textRegion` nor a `visualBounds`: the core places the caption
  (`calcLabelTextRegion`, `LABEL_TEXT_GAP` in `@jiscribe/doc`). Its doc
  definition drops `textRegion: calcOutsideBoxTextRegion` with it, and spreads
  `LABEL_TEXT_STYLE_DEFAULTS` (`@jiscribe/doc`) in place of
  `BELOW_LABEL_STYLE_DEFAULTS`.
- **Breaking: the single-object AI tools are gone.** `@jiscribe/ai-tools` no
  longer declares them, nor the op kinds behind them (`AiDocOp`'s
  `addObject`, `connect`, `setPosition`, `resizeObject`, `setPoints`,
  `setText`, `setTextStyle`, `updateConnector`, `dissolveGroup`), and
  `jiscribe op` refuses their names. Use instead:
  - `add_object` → `add_objects`
  - `connect` → `connect_many`
  - `set_position` → `set_positions`
  - `resize_object` → `resize_objects` (see Changed)
  - `set_points` → `set_points_many`
  - `set_text` → `set_texts`
  - `set_text_style` → `set_text_styles`
  - `update_connector` → `update_connectors`
  - `dissolve_group` → `dissolve_groups`

  `@jiscribe/ai-tools` no longer exports `AiInlineTextStyleParams`,
  `AiArrowType`, `AiRouting` and `AiTextLayout`, which only those op kinds
  used, and exports `AiResizeObjectEntry` for a `resize_objects` entry. The
  single ops themselves stay on `DocOps`.

- **Breaking: a placed AWS or Lucide icon no longer offers to change its
  icon.** The floating menu's icon picker and the properties sidebar's icon
  section are gone from `awsIcon` and `lucideIcon`; the icon is chosen by the
  shape library preset a shape is placed from, and a document edit (an AI's
  included) still changes it. Gone from `@jiscribe/plugin-aws-shapes`:
  `AwsIconPickerMenu`, `AwsIconGlyph`, `awsShapesMessagesByLocale` and
  `AWS_ICON_STYLE_ENTRIES`. Gone from `@jiscribe/plugin-lucide-icon-shape`:
  `IconPickerMenu`, `IconGlyph` and `ICON_STYLE_ENTRIES`. Neither type
  declares an `icon` style entry any more, so a host writing `icon` through the
  style system has nothing to write to.

- **Breaking: the floating menu no longer opens the properties sidebar.** The
  **…** button at its end is gone, and with it the `menuPropertyPanel` key of
  `CanvasMessages`, so a host whose messages object names that key gets a type
  error until it drops it. The menu shows only while the chrome is collapsed,
  and opening a sidebar from it switched the whole chrome to its expanded form. With
  the default bar the sidebars are opened by the switch for both; a host
  composing `DEFAULT_TOOLBAR_PROPERTIES_SECTION` keeps a properties toggle on the
  collapsed bar, and a canvas with no top bar has no way into the sidebars.
- **Breaking: `@jiscribe/ai-tools` no longer declares `to_svg`.** The `toSvg`
  op kind, `AiHandleControl.toSvgString` and `MAX_SVG_CHARS` go with it;
  `CanvasHandle.export.toSvgString` stays. `jiscribe op <file> to_svg` now
  reports an unknown tool rather than one only jiscribe-mcp runs.

### Fixed

- **An exported image keeps a text's vertical alignment in every browser.** The
  export read `verticalAlign` back off the computed `align-items` of the text's
  box and knew it only as `flex-start` / `flex-end`; Chrome 158 computes those
  to `flow-start` / `flow-end`, so text aligned to the top or the bottom was
  exported in the middle. It is now read as the canvas wrote it.
- **An exported image keeps the spaces a line opens with.** The `<text>` an
  export draws a text box as left whitespace to SVG's default, which drops the
  spaces at the start and end of a line and folds a run of them into one, while
  the line stayed pinned to the width measured with them — so an indented line
  (code, JSON) lost its indent and had its glyphs stretched over the gap, and
  letters spaced apart with two spaces closed up. The text now carries
  `xml:space="preserve"`. This reaches PNG and SVG export and the CLI's
  `render`.
- **A paste whose objects do not form a tree is refused.** The pasted objects
  must now form a forest whose roots are the ones the clipboard names, each
  named once: every other object listed by exactly one parent, once, with no
  cycle, a listed object's `parentId` naming the parent that lists it, and no
  other object's naming a pasted object. A group listing one object twice or two groups sharing
  one was let through, and a few dozen nested groups each listing the next
  twice made every walk down the pasted tree take exponential time; a group
  whose `parentId` named itself, or two objects naming each other, hung the
  tab for good; a root named twice, or also listed by a group, had its whole
  subtree moved again for each mention. A paste carrying `childIds` on an
  object whose type does not declare children is refused too, by the canvas's
  own declaration, never one the pasted data carries.
- **A connector's label can be styled while it is still empty.** Opening a new
  label for editing left the ObjectMenu an empty bar, and the properties
  sidebar without its label rows, until the first character was typed. The
  label's rows are now offered as soon as it is picked, and what is set before
  typing is kept on the committed label.
- **A text ending in a newline stays where it was typed once committed.** The
  box is sized for the empty line such a text ends in, and the editor draws
  that line, but the canvas did not, so a centred text moved half a line down
  and a bottom-aligned one a whole line down the moment the edit was committed.
  The canvas now draws the empty line too, at the size of the run it ends in,
  and the editor opens such a text with its last line in that run, so what is
  typed at its end takes that run's styling as it does after an Enter. A
  delete that leaves the text ending in a newline no longer redraws that empty
  line at another size while editing, and stays undoable; what is typed into
  the line a delete emptied keeps the deleted run's styling.
- **SVG export keeps a text's underline and strikethrough through a part styled
  on its own.** A part of a body styled by range was written with
  `text-decoration="none"` when it set no decoration itself, so a line drawn
  under or through the whole text broke off there. A part now keeps the
  text's lines and adds its own, as the canvas and the PNG export draw it.
- **A connector label with no `fill` masks the line in the document's
  `background`.** It drew in the theme's canvas colour, so on a document with its
  own opaque `background` every default label was a box of another colour, in the
  viewer and in PNG / SVG export alike. A default label now knocks the line out
  in the document's opaque `background`, and otherwise in the theme's canvas
  colour; its inline editor, the label-fill swatches and export follow it. A
  frame's fill goes over it (`labelBackdrop`, under Added).
- **A `set:` style action that changes nothing is no longer committed.** The
  ObjectMenu's and the properties sidebar's swatches wrote through it whether
  or not the value was already in place, and every write was a commit: a
  history entry holding the same document, the redo stack dropped, a save
  request raised. The shape colour pickers worked around it in 0.10.0 by
  skipping the swatch shown as picked where they could prove the pick idle;
  the font colour pickers could not, a text colour landing on the slots or on
  the run being edited rather than on the object. The proof now comes from
  the style entries themselves: `runOrTextSlotEntry` returns the object it was
  handed when every place the write would land is drawn with the value
  already — the slot, read through its type's defaults, with no run overriding
  the field, or every run the selected stretch covers, each read over the
  slot's — which is the same-reference contract the other entries kept, and
  `applyStyleAction` leaves `commitVersion` alone when `applyStyleIntent`
  answered with the same state. So a slot leaving the field to its defaults
  is no longer written for that default either, and a stretch inheriting the
  slot's value is not given a run of its own. A pick that reaches a type's
  own entry still commits where that entry rebuilds its object; the shipped
  entries do not.
- **Measuring text in Node no longer throws on some space and zero-width characters.** `@jiscribe/doc-tools`
  failed with `RangeError: Offset is outside the bounds of the DataView` on
  U+2009, U+200B and U+FEFF under Source Sans 3 and on U+2002 under Noto Sans
  JP, so the MCP server's `measure_text`, `add_objects` and `diagnose_canvas` and
  the CLI's `measure` / `diagnose` failed on any text holding one. fontkit cannot
  read these empty glyphs; their advance is now read from the font's `hmtx`.
- **The drawing guide no longer says `diamond` and `stadium` lay text out over
  the whole box.** They never did: a diamond uses its inscribed rectangle and a
  stadium the band between its caps, so text sized to the box wrapped. The guide
  and both shapes' schema descriptions now give the real region.
- **`docOps.setRotation` turns a text, table or ER entity about its centre.**
  These `geometry: "point"` types store the corner their rotation draws on
  top-left, and the op wrote the angle without moving that corner, so the shape
  swung about it: a text turned 90° by the MCP server's or the CLI's
  `set_rotation` landed well off where it stood. The corner is now rewritten
  for the centre to stay, as the op already promised; the box types, which
  store their box before the turn, were never affected.
- **Escape cancels an area selection while it is being dragged.** It did
  nothing until the button was released, since a drag refuses every command
  but the view ones. It now ends the marquee where it is: the rectangle goes,
  the selection returns to what the drag started from — nothing for a plain
  marquee, the selection being added to for an additive one — and the rest of
  the drag selects nothing. Shift+Escape cancels an additive marquee dragged
  with Shift held as well.
- **The chrome's icons are no longer blurred.** Some sat on half or
  fractional pixels: the full-width top bar's, the shape
  library grid's (its columns spread across the panel) and the spin buttons of
  the properties sidebar's number fields. Each now lands on a whole pixel. The
  full-width bar is 1px taller, the grid's columns are packed from the left
  with a fixed gap, and the properties sidebar's label column is 1px wider.
- **Doc ops that take many ids no longer walk the document once per id.**
  `translateObjects` and the other ops taking an id list, `connectMany` and
  `updateConnectors` look every id up in one walk of the tree, so moving all
  5000 shapes of a document with as many connectors takes about 3ms instead of
  230ms, and re-attaching those connectors about 5ms instead of 1.3s. Results and
  error messages are unchanged.
- **Doc ops that create many objects no longer walk the document once per id.**
  `connectMany` and `addObjects` collect the document's ids once per call and
  hand out each new one from where the last of its type stopped, so drawing 5000
  connectors into a document of 5000 shapes takes about 4ms instead of 3.1s,
  and adding 5000 shapes to one about 40ms instead of 4.3s. The ids handed out
  and error messages are unchanged.
- **A polyline's arrowhead points along the line past a point lying on its
  end.** With a point within 0.5px of an end, the head was aimed along that
  zero-length segment and pointed right whichever way the line ran, and the
  line ran on through a hollow head. A polyline now collapses such points
  before drawing and aiming its heads, as a connector does, so the head follows
  the next distinct point and the line stops at its base. A polyline whose
  points all lie within 0.5px of its first point draws no heads.

## [0.12.2] - 2026-10-25

### Security

- **The markup of an `svg` object can no longer restyle the page or make the
  browser fetch a URL.** It was sanitized with DOMPurify's defaults, which
  keep `<style>`, `<a>` and an `href` to any `http(s):` URL, and never look at
  `url()` in a presentation attribute or an inline `style`. An inline `<style>`
  applies to the whole page, so one shape in a shared `.jis` could hide or
  restyle the editor around it,
  and an `<image href="https://…">` or `filter="url(https://…)"` could have the
  reader's browser fetch a URL of the file author's choosing. `<style>` and
  `<a>` are now dropped, and every attribute holding an `href` / `xlink:href`
  that is not a `#fragment`, or a CSS function that loads something (`url()` to
  anything but a fragment, `image-set()` and the like), is removed whole, CSS
  escapes resolved first; a `data:` image on `<image>` stays. Dropping
  `<style>` takes its rules with it, so `class`-styled markup such as
  Illustrator's "internal CSS" export loses those styles; export with
  presentation attributes or inline `style` instead.
- **A `.jis.svg` can no longer stall the reader for minutes.** Locating the
  embedded `jiscribe:source` element took time quadratic in the file's size
  when it held open tags without close tags, so a crafted file of a few MB took
  minutes on the thread that opens it; the scan is now linear. A character
  reference past U+10FFFF inside it (`&#x110000;`) is kept as written instead
  of throwing out of the reader.
- **An object whose `id` is `__proto__` is rejected by the parser.** Hosts key
  plain objects by id, so such an object vanished from every scan while its id
  stayed in the tree, and the first edit after opening failed, leaving the
  document unsaveable. Any id that is a property name of `Object.prototype` is
  now a structural error.
- **A crafted link reference definition no longer stalls a `markdown` shape.**
  markdown-it is now 15.0.3 (GHSA-gfr2-rv44-r23c): a single multi-line link
  reference definition rendered in time quadratic in its length. The other
  advisory fixed in 15.0.3 (GHSA-vfgh-jcmw-g37q) needs `html` on, which the
  renderer never enables.

### Added

- **A document can carry a name and a description.** The `.jis` root takes
  `meta`, the same record an object carries (`name` / `description` /
  `reference`, open to a host's own keys), checked by the parser as an object's
  is. The properties sidebar's Canvas section edits the name and description,
  and an SVG export opens with them as `<title>` and `<desc>`. Headless,
  `docOps.setMeta` writes them — or, given an `id`, one object's — and
  `@jiscribe/ai-tools` declares it as `set_meta`; `describe_canvas` now lists
  the document's own fields ahead of `root`. `MetaDoc` is exported from
  `@jiscribe/doc`.
- **`capture_canvas` can take a picture of one part of the drawing**, named by
  `ids`, a world `rect` or `target: "selection"`, and with `isolate: true`
  draws only the objects named; `fit_view` takes the same `ids`. The result
  names the world rect the image covers and its pixel size. The region
  arguments are declared once for both tools (`AiRegionArgs` in
  `@jiscribe/ai-tools`), and the `CapturePng` a host injects now hands back the
  canvas's `CanvasPngCapture` rather than the bare blob.
- **An export can draw the named objects alone.** The export handle's
  `{ ids }` region takes `isolate: true` (`CanvasExportIdsRegion`), which draws
  only those objects, their descendants and the connectors whose attached ends
  are all on them — the set Copy takes — leaving out whatever else lies inside
  their extent. The embedded `.jis` source holds the same set, so dropping the
  image back on a canvas gives what pasting the objects would. Without
  `isolate` the region still crops. An `{ ids }` region none of whose ids draws
  anything makes `toSvgString` / `capturePng` reject instead of exporting the
  current view.
- **The Export dialog can export only the selected shapes.** A "Scope" row
  chooses between the whole drawing and the selection, which is exported on its
  own as above. The scope starts at the selection whenever something is
  selected, so exporting from a shape's context menu exports that shape.
- **The AWS icon and the Lucide icon can be changed from the property
  sidebar.** Both shapes now lead their sidebar with an Icon section opening
  the same picker as the object menu, beside the sidebar, or under the field
  where the canvas has no room for it. A selection drawing different icons
  shows the field as mixed.
- **The property sidebar can group, ungroup and open a reference.** The
  Arrange section ends with a Group button for a multi-selection and an Ungroup
  button for a selected group, offered under the same rule as the object
  menu's, and now also shows for a selection across different parents, with the
  stacking-order buttons disabled. The Meta section carries an "Open
  Reference" button for an object whose `meta.reference` is set, while the host
  passes `onOpenReference`.
- **The CLI edits documents: `jiscribe tools`, `jiscribe op` and `jiscribe
guide`.** They drive the same `@jiscribe/ai-tools` declarations jiscribe-mcp
  registers, so a tool's name, arguments and reply text are the ones an MCP
  client sees. `jiscribe tools` lists the tools a document alone can answer and
  prints one's argument JSON Schema. `jiscribe op <file> <tool> --args <json>`
  runs one; `jiscribe op <file> --batch <@path | ->` runs a JSON array of
  `{ tool, args?, as? }` in order, where a later entry refers to the ids an
  earlier one created as `"$name"` / `"$name.N"`. The file is written back once,
  only if something changed, and the first entry that fails leaves it as it
  was. The write goes through the same check jiscribe-mcp writes with, so an
  edit that adds findings the loaded file did not have, or a file changed on
  disk since it was read, fails the run with nothing written. `--create`
  starts a missing file, and `--text` reports in lines rather than JSON.
  `undo` is not offered. `jiscribe guide <drawing | json-format>`
  prints the guides `read_drawing_guide` hands back.
- **`@jiscribe/doc-tools` reads and writes canvas files, and carries the
  editing tool set and the guides.** `./file` is the file layer jiscribe-mcp
  used to keep to itself (`loadCanvasFile`, `saveCanvasFile`,
  `ensureCanvasFile` and the rest), `./canvas-tools` the tool set and doc-ops
  over the shipped shape set (`standardCanvasToolSet`, `standardDocOps`), and
  `./guides` the two drawing guides (`readDrawingGuide`); the root adds
  `formatDiagnostics`. `@jiscribe/ai-tools` exports `isCanvasHandleTool`,
  `toOutcomeText`, `toThrownText` and `toDrivesMismatchText`, how a host routes
  a declaration and words what a call came to.
- **A desktop app holds the MCP server (proof of concept).** `apps/desktop`
  (`jiscribe-desktop`, not published) runs first and stays up, serving the
  `jiscribe-mcp` tool set over Streamable HTTP on `127.0.0.1`, so AI clients
  connect to it by URL rather than starting a process each. Every client
  session shares one canvas host, one set of file locks and one undo history,
  and the viewer opens in the app's own window instead of a spawned browser.
  There is no installer or tray yet: closing the window hides it and starting
  the app again brings it back. Outside macOS there is no menu bar; Open… and
  Quit sit in the viewer's toolbar. A canvas is on display from the start —
  the one open at the last quit or Open…, or a scratch `untitled.jis` of the
  app's own — and quitting writes out a pending edit before closing.
- **`applyCanvasOp` reports the ids an op created.** `AiCanvasOpOutcome`
  carries `createdIds`, set by `addObject` / `addObjects` / `connect` /
  `connectMany` / `groupObjects` in the order the objects were created, and
  absent when an op created nothing. The result text is unchanged.
- **For plugin authors: `TextOverlayFrame` takes `maxFontSize`**, the largest
  size anything inside the box is drawn at, for content that draws parts of
  itself larger than `fontSize`. It decides when the box counts as too small to
  read (see Changed); omitted, `fontSize` does. The Markdown shape passes its
  largest heading.
- **For plugin authors: `PropertyDropdownField` takes `placement`.**
  `"under"` (the default) opens the panel under the trigger inside the sidebar,
  now never wider than the sidebar; `"beside"` opens it outside the sidebar to
  its left, as wide as its content, falling back to `"under"` when the canvas
  row has no room for it.
- **`@jiscribe/geometry` exports `unionBoundingBoxes`**, the smallest box
  enclosing a list of bounding boxes (`null` entries skipped, `null` when none
  is left).

### Changed

- **Text too small to read is not drawn.** A shape's text or a connector's
  label whose largest type size would show below 4 CSS px at the current zoom
  is hidden, and comes back on zooming in. Exported images and
  `capture_canvas` pictures still hold every text at any zoom, and a hidden
  label's connector can still be picked by its line.
- **Dragging objects no longer redraws them on every frame.** The dragged
  shapes keep the elements they had when the drag started and are shifted by a
  transform, and a connector off screen is no longer routed, during a drag or
  on a document's first draw, just to find that it is off screen. Dragging a
  selection of a few thousand shapes takes about half as long per frame. An
  orthogonal connector without vertices whose two ends both move may sit
  up to half a unit off its route until the drop routes it again. Every object
  and connector on the canvas now sits in a group of its own for that
  transform, which image export folds away. For plugin authors: a type's
  `moveByDelta` must move its drawing as a whole and change nothing else, since
  the drag draws the start state shifted rather than what `moveByDelta`
  returned.
- **Undo, redo and an external change no longer rebuild the whole document.**
  Objects a step or an external edit leaves alone stay the same objects, so
  their routes, text layout and rendering are reused and only what changed is
  redrawn. A document passed in that differs only in key order is recognized as
  unchanged, and undoing back to a document the host passed saves those bytes
  as they were.
- **Swapping an `awsIcon`'s icon from the menu carries its label along.**
  While the label is still the one the old icon comes with (the short name a
  stencil places, `S3`), picking another icon replaces it with the new one's
  (`Lambda`). A label that was edited, or emptied, is left as it is.
- **`interaction.getStatus().drag` names every kind of drag.** It was `"move"`,
  `"transform"` or `"other"`; it is now one of `"move"`, `"transform"`,
  `"marquee"`, `"pan"`, `"menu"`, `"connector"`, `"stencil"`, `"draw"`,
  `"vertex"`, `"label"`, `"segment"`, `"selectionControl"`, or `"inert"` for a
  drag nothing acts on. `DragKind` follows. `null` still means no drag.
- **For plugin authors, breaking changes to `CanvasControllerState`:** what the
  canvas is in the middle of is two fields. `mode` is `{ kind: "normal" }`,
  `{ kind: "textEdit", draft }` (the former `textEditState`, now `draft`) or
  `{ kind: "draw", preset }` (the former `shapeDrawing` while armed).
  `drag` is the drag in progress or `null` (the former `activeDrag`), named by
  `kind`; what belonged to one drag rides on it — the former `areaSelection`
  (`kind: "marquee"`, its rectangle as `rect`), `connectorDraft`
  (`"connector"`, as `draft`), `stencilLibraryDrag` (`"stencil"`),
  `shapeDrawing.preview` (`"draw"`, as `rect`), and `snapFeedback`,
  `axisLockFeedback` and `edgeScrollEnabled` on every kind. The former
  `activeDrag.movePreview` and `activeDrag.resize` are on the `"move"` and
  `"transform"` kinds only, so narrow on `kind` before reading them. The removed
  fields are `textEditState`, `activeDrag`, `shapeDrawing`, `areaSelection`,
  `stencilLibraryDrag`, `connectorDraft`, `snapFeedback`, `axisLockFeedback`
  and `edgeScrollEnabled`. A command that tested `textEditState !== null` tests
  `mode.kind === "textEdit"`; one that opens an editor writes
  `mode: { kind: "textEdit", draft }`. The types — `CanvasMode`,
  `TextEditDraft`, `CanvasDrag`, `CanvasDragDetail` and `DragRect` — are on
  `@jiscribe/canvas/unstable` beside `CanvasControllerState`. Hosts are
  unaffected.

### Fixed

- **An orthogonal connector no longer hugs one shape's margin when a route
  centred between the shapes is just as good.** Floating-point noise in two
  equally good routes' costs decided between them before the preference for
  the centred one was consulted, so a connector could change course between
  the editor and the reopened file.
- **Opening a text edit while a drawing tool is armed disarms the tool.**
  Enter after Select All, or a double click on a shape, used to leave the tool
  armed under the editor, so the next drag on the canvas drew a shape.
- **A touch drag on a shape keeps the text being edited in it.** The first
  frame of the drag put the old text back.
- **The frame around a multi-selection follows the connectors as they are
  drawn.** A connector ending on a diamond, or the stubs of an orthogonal route
  between two ER entities' columns, could stick out of the frame. A connector's
  label is now left out of the frame from the start, so the frame no longer
  shrinks on the first frame of a resize.
- **Drag, wheel and fling updates show up in the frame that processed the
  input instead of the next one**, about 16 ms sooner. On heavy documents,
  where that would halve the frame rate, the canvas falls back to the
  one-frame-late update after two slow frames and tries again now and then.
- **An exported image no longer gets a background rect for a background that
  paints nothing.** Only `transparent` and `rgba(0, 0, 0, 0)` counted as
  transparent, so a background such as `rgba(255, 255, 255, 0)` or `#ffffff00`
  still put a full-size invisible rect under the drawing. Any color with zero
  alpha now leaves the rect out, and the color swatches show the transparency
  checker for every such color.
- **A connector label whose background or border color has no blue keeps its
  box in an exported image.** An opaque color ending in 0, such as
  `rgb(255, 255, 0)`, was taken for transparent and the label's background or
  border was left out of the SVG and PNG.
- **Emptying a slot of rows headlessly writes `[]`, as the canvas does.**
  `docOps.setText` (and with it `set_text`) wrote an empty text into a slot
  that holds rows, such as a UML record's attributes, as `[""]`: one empty row,
  where the canvas writes no rows at all.
- **The Claude Code plugin starts the newest jiscribe-mcp.** It ran
  `npx -y jiscribe-mcp@0.12`, and npx keeps using whichever version first
  satisfied that range, so a machine that had once run 0.12.1 went on running
  it after 0.12.2 was out. It now runs `npx -y jiscribe-mcp`, which npx checks
  against the registry on every start.

## [0.12.1] - 2026-10-20

### Security

- **DOMPurify is now 3.4.16.** The advisories fixed there concern `IN_PLACE`
  sanitizing and `afterSanitize` hooks, neither of which `@jiscribe/canvas` or
  `@jiscribe/markdown` uses, so no drawing was exposed; the bump keeps the
  shipped version off the advisory list.

### Added

- **`table_set_text_style` decorates part of a cell's text** — a word in bold,
  a term in another color — the way `set_text_style` does for one object's
  text. It names the stretch by its characters (`match`, with `occurrence`
  counted within each cell) and works over a range of cells, leaving those
  that do not hold the stretch as they are; it fails only when no cell of the
  range is decorated. `table_set_cell_style` still styles whole cells.
- **`styleRichTextMatches` in `@jiscribe/doc`** finds a stretch of a rich text
  by its characters and styles every occurrence or one of them, reporting an
  empty match, a stretch not found or an occurrence past the last as a result
  rather than an error. It is what `setInlineTextStyle` runs on.
  `clearInlineStyleFromRuns`, which `setStyle` drops a whole-text property
  from the styled stretches with, is exported beside it.
- **`textMatchSchema` and `inlineTextStyleSchema` in
  `@jiscribe/canvas-sdk/tools`** (from `@jiscribe/ai-tools-sdk`): the
  `match` / `occurrence` arguments and the inline typography `set_text_style`
  declares, for a plugin tool decorating part of a text of its own.
- **For plugin authors: a selection control can be drawn under the selection
  outline.** `layer: "belowOutline"` puts it below the outline, the outlines of
  picked parts included, where `"belowHandles"` and `"aboveHandles"` (still the
  default) both sit above it.

### Changed

- **`setInlineTextStyle` / `setInlineTextStyles` refuse an `occurrence` that is
  not a whole number**, as they already refused one below 1 or past the last
  occurrence. The AI tools' schema already took integers only, so only a
  direct caller of the doc ops sees it.
- **`table_set_cell_style` overrides what part of a cell's text set for the
  same property.** A cell typed bold in part and then set to `fontWeight:
"normal"` stayed bold in that part; it now drops the property from the
  stretches, as `set_style` does on a shape's text and as styling a cell on
  the canvas already did.
- **The selection outline is drawn over the grips of a table and an ER
  entity.** The row, column and corner grips of a table and the column and lane
  grips of an `erEntity` covered the outer half of the outline where they abut
  the shape; the outline now runs unbroken over them, and each grip's border is
  closed on all four sides and stops at the shape's box instead of running half
  its width into it.

### Fixed

- **Dragging a table out of the shape library shows its ghost on an empty
  canvas.** In Chromium the ghost stayed in the DOM but was never drawn while
  nothing on the canvas gave it a snap guide.
- **The table tools no longer tell an AI to write a cell through `set_text`.**
  Their descriptions named a cell's text slot as something `set_text` and
  `set_text_style` take, but both refuse a table; cell texts are written with
  `table_fill_cells` and styled with `table_set_cell_style`.

## [0.12.0] - 2026-10-19

### Security

- **A long `markdown` card no longer stalls the page.** `@jiscribe/markdown`
  renders with markdown-it's `linkify` on, and markdown-it 15.0.0 spent
  quadratic time there, so a few hundred KB of text could block the event loop
  for tens of seconds. It is now on 15.0.2.

### Added

- **A `table` shape: a grid of cells.** Each cell is a text slot of its own,
  with the same rich text, typography and in-place editing as any other shape's
  text, and may carry a `fill` over the table's background. The table stores no
  box: its width is the column widths summed and its height the row heights,
  each row growing to fit its text. Rows and columns are picked, inserted and
  deleted from lettered and numbered headings, as in a spreadsheet; cells are
  picked by clicking, Shift-clicking a block, Ctrl/Cmd-clicking, or with the
  arrows and Shift+arrows, and the corner where the headings meet selects every
  cell. Column and row boundaries, the right and bottom edges and the
  transform frame resize it.
- **An `erEntity` shape for ER diagrams (IE notation), in a new "ER" stencil
  category.** An entity is a title band over its columns, each a `key`, a
  `name` and a `type` drawn in lanes of their own. Its width is the three lanes
  summed and its height follows the columns, as a table's does. Columns are
  picked, inserted and deleted, and the lanes picked and resized, as a table's
  rows and columns are, and each column offers the connect points `col:<index>:left` /
  `col:<index>:right`, so a relationship line runs from a foreign key to the
  primary key it references and follows its column when columns are inserted
  or deleted. The key, name and type slots hold one line; `diagnoseDoc` reports
  a line break in one as an error. The drawing guide covers it.
- **AI tools for tables, ER entities and UML records.** `table_*` (seven
  tools) read a table and edit its tracks, cells and their styles;
  `er_entity_*` (six) read an entity and edit its columns, texts and their
  styles, carrying the attached connectors along; `record_set_compartments` sets
  a record's stereotype band and compartments and fits its height to them. The
  text tools and `set_style` point to these when they cannot reach a type's
  texts, and `list_types` lists them under `tools`.
- **A UML record's compartments are picked as a table's cells are**:
  Shift-click picks a run, Ctrl/Cmd-click adds or removes one, ↑ / ↓ move the
  pick and Shift+↑ / Shift+↓ widen it. A style change lands on every picked
  compartment.
- **Tab moves an open text edit on to the next cell or compartment**, committing
  the one left, and Shift+Tab goes back; from a table's last cell it appends a
  row, and from an entity's last slot a column. **Ctrl+Enter (Cmd+Enter)
  commits an open text edit and closes the editor** (the `commitTextEdit`
  command).
- **Bold, italic, underline and strikethrough work the same from the keys and
  the buttons.** Ctrl/Cmd+B / I / U / Shift+X act on selected shapes without
  opening the editor, and on the whole text being edited when nothing is
  highlighted. A mixed selection turns all on first, in one undo step.
  Underline and strikethrough toggle independently of each other.
  Ctrl/Cmd+Shift+B / I / U no longer toggle anything, and on a Mac the keys
  take Cmd alone. For hosts they are the commands `toggleBold` /
  `toggleItalic` / `toggleUnderline` / `toggleStrikethrough`.
- **A connector end can attach to a connect point a type declares**, such as an
  `erEntity`'s `col:<index>:left`, through `connect` / `connect_many` /
  `update_connector` / `update_connectors`. An id the object does not offer is
  refused with the ones it does, where it used to be drawn at the center, and
  `diagnoseDoc` warns about an end a document already holds on such an id.
- **`diagnoseDoc` reports a record too short for its rows**, which it used to
  call clean while the bottom rows were drawn past the box.
- **For plugin authors: a type declares the sub-parts of its objects.**
  `ObjectTypeDefinition.partKinds` takes one `ObjectPartKindDefinition` per
  part-id namespace, stating `has` and `delete` (the changed object, plus an
  optional `connectPointRemap` that core applies to the connectors attached to
  it), and optionally `multiPick`,
  `region` / `regions` (a part's box, outlined when picked), `list` (Tab order),
  `range` (what a Shift-click range covers), `textSlotIds` and
  `styleIntentKinds` (what a pick is styled through), and `extend` (what Tab
  past the last slot appends). A pick is stored in `selection.part` as a kind
  and a list of anchor/focus ranges. Core registers `"textSlot"` for every
  type holding text and `vertex` for polylines, polygons and connectors.
  `createTextSlotPartKindDefinition`, `TEXT_SLOT_PART_KIND`,
  `resolveTextSlotIds`, `TEXT_STYLE_INTENT_KINDS`, `collectObjectPartIds`,
  `readActivePartFocusId` and `remapConnectorEnds` (the same remap,
  for a plugin command) are on `@jiscribe/canvas/unstable`.
- **For plugin authors: a plugin may contribute commands** through
  `CanvasPlugin.commands`, narrowed by the host's `config.commands` like the
  built-ins. A command's `label` takes `LocaleMessages` as a stencil's does.
  Commands may share a shortcut when their `canExecute` disagree, contributed
  ones being asked first. A command reports a document edit by returning its
  state through `commitEdit`, and `CommandRegistry.register` throws on a
  duplicate id. `Command` and the state types it is written against are on the
  unstable surface.
- **For plugin authors: selection controls take clicks and layers.** A
  definition lists the gestures it wants in `events` (`"click"`,
  `"doubleClick"`, `"drag"`, `"dragEnd"`), its `handle` may set the part
  selection (see Changed), its context carries the `selectedPart` standing on
  its object, and `layer` (`"belowHandles"` / `"aboveHandles"`) says whether it
  sits under or over the core handles.
- **For plugin authors: menus and sidebars.** A custom ObjectMenu item or
  sidebar row naming a part kind in `pickedPartKinds` stays up while that part
  is picked. `PropertyCommandButton` / `PropertyCommandGrid`,
  `resolveCommandLabel`, `getPlatformShortcuts`, `formatShortcut` and
  `createDefaultPropertyPanel` are on `@jiscribe/canvas/unstable`.
- **For plugin authors: connection anchors and connect points.**
  `connectionAnchors` gives each fixed anchor an `offset` (how far its dot sits
  off the edge) and a `hidden` flag (not offered for new connections; existing
  ones still draw). `ObjectDocDefinition.extraConnectPointIds` states the
  connect point ids a doc offers beyond the built-in four, and
  `listConnectPointIds` (`@jiscribe/doc`) is the list an end is held to.
  `ConnectorState` / `isConnectorState` and the endpoint types
  (`EndpointRef`, `OwnedEndpointRef`, `AnchorSpec`, `isOwnedEndpointRef`) are
  exported, so an edit renumbering a type's connect points can move the
  attached ends with it.
- **For plugin authors: content-sized shapes.** A shape may declare
  `geometry: "point"` (the doc stores the position, the box is measured from
  the content) and states that box as `ObjectDocDefinition.bounds`; a point
  type without one fails its parse-check suite. The mapper parts it is written
  from are exported (`ObjectMapper`, `mapTransformDocToState` /
  `mapTransformStateToDoc`, `collectStyleKeys`, `roundDocCoordinate`,
  `calcPointDocCenter`, `numberOverride`), with `calcFrameCenterFromTopLeft` in
  `@jiscribe/geometry` and `calcWrappedTextBlockSize` in `@jiscribe/doc`.
  A `contentResizer` is told which axes a handle drag writes and which edge it
  holds (`context.resizedAxes`), so such a shape can offer resize handles.
- **For plugin authors: text slots.** `textSlotStyleDefaults.byTextSlot` may be
  a function of the slot id, and `everyTextSlot` covers a slot set that is not
  fixed (`readTextSlotStyleDefaults` in `@jiscribe/doc` resolves them).
  `textEditLineBreaks` keeps a slot to one line. `readTextMeasurementGeneration()`
  (`@jiscribe/doc/unstable`) moves when web fonts change how text measures, for
  a shape caching measurements.
- **For plugin authors: a plugin can offer AI tools for its own shapes.**
  `defineObjectAiTool` (`@jiscribe/canvas-sdk/tools`, from the new
  `@jiscribe/ai-tools-sdk`) declares a tool acting on the one object a call
  names by `id`, held to the type's `validateDoc` before it is written and
  taken back by undo. A plugin exports its tools from a `./tools` entry,
  `@jiscribe/standard-shapes/tools` gathers the shipped ones as
  `standardAiToolPlugins`, and a tool moving connect points declares them in
  `connectPointRemap`. `textSlotStyleSchema` and `canonicalizeFontWeight` are
  the typography vocabulary `set_style` speaks. zod is a peer dependency.
- For plugin authors: `ObjectDocDefinition.diagnoseOverflow` lets a type report
  content its box cannot hold, which `diagnoseDoc` reports as errors;
  `docOps.replaceObject` swaps an object for a new doc of the same id and type,
  refusing what the parser would not keep.

### Changed

- **`add_object` refuses typography a new object has no field for** rather than
  silently dropping it.
- **Moving the pick from the keyboard keeps it in view.** The view pans just
  far enough to show the cell, compartment or slot the arrows or Tab land on;
  the zoom is never changed.
- **Undo and redo no longer jump to the middle of a large shape still on
  screen.** The view stays put on each axis where part of the change is in
  view, and centres only on a change wholly off screen.
- **A picked part is shown by its own box.** With a text slot, a cell, a row or
  a column picked, the box is tinted and outlined in place of the shape's
  selection outline, and the object menu hangs under it. Editing a one-body
  shape's text outlines its text area the same way, and Escape steps out in
  three presses: the editor, the text, the shape.
- **The object menu offers Bold alone for text formatting.** The text-format
  dropdown is gone; italic, underline and strikethrough stay in the sidebar and
  on their keys. `CanvasMessages.menuTextFormat` is removed.
- **A shape's own selection controls are hidden while it is moved or resized**,
  as the connection anchors already were.
- **Moving or rotating a shape no longer redraws its text**: a 300-cell table
  drags about three times faster. An exported SVG is unchanged.
- **A right click selects the shape it lands on before opening the context
  menu**, keeping the selection when the shape is already in it.
- **A shape placed from the toolbar or the shape library lands centered on the
  cursor, whatever its geometry**, a `text` included. What a document holds is
  unchanged.
- **A double click on a multi-slot shape picks the slot it opens**, and one on
  a group child or a member of a multi-selection narrows the selection to that
  shape. The host's `select()` commits what is being typed before moving the
  selection.
- **An AWS frame no longer offers the text vertical-basis switch**, which only
  moved its title band into the middle of the frame.
- **`@jiscribe/ai-tools` builds its declarations through
  `createCanvasToolSet`.** `createCanvasToolDescriptors` is no longer exported;
  read `descriptors` off `createCanvasToolSet(capabilities, aiToolPlugins)` and
  pass the same set to `applyCanvasOp` as its new last argument.
- **For plugin authors, breaking changes to the canvas API:**
  - The selection is one nested value, `selection: { objectIds, part }`. The
    separate text-slot, vertex and connector fields are gone: a slot or vertex
    pick is `selection.part`, and a connector is an id in `objectIds`
    (`getSelectedConnectorId` reads it). `ObjectMenuItemProps` and
    `PropertyPanelItemProps` pass `selection` instead of `selectedIds` /
    `selectedConnectorId`. Hosts are unaffected.
  - `textEditState` carries only the draft; what is edited is the selection's
    `textSlot` part. `reconcileSelection` closes an editor whose slot is gone.
  - `ObjectTypeDefinition.textRegion` is replaced by the `"textSlot"` part
    kind's `region` / `regions` (`createFrameObjectDefinition({ textRegion })`
    still works). `ObjectTextRegionRegistry`,
    `CanvasRegistries.objectTextRegion` and the UML plugin's
    `calcRecordTextRegion` are gone; `calcTextRegion` / `calcTextSlotRegions`
    take the part kind.
  - `ObjectDocDefinition.textSlotStyleDefaults` is
    `{ byTextSlot?, everyTextSlot? }` rather than one map keyed by slot id.
  - `extraStyleProperties` is now `styleEntries`, a `StyleTable` composed over
    the derived entries: a kind declared there replaces the derived one, and an
    entry writing a field the doc cannot hold is refused at registration.
    `declaredFieldEntry` and the core entry helpers are on
    `@jiscribe/canvas/unstable`; `ExtraStylePropertyDescriptor` and
    `StyleValueType` are gone from `@jiscribe/doc`.
  - A row reads the selection's style through `useSelectionStyle(name)`
    (`single` / `mixed` / `none` over the whole selection) and writes it
    through `onStyleIntent(intent, commit)`; `toStyleIntent` turns a name and a
    string into an intent. `getFirstSelectedWithProp` /
    `getFirstSelectedWithStyleGroup` / `getFirstSelectedPropValue` /
    `getSelectedShapeStyle`, `ShapeStyleGroup`, `StylePropertyUpdater` and
    `onPropertyUpdate` are gone. A plugin row now stands for the whole
    selection rather than its first shape.
  - A picked part narrows the menu and the sidebar to the controls its kind's
    `styleIntentKinds` receive, rather than to the text controls alone.
  - A type holding `textVerticalBasis` declares it in
    `features.textVerticalBasis`; one that does not is told so on an AI write
    and has the field dropped on save.
  - `data-part` carries only a part address, `<kind>:<id>` (`textSlotPart(slotId)`
    for a slot), and what a press starts goes in `data-action`
    (`event.targetAction`). `commandPart` / `togglePart` / `setPart` /
    `sliderPart` are renamed `commandAction` / `toggleAction` / `setAction` /
    `sliderAction`, `SelectionControlProps.part` is `action` and
    `SelectionControlEvent.subPart` is `subAction`.
  - `SelectionControlDefinition.handle` returns `{ object?, selection? }`
    instead of the object itself.
  - `createFrameObject` leaves `transform` unset on the props it hands a
    `renderTextOverlay`, and `transform` is optional on
    `FrameTextOverlayProps`, `TextOverlay` and `TextOverlayFrame`.
  - `createPointObjectFactory` takes the measurement as its second argument,
    and `createDoc` reads its `position` as the center for every geometry.
  - Renamed: `ResolvedSelection` → `RequestedSelection`,
    `resolveSlotStyle` → `resolveTextSlotStyle`,
    `TextSlotMeasurement.slotId` / `FrameTextOverlayProps.slotId` →
    `textSlotId`, `TextEditable.editingSlotId` → `editingTextSlotId`.

### Fixed

- **Fitting the view or exporting an image no longer crops a line that runs
  outside the shapes it joins**, when an end sits on a type-declared connect
  point such as a group marker's `tip`.
- **The shape library's search now reaches every icon, not just the ones laid
  out**, so `lambda` or `bicycle` is found; for AWS a term also matches the
  service category. A category may declare `search`
  (`StencilCategorySearch`) to answer from its whole set.
- **A shape whose renderer throws no longer takes the canvas down.** It is drawn
  as nothing and named in a console warning, and every other object stays
  drawn, editable and saved.
- **A group's frame no longer goes stale when a shape inside it is edited by a
  selection control or a plugin's command**, which left typing a size into the
  group scaling its children by the wrong ratio.
- **A style row states what the selection carries, and a style write lands
  where the row said.** A disagreeing selection shows as mixed, and an unset
  value shows as the type draws it.
- **A `text` follows the layout when the group around it is resized**, rather
  than staying at the coordinate it started from.
- **`resize_object` no longer reports success on a `text` it cannot size.** A
  block text's wrap width is set and its corner kept; a height, or any size for
  a point text, is refused with what to change instead. `resize_objects`
  rejects a batch holding such an id.
- **The reported box of a rotated or flipped `text` no longer misses it**, in
  `get_object_bounds` and in alignment, distribution and overlap checks.
- **Resizing or moving a multi-selection inside a group** no longer copies the
  whole drawing once per selected object.
- **A shortcut pressed mid-drag no longer records an edit the canvas then
  throws away.** Document-editing commands are refused until the drag ends;
  the view commands still run.

## [0.11.0] - 2026-09-29

### Security

- **Markdown no longer fetches the images it names.** `![alt](url)` in a
  `markdown` card became an `<img>` that the host requested, which was enough to
  tell the URL's owner that the file had been opened. `@jiscribe/markdown` now
  drops `<img>` when it sanitizes, so the same holds in every host that draws
  the card. Use the `image` shape to draw a picture; its `src` is read from
  beside the document.

### Added

- **Shift snaps the rotation handle to 15° steps.** Without Shift a rotation
  is still rounded to the whole degree and does not snap.
- **Shift keeps a polyline being drawn horizontal or vertical**, whichever way
  the drag has gone further from where it started. Other shapes draw as before.
- **Shift adds to the selection as Ctrl and Cmd do**, and holding any of the
  three while dragging over the background adds what the marquee encloses to
  what was already selected instead of replacing it.
- **A `lucideIcon` can be a connector's endpoint.** The connector meets the
  icon's box rather than the drawing inside it.
- **The floating menu shows a mixed value as mixed.** It used to show the first
  selected object's value, so a red and a blue shape read as red. A colour
  swatch is now split between the colours (up to three), a slider's field is
  left empty, and no button of a set is pressed — the way the property sidebar
  already did.
- **The property sidebar's Canvas section sets the document's `view`**: the
  padding on each side, how the view is framed on open, and whether scrolling
  stops at the content.
- For plugin authors: `features.text: "source"`, for a shape whose body is
  source text it draws itself (as `markdown` now is). Such a body is a plain
  string, never runs, and carries no `fontWeight` / `fontStyle` /
  `textDecoration`; the canvas offers neither the emphasis controls nor
  Ctrl+B / I / U on it. `@jiscribe/doc` exports `TextType`, `textStyleKeysOf`,
  `isSingleBodyText` and `acceptsTextEmphasisStyle` to ask which styling a type
  takes, `OpaqueObjectDoc` for an object of a type the reader does not know,
  `ArrowTypes`, `ConnectPointIds`, `ConnectorRoutings` and `TextLayouts` for
  the values those properties take, and `isSemanticError` /
  `isSemanticWarning`. `@jiscribe/canvas-sdk` exports
  `FRAME_BORDER_HIT_STROKE_WIDTH`, and `@jiscribe/geometry`
  `calcOutlinePointAlongLocalRayForRotatedEllipse` and
  `convertTransformedFrameToEllipse`.

### Changed

- **A property a shape does not have is reported, and dropped on save.** A
  misspelling, or a style a type does not take, used to be read without a word
  and then left out of what the canvas wrote back, so the value sat in the file
  looking as though it had taken effect. The parser now reports it as a warning
  and leaves it out of the document it returns; the document still opens. The
  same goes for a property inside a text run or slot, a polyline's point, a
  connector's endpoint, anchor or label, and at the document root, in `view`
  and in `view.padding`. **For plugin authors**, this makes a type's
  `extraKeys` the list of fields it keeps: a field missing from it is reported
  and dropped.
- **A broken value is refused rather than dropped.** An enum field holding
  something other than a string (`"textAlign": 1`) used to be dropped and the
  document opened without it; a text slot whose id is a plain number (`"0"`)
  used to vanish on load. Both now keep the document from opening, and
  `$schema` and `meta` (with its `name` / `description` / `reference`) are held
  to their types the same way. An enum field holding a string the format does
  not know is still dropped with a warning.
- **Older forms of a field are read and rewritten.** A `markdown` body written
  as styled runs is read as the runs' plain text, and a text written as an
  empty list of runs as no text (an empty string in a slot's row). Each is
  reported as a warning, and the next save writes the current form.
- **`markdown` carries no `fontWeight` / `fontStyle` / `textDecoration`.** Its
  body is Markdown source, so emphasis is written in the syntax (`**bold**`),
  and the card's own typography — `fontSize` / `fontColor` / `fontFamily` and
  the alignment — is the ground the whole body is drawn on. **This is a
  breaking change** to the file format: the JSON schema refuses the three keys,
  the parser reports them as unknown properties and drops them on save.
  Overflow diagnosis no longer measures a `markdown` card, since its body is not
  laid out by the shared typesetting it measures; it names the cards it left
  unchecked in one warning instead, so the silence is not read as a fit.
- **`jiscribe validate` checks with the canvas parser alone.** It no longer runs
  the JSON schema: the parser, the thing that opens the file, reports
  everything the schema did, so a finding is no longer reported twice in two
  spellings, and every `path` in `--json` output is the parser's
  (`root[3].width` rather than `/root/3/width`). An unknown property, an unknown
  enum value and an object of a type this build does not ship are now
  warnings, and a file carrying only warnings passes with exit code 0;
  `render` and `preview` draw such a file instead of refusing it. `text: []`
  is no longer refused (see above).
- **Undo, redo and reverting show what they changed.** When the change was
  off screen the view used to stay where it was, so nothing seemed to happen.
  The view now pans just far enough to show the objects the step changed, or
  where removed ones were, and centres on them when they do not fit. The zoom
  is never changed, the view never pans past where scrolling stops, and the
  camera is still not part of the history.
- **Pasting lands where you are looking.** A paste whose usual place, beside the
  original, is off screen goes to the middle of the view; pasting again while
  the copy is still selected steps on from it, as Duplicate does.
- **Stacking order and the aspect-ratio lock left the floating menu.** Both are
  in the property sidebar (the lock now also for a multi-selection and a
  group), and stacking order stays on the context menu and Ctrl/Cmd+`[` `]`.
- **An unlocked aspect ratio is no longer written.** Once a shape's lock had
  been turned off, every save wrote `"lockAspectRatio": false`, although false
  is the default; it is now left out, as an upright `rotation` and an unset
  flip already were.
- **For plugin authors**, three breaking changes to the canvas API:
  - The menu item `{ type: "fontStyle" }` is split into `{ type: "font" }`
    (family, size, colour) and `{ type: "textFormat" }` (bold, italic,
    underline, strikethrough); `"aspectRatio"` and `"stackOrder"` are no longer
    `BuiltinItemKey`s.
  - A `SemanticDiagnostic` must carry `severity` (`"error"` or `"warning"`),
    including those a type's own validator returns; there is no default.
  - `CanvasThumbnail` is removed. Render a `<Canvas>` and export it with
    `region: "viewport"` instead.

### Fixed

- **A polyline's or polygon's vertex no longer snaps to its own outline.**
  Dragging a vertex (or one just inserted) pulled it onto the edges and centre
  of the shape's box as it was when the drag began. Other shapes now snap to a
  polyline's or polygon's vertices and centre instead of its box edges, and a
  vertex being dragged snaps to the other vertices of its own shape but not to
  its centre.
- **Styling text from the property sidebar keeps the text being edited.** A
  press on a sidebar control took the focus off an open text editor, so the
  caret and the highlighted stretch disappeared and what was typed next went
  nowhere. The sidebar now keeps the focus on the editor as the floating menu
  does, and hands it back once a typed field such as the font size is done.
- **An object of a type this build does not know survives an edit.** A shape
  from a plugin the host lacks, or from a newer version, was dropped on load, so
  the next save removed it from the file. It is now kept as written, in its
  place among its siblings, and written back unchanged; the canvas does not draw
  it, and keeps a connector attached to it the same way. Validation reports it
  as a warning that the object is kept but not drawn.
- **A connector attaches to the inside of a `container` or `awsGroup`.** Both
  let clicks through their interior so the shapes inside stay selectable, and
  that also hid the interior from connector targeting, so their centre anchor
  could not be reached.
- **A connector on an ellipse's edge sits on its outline.** An edge anchor or
  connect point on an ellipse was placed on its bounding box; it now lands on
  the arc, as the centre anchor already did.
- **A `container`'s border is easier to grab.** Its hit area was the painted
  stroke, 1px at the default width and thinner zoomed out; it is now a 12-unit
  strip across the border, as `awsGroup` has.
- **Ctrl+wheel over the toolbar or a sidebar no longer zooms the page.** A
  trackpad pinch there did the same, Ctrl or not.
- **Editing text that overflows a fixed-size shape keeps the caret in view.**
  When editing began, and after a paste, the view moved to where the caret
  would be if the text were not clipped.
- A value inside `meta` whose key shares its name with an enum field
  (`meta.textAlign`, `meta.routing`) is no longer dropped as an unknown enum
  value; `meta`'s own contents are the host's.
- A slider label in the floating menu no longer wraps onto two lines.

## [0.10.0] - 2026-09-15

### Added

- **A property sidebar.** Layout, fill, line, arrows, text, arrange and meta,
  in collapsible sections that follow what is selected. A multi-selection shows
  only the rows every object has, and a row whose values disagree reads
  **Mixed**.
- **A shape library.** Every drawable shape in one searchable list: basic,
  flowchart, UML, containers, general, annotation, Lucide icons, AWS and AWS
  groups.
- **AWS Architecture Icons.** `awsIcon` draws any of 781 icons by name, with
  short names and aliases resolving and an unresolvable name coming back with
  suggestions; `awsGroup` draws the 19 boundary frames — VPC, subnet,
  availability zone, account — that they sit inside. They ship as
  `plugins/aws-shapes`, the ninth shipped plugin.
- **The canvas follows the editor's light and dark themes**, which is what lets
  each AWS icon pick its own rendition.
- **`image` draws a picture file** from beside the document. The bytes are not
  embedded, so the picture travels with the `.jis`; exports inline it so what
  you export still stands alone.
- **`fillOpacity` and `strokeOpacity`** dim a fill and an outline
  independently. The shape set is now **54 drawable types**.
- **A Claude Code plugin** (`apps/claude-plugin`): the MCP server and a drawing
  skill generated from the shape set, installable with
  `/plugin marketplace add gznnk/jiscribe`.

### Changed

- **The toolbar keeps six shapes** — rectangle, ellipse, polygon, polyline,
  text and sticky note; everything else is in the shape library.
- **The three text switches moved to the property sidebar** — auto height,
  fixed-width wrapping and the vertical basis — out of the floating menu.

### Fixed

- **Text no longer reflows shortly after a document opens.** The canvas asks
  for exactly the characters the document draws and holds the shapes back until
  those faces are ready, so the first frame you see is already measured in the
  face it is drawn in.
- Thirteen further fixes, among them paste inside a shape's text in VSCode, the
  canvas reacting to its own saves, an edit issued while the previous one was
  still being written, and a syntax error tearing the canvas down and losing
  where you were looking. The extension's
  [changelog](apps/vscode-extension/CHANGELOG.md#0100---2026-09-15) has the full
  list.

## [0.9.0] - 2026-09-03

### Added

- **Text sizes itself.** **Fit height to text** drops `height` from the
  document and derives it from the content; a `text` shape can be pinned to a
  width and wrapped; **Fit text to the full height** lines a row of differently
  shaped boxes up on the same baseline.
- **Fonts are bundled.** Sans, serif, monospace and handwriting, each at 400 /
  500 / 600 / 700 upright, with Japanese split by unicode-range so a document
  fetches only the ranges it draws.
- **`lucideIcon`** draws any of Lucide's 1767 icons by name, from a new Icon
  flyout and a searchable grid. The shape set is now 51 drawable types.
- **A document can declare how it wants to be opened** — a `view` object
  carrying padding, the fit on open, and whether panning is fenced to the
  content.
- **`apps/cli`** — `validate`, `diagnose`, `measure`, `render`, and a one-file
  `preview`.
- **`apps/mcp`** — an MCP server over the tool set, with a local canvas viewer
  that people can edit in while the AI works on the same file.
- **`packages/doc`** — the headless document layer (model, plugin contract,
  parser, ops, text metrics, `.jis.png` / `.jis.svg` I/O), split out of canvas.
- **`packages/ai-tools`** — the canvas operations an AI can call, declaration
  and application kept apart from any transport.
- **`packages/standard-shapes`** / **`packages/doc-tools`** — the shipped shape
  set bundled once for every host, and validate / measure / diagnose over it.

### Changed

- **Existing documents can look different.** Text is now drawn and measured in
  the bundled faces rather than whatever the viewer had installed, which changes
  glyphs, line heights, and anything sized from its content.
- **A new canvas is just an empty file.** Create one any way you already create
  files and open it.
- An open `.jis.png` / `.jis.svg` now follows edits made to the file from
  outside.

### Removed

- The **New Jiscribe Canvas** command.

### Fixed

- Nineteen fixes, among them a shape that could vanish after a reload, a
  `record` losing a compartment's text, exported text overflowing its width,
  and the camera moving on undo. The extension's
  [changelog](apps/vscode-extension/CHANGELOG.md#090---2026-09-03) has the full
  list.

## [0.8.0] - 2026-08-16

The first release in this repository.

### Added

- **Styled runs of text.** Any stretch of a shape's text can be bold, italic,
  underlined, struck through, coloured or resized on its own, and it is edited
  on a surface that draws what it will look like.
- **A frameless `text` shape.**
- **UML Package and UML Component**, bringing the shape set to 50 drawable
  types across seven shipped plugins (flowchart, UML, container, general,
  annotation, sticky, markdown).
- **Panning with the middle or right button carries momentum.**
- `.jis` / `.jiscribe` files open from the OS shell.

### Changed

- **The engine is MIT licensed.** It shipped under a custom EULA before.

### Fixed

- Thirteen fixes, among them a `record` whose text was shared with every other
  `record`, labels measured at one size and drawn at another, and geometry
  written to file as `83.43334999999999`. The extension's
  [changelog](apps/vscode-extension/CHANGELOG.md#080---2026-08-16) has the full
  list.

Earlier versions were released before this repository was public and are not
recorded here.

[Unreleased]: https://github.com/gznnk/jiscribe/compare/v0.13.0...HEAD
[0.13.0]: https://github.com/gznnk/jiscribe/compare/v0.12.2...v0.13.0
[0.12.2]: https://github.com/gznnk/jiscribe/compare/v0.12.1...v0.12.2
[0.12.1]: https://github.com/gznnk/jiscribe/compare/v0.12.0...v0.12.1
[0.12.0]: https://github.com/gznnk/jiscribe/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/gznnk/jiscribe/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/gznnk/jiscribe/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/gznnk/jiscribe/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/gznnk/jiscribe/releases/tag/v0.8.0

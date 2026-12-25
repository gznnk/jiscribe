# Changelog

All notable changes to the Jiscribe extension are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **A file holding a document of text is checked as you write it.** Its `root`
  is one `page` of paragraphs instead of a drawing: the JSON schema completes
  and checks what each may hold, and a page that is not alone in the file is
  marked, naming the objects to remove by id. The editor shows
  such a file as a page of text to write on. A paragraph's kind is picked from a
  list at the top or typed as a symbol and a space at the start of a line (`#`,
  `-`, `1.`, `>`, ` ``` `), Tab and Shift+Tab move a list item in and out, and a
  menu over the selected text styles it, as the canvas's own keys do; the help
  button lists the keys. Undo takes back a stretch of typing
  at a time, a pause ending one, and the first letter typed into a saved file by
  itself. In a
  `.jis.png` / `.jis.svg` such a document can be read but not edited, since it
  cannot be drawn as a picture yet; a notice says so.
- **Part of a text can carry a link, a highlight or inline code.** Write
  `link`, `highlight` or `code` on a run of a text in the file; the JSON schema
  completes and checks them. A link that is not an absolute `http:`, `https:` or
  `mailto:` URL is marked in the file and ignored, and the file still opens. The
  editor draws them, keeps them while you edit the text, and exports them;
  pressing a link there selects the shape it is in and opens nothing, and in
  preview a click on it opens it. Add and remove them from the floating menu, the
  properties sidebar or the keyboard, on the characters you select or on the whole
  text of the selected shapes: Ctrl/Cmd+K for a link, Ctrl/Cmd+Shift+H for a
  highlight, Ctrl/Cmd+E for inline code. With the caret in a link, Ctrl/Cmd+K
  edits that link.
- **A diagram in a git diff opens view-only.** The sides of a diff (and the
  other read-only views of source control and GitLens) are snapshots, not the
  file, yet opened in the full editor; they now open as a preview you can pan
  and zoom, with no toolbar or menus. Files in your workspace, including
  virtual workspaces, open for editing as before.
- **A Canvas in the shape library's Basic section.** It places an empty frame
  holding a drawing of its own; double-click the frame to draw inside it.
- **The canvas says so before an edit loses something of the file.** A file holding
  what this version cannot read (an unknown property, say) opened without a word on
  the canvas, and the first edit dropped it. A notice at the bottom centre now gives
  the number of such items, with each under **Show details**, until you close it;
  `.jis.png` and `.jis.svg` files have it too.

### Changed

- **A shape that cannot be drawn is marked instead of vanishing.** A dashed frame
  with a ⚠ stands in its place, in the editor and in an exported image, and can be
  selected, moved and deleted as the shape itself. A notice at the bottom centre
  gives the number of such shapes, with the type, id and reason of each under
  **Show details**.
- **A failed copy or image export is reported at the bottom centre, for 6
  seconds.** It used to be a red box at the bottom right that went away after 4.

### Fixed

- **An edit made on the canvas while the file is being saved is no longer
  dropped when VS Code tidies the file up.** A final newline added on save
  (`files.insertFinalNewline`) or a formatter counted as a change made outside
  the canvas: an edit made at that moment was refused with a warning, or failed
  to save. A change of the layout alone now leaves the canvas as it is, and the
  edit is written on top of it.
- **Selecting a shape that cannot be drawn, or editing its text, no longer takes
  the canvas down.**
- **Enter presses the focused button around a selected shape.** With a shape
  holding text selected, Enter on a dropdown of the properties sidebar, a button
  of the export or shortcut dialog, or the shape library's "Show all" opened the
  shape's text for editing instead.
- **An image whose file is not a picture draws its placeholder.** An image
  naming a file that was there but could not be decoded (text saved as `.png`,
  an SVG named `.png`, an empty file) drew nothing at all, where a missing file
  draws the placeholder box; it now draws the placeholder too, in the editor and
  in an exported image.

## [0.13.0] - 2026-12-08

### Security

- **The bundled DOMPurify is now 3.5.1.** The advisories fixed there concern
  an option the editor does not use, so no drawing was exposed; the bump keeps
  the shipped version off the advisory list.

### Added

- **Auto layout, and redrawing the lines alone.** The new **Tidy up** section of
  the properties sidebar (**Downward** / **Rightward**) arranges the shapes as
  a layered graph: the lines decide the layers, crossings
  are cut, and each line is re-attached to the sides that face each other with
  a right-angled route around what lies between. With a selection, the selected
  shapes are arranged as one graph; with nothing selected, each part of the
  drawing joined by lines is arranged in place. **Lines only › Redraw** in the
  sidebar reroutes the lines
  without moving any shape. Each run is one undo step. The
  shapes that draw their text below the box (actor, server, package, envelope,
  queue, gear, lock, extract, cross, and the AWS, Azure and Google Cloud icons)
  are arranged with that label as part of them, so it stays inside the boundary
  around it and clear of its neighbours and of other lines. A line leaving or
  entering through its own shape's label is moved just behind that shape, in the
  same undo step, so the label reads over it.

- **A label background color for the pictograms, the icons and the flowchart
  markers.** The shapes that draw their text below the box (actor, server,
  package, envelope, queue, gear, lock, extract, cross, and the AWS, Azure and
  Google Cloud icons) offer **Label background color** in the floating menu and
  a **Label** section in the properties sidebar, while their label has text. A
  selection of several of them shows every color it holds.
- **Azure Architecture Icons.** The shape library gains an **Azure** section:
  54 of the icons an Azure diagram reaches for, each labelled with the
  product's official name when placed, and **Show all ›** for all 637 in one
  section per Azure category — the Azure Architecture Icons and Microsoft Entra
  ID from the Entra icon package. A `.jis` file names one with `azureIcon` and
  its `icon` (`virtual-machine`, or a short name such as `vm`, `aks` or
  `entra`). The icons are Microsoft's, shipped unmodified under Microsoft's icon terms
  (THIRD-PARTY-NOTICES.txt).
- **Google Cloud product icons.** The shape library gains a **Google Cloud**
  section: 42 of the 45 icons, each labelled with Google's official name when
  placed, and **Show all ›** for all of them in 10 sections. Google draws its
  core products with icons of their own and every other product with its
  category's icon, so a `.jis` file names one with `gcpIcon` and its `icon` as
  either (`compute-engine`, `networking`) or as any product's name, which draws
  its category's icon (`pubsub`, `vpc`, `iam`). The icons are Google's, shipped
  unmodified with attribution; Google publishes them with no license attached
  (THIRD-PARTY-NOTICES.txt).
- **Clock, Lightning and Bot shapes.** The General section of the shape
  library gains a clock (schedulers, cron jobs, timers), a lightning bolt
  (events, triggers, webhooks) and a robot head (AI agents and bots). Like the
  gear and the lock, each draws its label below it.

- **Rounded connector corners.** The routing menu and the properties sidebar's
  routing row offer **Orthogonal, rounded** and **Straight, rounded**: the same
  line with its corners rounded. A self-loop now shows the menu too, offering the
  two right-angled shapes.

- **Curved connectors.** The routing menu and the properties sidebar's routing
  row offer **Curved**: a smooth curve through the line's vertices.

### Changed

- **A file holding an empty group or a group of one member opens.** The canvas
  drops the empty group and dissolves the group of one, its member taking its
  place, and the next save writes the file without them. A file with an empty
  group used to be refused as broken.
- **The label below those shapes hides what lies under it.** It is painted on
  the page's color by default, or on the fill of the container or AWS group it
  sits in, so a connector running under an icon's label no longer shows through
  it, in exported images too. A connector's label sitting in a filled container
  or AWS group takes its fill the same way. Pick a transparent label
  background color to see through it again. A vertical text alignment saved on
  one of them is dropped when the file opens, having never moved the label.
- **The Icon and AWS sections of the shape library can show every icon.**
  **Show all ›** under either section opens all of it: the AWS icons in one
  section per AWS category, Compute first, and the Lucide icons in one section
  per Lucide category, Accounts & access first (an icon in several categories
  shows in each), with a search over that set alone and a back button to the
  library. Both sections now fill whole rows of six: the icon flyout and section
  add `bot`, `smartphone`, `send` and `x` (24 icons), and the AWS palette adds
  EBS `Volume` and `IAM Role` (102 icons).
- **The editor's shape presets moved to a bar down the canvas's left edge.**
  The canvas starts collapsed: the top bar splits into two pills at the
  canvas's top corners along the same sides — top-left, undo / redo;
  top-right, the zoom controls and, at the far right, one switch for both
  sidebars — and the shape bar, centred top to bottom under the top-left pill,
  and the floating menu show. There is no help button then (`?` still opens
  the shortcut help). The switch expands it: the
  full bar is back with a toggle for each sidebar just before the switch, the
  sidebars that were open last time open again (both, the first time), and
  the shape bar and the floating menu are hidden, the sidebars holding the
  shapes and the properties instead. Closing both sidebars keeps it expanded; only the switch collapses
  it again. The shape bar's "Other shapes" button opens every shape, with a
  search, in a panel beside the bar running down the canvas.
  The editor remembers which of the two forms it was in, and which sidebars
  were open, across a tab hidden and shown again.
- **An exported PNG draws a markdown card's body as rendered** — headings,
  lists, tables, code and math — rather than as plain text; the exported SVG
  still holds plain text. The editor's Content-Security-Policy adds `data:` to
  `img-src` for it: the PNG export of a drawing with a markdown card loads
  its image from a data URL, which reaches no network. The editor cannot embed its fonts in the PNG, so the
  card's body is set in a fallback face there and may wrap at other places
  than on the canvas.

### Removed

- **A placed icon no longer offers to change its icon.** The floating menu's
  icon picker and the properties sidebar's Icon section are gone for AWS and
  Lucide icons; place the icon you want from the shape library instead. The
  icon a file names can still be changed by editing the file.
- The floating menu's **…** button. Open the properties sidebar from the top
  bar instead.

### Fixed

- **Picking the text colour a shape already has no longer throws redo away.**
  The shape and line colour pickers stopped doing this in 0.10.0; the font
  colour pickers (the floating menu's, the connector label's and the
  sidebar's) still wrote every time, marking the document dirty and emptying
  the redo stack for a pick that changed nothing. A pick of the colour the
  text is drawn with — on the whole shape, or on the stretch selected while
  editing — now changes nothing and records nothing. Picking it for a shape
  whose text has a word in another colour is still an edit, as before: the
  word takes the shape's colour.

## [0.12.2] - 2026-10-25

### Security

- **The markup of an `svg` object can no longer restyle the page or make the
  browser fetch a URL.** `<style>` and `<a>` are dropped from it, and so is
  every external reference — an `href` that is not a `#fragment`, or a `url()`
  or `image-set()` that loads something — so a shape in a file you opened can
  neither restyle the editor around it nor have it fetch a URL of the file
  author's choosing. A `data:` image stays. Markup styled through `class` rules
  loses those styles; export it with presentation attributes or inline `style`
  instead.
- **A crafted `.jis.svg` can no longer freeze the extension host.** Locating
  the embedded source took time quadratic in the file's size when it held open
  tags without close tags, and the image editor does that on open, on every
  change on disk and on save; the scan is now linear. A character reference
  past U+10FFFF in the embedded source no longer keeps the editor from opening.
- **An object whose `id` is `__proto__` is rejected when the file is
  read**, instead of opening as a document whose first edit fails and that can
  no longer be saved.
- **markdown-it 15.0.3** replaces 15.0.2 in the bundle (GHSA-gfr2-rv44-r23c; see
  the engine changelog).

### Added

- **A drawing can carry a name and a description.** The properties sidebar's
  Canvas section edits them, they are saved as the root's `meta`, and an SVG
  export opens with them as `<title>` and `<desc>`.
- **The Export dialog can export only the selected shapes.** A "Scope" row
  chooses between the whole drawing and the selection; the selection is
  exported on its own, with the connectors whose attached ends are all on the
  selected shapes, and the embedded source holds just those shapes. The scope
  starts at the selection whenever something is selected.
- **The AWS icon and the Lucide icon can be changed from the property
  sidebar**, through the same picker the object menu opens.
- **The property sidebar can group and ungroup**, from the end of its Arrange
  section.

### Changed

- **Text too small to read is not drawn.** Text that would show below 4 px at
  the current zoom is hidden until you zoom in. Exported images still hold
  every text.
- **Dragging, undo and redo are faster on large drawings.** Dragging a
  selection of a few thousand shapes takes about half as long per frame, and
  undo, redo and a change made to the file outside the editor redraw only what
  changed.
- **Swapping an AWS icon from the menu carries its label along**, while the
  label is still the one the old icon came with.

### Fixed

- **An orthogonal connector no longer hugs one shape's margin when a route
  centred between the shapes is just as good**, and no longer changes course
  between the editor and the reopened file.
- **Opening a text edit while a drawing tool is armed disarms the tool**, so
  the next drag no longer draws a shape.
- **The frame around a multi-selection follows the connectors as they are
  drawn**, and no longer shrinks on the first frame of a resize.
- **Drag, wheel and inertial scrolling show up one frame sooner.**
- **An exported image no longer gets a background rect for a background that
  paints nothing**, such as `rgba(255, 255, 255, 0)` or `#ffffff00`.
- **A connector label whose background or border color has no blue keeps its
  box in an exported image.** An opaque color such as `rgb(255, 255, 0)` was
  taken for transparent.

## [0.12.1] - 2026-10-20

### Security

- **The bundled DOMPurify is now 3.4.16.** The advisories fixed there concern
  options and hooks the editor does not use, so no drawing was exposed; the
  bump keeps the shipped version off the advisory list.

### Changed

- **The selection outline is drawn over the grips of a table and an ER
  entity.** The row, column and corner grips of a table and the column and lane
  grips of an `erEntity` covered the outer half of the outline where they abut
  the shape; the outline now runs unbroken over them.

### Fixed

- **Dragging a table out of the shape library shows its ghost on an empty
  canvas.** The ghost was never drawn while nothing on the canvas gave it a
  snap guide.

## [0.12.0] - 2026-10-19

Two new shapes: a `table` you fill in cell by cell, and an `erEntity` for ER
diagrams, its relationship lines attached to the columns they join. Both, and a
UML record's compartments, are picked and edited part by part — Tab carries an
open text edit on to the next cell, and Ctrl+Enter (Cmd+Enter) closes it. Bold,
italic, underline and strikethrough now act alike from the keys and the
buttons. The shape set is now 56 drawable types.

### Security

- **A long `markdown` card no longer stalls the editor.** The Markdown renderer
  linkifies URLs, and markdown-it 15.0.0 spent quadratic time doing it, so a
  few hundred KB of text in a file you opened could freeze the canvas for tens
  of seconds. The bundled markdown-it is now 15.0.2.

### Added

#### Shapes

- **A `table`.** A grid of cells, in the shape library's **Basic** section. Each
  cell is a text of its own, with the same formatting and in-place editing as
  any other shape's text, and may carry a fill over the table's background. The
  table stores no box: its width is its columns summed and its height its rows,
  each row growing to fit its text. Rows and columns are picked, inserted and
  deleted from lettered and numbered headings, as in a spreadsheet. Cells are
  picked by clicking, Shift-clicking a block or Ctrl/Cmd-clicking, or with the
  arrows and Shift+arrows, and the corner where the headings meet selects every cell.
  Column and row boundaries, the right and bottom edges and the transform frame
  resize it.
- **An `erEntity` for ER diagrams (IE notation)**, in a new **ER** section of
  the shape library. An entity is a title band over its columns, each a key, a
  name and a type drawn in lanes of their own; its width is the three lanes
  summed and its height follows the columns. Columns are picked, inserted and
  deleted, and the lanes picked and resized, as a table's rows and columns are.
  Each column offers a connect point on its left and right, so a relationship
  line runs from a foreign key to the primary key it references and stays on
  its column when columns are inserted or deleted above it. The key, name and
  type hold one line each.
- The shape set is now **56 drawable types**.

#### Editing

- **A UML record's compartments are picked as a table's cells are**:
  Shift-click picks a run, Ctrl/Cmd-click adds or removes one, ↑ / ↓ move the
  pick and Shift+↑ / Shift+↓ widen it. A style change lands on every picked
  compartment.
- **Tab moves an open text edit on to the next cell, compartment or slot**,
  committing the one left, and Shift+Tab goes back. From a table's last cell it
  appends a row, and from an entity's last slot a column.
- **Ctrl+Enter (Cmd+Enter) commits an open text edit and closes the editor.**
- **Bold, italic, underline and strikethrough work the same from the keys and
  the buttons.** Ctrl/Cmd+B / I / U / Shift+X act on the selected shapes
  without opening the editor, and on the whole text being edited when nothing
  in it is highlighted. A selection that disagrees turns the style on for all
  of it first, in one undo step. Underline and strikethrough toggle
  independently of each other. Ctrl/Cmd+Shift+B / I / U no longer toggle
  anything, and on a Mac the keys take Cmd alone.

### Changed

- **A picked part is shown by its own box.** With a text slot, a cell, a row or
  a column picked, that box is tinted and outlined in place of the shape's
  selection outline, and the object menu hangs under it. Editing a shape's
  single text outlines its text area the same way, and Escape steps out in
  three presses: the editor, the text, the shape.
- **The object menu offers Bold alone for text formatting.** The text-format
  dropdown is gone; italic, underline and strikethrough stay in the sidebar and
  on their keys.
- **Moving the pick from the keyboard keeps it in view.** The view pans just
  far enough to show the cell, compartment or slot the arrows or Tab land on;
  the zoom is never changed.
- **Undo and redo no longer jump to the middle of a large shape still on
  screen.** The view stays put on each axis where part of the change is in
  view, and centres only on a change wholly off screen.
- **A right click selects the shape it lands on before opening the context
  menu**, keeping the selection when the shape is already in it.
- **A shape placed from the toolbar or the shape library lands centered on the
  cursor**, a `text` included. What the file holds is unchanged.
- **A double click on a shape with several texts picks the one it opens**, and
  one on a shape inside a group or a multi-selection narrows the selection to
  that shape.
- **A shape's own on-canvas controls are hidden while it is moved or resized**,
  as the connection anchors already were.
- **An AWS group frame no longer offers the Text box row**, which only moved
  its title band into the middle of the frame.
- **`Set up AI` writes a guide that covers tables and ER entities.**

### Fixed

- **Zoom to Fit and image export no longer crop a line that runs outside the
  shapes it joins**, when an end sits on a connect point a shape declares, such
  as a group marker's tip.
- **The shape library's search reaches every icon, not just the ones laid
  out**, so `lambda` or `bicycle` is found; for AWS a term also matches the
  service category.
- **A shape that fails to draw no longer takes the canvas down.** It is drawn as
  nothing, and every other shape stays drawn, editable and saved.
- **A group's frame no longer goes stale when a shape inside it is edited from
  its own on-canvas controls**, which left typing a size into the group scaling
  its children by the wrong ratio.
- **A sidebar row states what the selection carries, and a change lands where
  the row said.** A selection that disagrees shows as **Mixed**, and an unset
  value shows as the shape draws it.
- **A `text` follows the layout when the group around it is resized**, rather
  than staying where it started.
- **A shortcut pressed mid-drag no longer records an edit the canvas then
  throws away.** Shortcuts that edit the document are refused until the drag
  ends; the view shortcuts still run.

### Performance

- **Moving or rotating a shape no longer redraws its text**: a 300-cell table
  drags about three times faster. An exported image is unchanged.
- **Resizing or moving several shapes inside a group** no longer copies the
  whole drawing once per selected shape.

## [0.11.0] - 2026-09-29

### Security

- **The editor no longer fetches anything a document names.** The Webview's
  Content-Security-Policy allowed images from any `https:` URL, so a Markdown
  block reading `![](https://…)` in a file you opened would make VS Code request
  that URL — enough to tell its owner the file was opened, and when, and from
  where. The policy now allows only the extension's own bundle and the blob the
  PNG export rasterizes through, and Markdown images are dropped by the
  renderer itself so the same holds everywhere the engine draws them. Use the
  `image` shape to draw a picture; its `src` is read from beside the document.
- **The Webview can read only the extension's bundle.** Its local resource
  roots were VS Code's default — every workspace folder — while it needs
  nothing outside the extension's `dist/`. Document images already travel over
  the message channel and are unaffected.
- **Messages from the Webview are checked before they are acted on.** A
  malformed one is logged and dropped instead of reaching the file handlers.
- **A save answers only the editor that asked.** The image editor's pending
  render requests are now kept per panel, so one document's Webview cannot
  supply the bytes another document is saving.
- **Set up AI asks before replacing a file it did not write.** A file at one of
  its destinations that does not start with its generated-file notice is yours;
  the command now lists such files and offers to overwrite or skip them rather
  than replacing them silently. It also refuses to write through a symbolic
  link, so a repository cannot point `.jiscribe/` or `.claude/skills/jiscribe/`
  outside the workspace and have the command write there.
- The CSP nonce is drawn from the cryptographic random source.

### Changed

- **BREAKING (file format)**: a `markdown` card no longer carries `fontWeight` /
  `fontStyle` / `textDecoration`. Its body is Markdown source, so emphasis is
  written in the syntax (`**bold**`), and the card's own typography (`fontSize`
  / `fontColor` / `fontFamily`, and the alignment) is the ground the whole
  document is drawn on. Delete the three keys from a file that still has them —
  schema validation reports them, and the editor no longer offers bold, italic
  or the decoration lines on a markdown card. A `text` written as an array of
  runs, which an older editor could leave behind when part of a body was styled,
  still opens: the editor reads the runs as their plain text, says so in the
  Problems view, and writes that plain string the next time the file is saved.
- **A broken value keeps the document from opening instead of being dropped.**
  An enum field holding something other than a string (`"textAlign": 1`) used
  to be dropped and the document opened without it; a text slot whose id is a
  plain number (`"0"`) used to vanish on load. Both are now errors in the
  Problems view, beside what the schema already said. `$schema` and `meta` are
  held to their types the same way.

### Fixed

- **A canvas edit no longer overwrites a text edit made while it was on its
  way.** Each document sent to the canvas now carries the document's version,
  and each commit returns the version it was built on; a commit built before an
  external change the canvas has already been shown is dropped instead of
  replacing that change, and a message says so, since that canvas edit is the
  one that is lost. The window was widened by the commit scheduler, which
  delays a burst of edits into one commit.
- **A hidden-tab save no longer rewrites the file while you have unsaved
  edits.** The repair that re-renders a stale image once the tab is visible
  again now waits until the document is clean, so pressing Undo after such a
  save cannot put the undone state on disk behind a "saved" tab.
- **An external change back to a previously saved image is picked up.** The
  editor remembered the bytes of its last write for good, so a file restored to
  exactly those bytes (a `git stash pop`, say) was mistaken for its own echo and
  ignored; the next save then overwrote it. The record is now consumed by the
  echo it exists for and cleared when the disk is adopted.
- **The Problems panel follows edits.** Diagnostics were refreshed only on open
  and save, so a file rewritten by an AI agent, or edited in a text editor
  beside the canvas, kept stale entries until the next save. They now refresh
  shortly after every change. The read-only side of a git diff is no longer
  validated.

## [0.10.0] - 2026-09-15

The editor grew two sidebars. Everything a shape can be is now in one panel on
the right — including the three text switches that used to hide in the floating
menu — and every shape you can draw is in a searchable list on the left, which
leaves the toolbar carrying six. Behind them: AWS Architecture Icons, 781 of
them with the boundary frames to arrange them in, an `image` shape that draws a
picture file from beside the document, and opacity you can set on a fill and a
stroke separately. The shape set is now 54 drawable types. Text no longer
reflows shortly after a document opens, paste works while you are editing text,
and a syntax error in the JSON no longer tears the canvas down and loses where
you were looking.

### Added

#### Editing

- **A property sidebar.** It docks at the right edge and carries what the
  floating object menu carried, in collapsible sections: **Canvas**, **Layout**,
  **Fill**, **Line**, **Border**, **Arrows**, **Text**, **Label**, **Label
  border**, **Arrange** and **Meta**, shown according to what is selected. Open
  it from the toolbar's rightmost button (**Properties**) or from the **…** at
  the end of the object menu; close it from its own **Close**. While it is open
  the floating menu is not drawn at all, since the sidebar states everything it
  did. With nothing selected it offers **Canvas** and its **Background**. With
  several objects selected it shows only the rows every one of them has, and a
  row whose values disagree reads **Mixed**. There is no keyboard shortcut.
- **An object can be given a name and a description.** The **Meta** section
  writes `meta.name` and `meta.description` on a single shape or connector.
- **A connector's route and label are editable from the sidebar.** A
  **Routing** row (**Orthogonal** / **Straight**), a **Reset Route** button at
  the end of **Line**, and **Label** and **Label border** sections once the
  connector carries label text. The **Arrows** section is now a single row —
  start head, a **Swap arrows** button, end head — instead of two.
- **A shape library.** A searchable list of every shape the editor can draw,
  docked at the left edge under the toolbar's leftmost toggle: basic,
  flowchart, UML, container, general, annotation, Lucide icons, **AWS** and
  **AWS Groups**. Click to draw or drag to place, exactly as from the toolbar.
  Typing in **Search shapes** flattens the sections into one list of matches
  (**No matching shapes** when there are none). Opening the library does not
  move the drawing — the canvas compensates for the width it takes.
- **A container's header height is editable as a number.** A **Header** row in
  **Layout**, holding the same value as dragging the header's handle.
- **Number fields repeat while a spin button is held.** The first step lands
  immediately, then repeats after 350 ms every 70 ms. One hold is one undo step.
- **Zoom to Fit**, in the toolbar's view section, on Ctrl/Cmd+0.
- **The sidebars remember how you left them.** Which ones are open and which
  sections are collapsed are stored beside the camera, so hiding a tab and
  coming back finds the panel as you left it. A file you open for the first time
  starts with both sidebars closed and every section expanded.

#### Shapes

- **AWS Architecture Icons.** `awsIcon` draws any of 781 icons from the AWS
  asset set by name, layer-prefixed — `service/aws-lambda`,
  `resource/amazon-ec2/instance`, `general/user` — with short names and aliases
  (`lambda`, `s3`, `alb`, `igw`) resolving to the full one, and a name that
  cannot be resolved coming back with suggestions rather than an empty box. The
  shape library's **AWS** section carries 100 common services for clicking
  straight onto the canvas, each arriving with its own label as text, and the
  object menu opens a searchable picker (**AWS Icon**) over all 781, filtered by
  **All** / **Service** / **Resource** / **General** / **Group** and by
  category. The icon keeps its aspect ratio, hangs its label below the box, and
  takes no `fill` or `stroke` — AWS does not permit recolouring the artwork.
- **`awsGroup` draws the boundary frames** the icons sit inside — 19 kinds,
  from `aws-cloud` and `region` down to `public-subnet`, `security-group` and
  `auto-scaling-group`, each bringing its own border colour, line style and
  corner badge. All 19 are in the library's **AWS Groups** section. The body is
  click-through so the icons over it stay selectable, and the frame does not
  carry its contents when it moves; group them when they must travel together.
- **`image` draws a picture file.** Required `src` is a path relative to the
  directory the document lives in — `..`, absolute paths and URLs are rejected —
  and the supported formats are PNG, JPEG, GIF, WebP, AVIF, BMP and SVG. **The
  bytes are not embedded**, so a document is no longer self-contained: the
  picture has to travel beside it. A `src` that cannot be read draws a
  placeholder rather than failing the document. Each picture is read once per
  view rather than watched, so replacing the file on disk shows through the next
  time the view is built — switching to another tab and back is enough. There is
  no toolbar or library entry for it — an `image` is placed by an AI or by
  writing the JSON, the same way an `svg` is. Exports resolve the bytes and inline them, so a PNG or SVG
  you export stands alone; a picture that never resolved is left out of the
  export rather than written as a dead reference.
- The shape set is now **54 drawable types**.

#### Style

- **Fill and stroke have opacity of their own.** `fillOpacity` and
  `strokeOpacity` take 0 to 1, default to 1, and multiply whatever alpha the
  colour already carries — so a shape can be washed out without touching its
  outline, or the other way round. Both are in the property sidebar as
  **Opacity** rows, under **Fill** and under **Border**, entered as whole
  percentages. Arrowheads follow the line's `strokeOpacity`; a sticky note's
  shadow and a container's header band follow the body's `fillOpacity`.
  Connector labels are deliberately left out.

### Changed

- **The three text switches moved to the property sidebar.** **Fit Height to
  Text** is in **Layout**, **Wrap Text in Fixed Width** in **Text**, and the
  vertical basis is a **Text box** row offering **Shape area** or **Full
  height**. They are gone from the floating object menu, so reaching them now
  means opening the sidebar — from the toolbar or from the menu's **…**.
- **The toolbar carries six shapes**: rectangle, ellipse, polygon, polyline,
  text and sticky note. Everything that used to sit in a flyout — flowchart,
  UML, containers, annotations, Lucide icons, markdown — is in the shape
  library instead.
- **Text no longer reflows shortly after a document opens.** 0.9.0 measured
  against whatever face was available, drew, and re-measured when the bundled
  fonts arrived, so a document visibly settled once. The canvas now asks for
  exactly the characters the document draws and holds the shapes hidden until
  those faces are ready — the background and the grid paint immediately, so it
  is a canvas without shapes yet rather than a blank window — and re-measures
  before revealing, so the first frame you see is already right. A face that
  never loads, or two seconds, reveals it anyway.
- **The canvas follows the editor's light and dark themes.** It was always
  treated as a dark ground regardless of the theme in use. It now reads the
  editor's theme kind and follows a change to it without a reload, which is what
  lets an AWS icon pick between its light and dark rendition.
- **A shape that omits `fill` or `stroke` now takes its own type's default**
  rather than a shared fallback. A `markdown`, `umlComponent` or `umlPackage`
  written without a `fill` renders filled instead of transparent, and a sticky
  note written by hand or by an AI comes out the same size and alignment as one
  taken from the palette. **Documents written without these fields can look
  different.**
- **Sticky note shadows are lighter and tighter** — offset 2 px with the light
  straight overhead, so the shadow shows below and to the sides and never above.
- **`Set up AI` writes a restructured guide.** What was split across a guide and
  a reference is now cut by the kind of knowledge it holds, and the assets carry
  the version they were generated at. A `reference.md` left in `.jiscribe/` by
  an earlier run is removed.
- **A document saved by this version does not open cleanly in 0.9.0.** An
  `image`, `awsIcon` or `awsGroup` is dropped as an unknown type — and is gone
  once that older version saves, along with any connector attached to it — while
  `fillOpacity` and `strokeOpacity` are ignored, so the shape draws fully
  opaque, and the bundled schema flags them in the JSON editor. Reading older
  documents is unaffected.

### Removed

- **Reset route to auto, from the canvas context menu.** It was greyed out on
  everything but a connector; it is the **Reset Route** button in the property
  sidebar's **Line** section now.

### Fixed

- **Paste works while you are editing a shape's text.** Nothing was inserted at
  all: VSCode delivers a webview paste through an `execCommand` of its own, and
  the insertion the editor attempted inside it was refused as a nested call
  while the default paste had already been suppressed. Plain text only, as
  before — pasting an image into text still inserts nothing.
- **The canvas no longer mistakes its own save for an edit from outside.** Two
  edits in quick succession could bring the first one's echo back late enough to
  be read as an external change: the selection cleared, a gesture in progress
  was interrupted, and an entry appeared in the undo history. The same
  bookkeeping could drop a genuine external change that arrived while a write
  was in flight. Echoes are now recognised by comparing the text itself, and the
  empty change event VSCode fires when a clean file first becomes dirty no
  longer counts as one — it was re-arming the fault on every edit of a saved
  file.
- **An edit made while the previous one is still being written no longer fails
  to save.** VSCode rejects a workspace edit whose document version has moved,
  so the second commit was refused, an error was reported, and the canvas and
  the file drifted apart. Writes are serialized per editor, and writes waiting
  behind one collapse to the newest text.
- **A syntax error in the JSON no longer tears the canvas down.** The document
  was replaced by a full-window error and rebuilt on every recovery, so typing
  by hand or watching an AI stream meant flashing — and the pan and zoom were
  lost each time the text came back to valid. The last version that parsed stays
  on screen and the error becomes a notice in the corner that nothing is blocked
  by. The full-window notice is now only for a file that has never parsed since
  it was opened.
- **Boxes measured while drawing pick up the bundled fonts.** 0.9.0 re-measured
  what was held in state when the fonts arrived, but a record's header band, a
  connector label's box and a text shape's hit area are measured during
  drawing — they kept their fallback-face sizes for as long as the document
  stayed open, so the box and the glyphs inside it disagreed.
- **A `delay` that is much taller than it is wide stays inside its own box.**
  Both of the bulge's radii came from the height, so past a 2:1 ratio the curve
  and the outline connectors attach to ran out through the left side — a whole
  width out at 100×400. The horizontal radius is now capped by the width.
- **A sticky note with `fill` set to `"auto"` is no longer drawn black**, and
  one written without a `fill` is yellow again rather than transparent. `auto`
  is a legal value the AI tools produce, and it was being handed to SVG as a
  literal colour.
- **Dropdowns in the sidebars open in the right place** when the canvas sits
  inside a scaled element.
- **The editor's own controls use the host's font.** Context menu items, the
  zoom readout, the colour picker's fields and the sidebar's inputs were falling
  back to the browser's default face.
- **Toolbar icons are drawn at their own size.** Undo, redo and help were 24 px
  artwork squeezed into 20 px and came out blurry; the zoom controls are now
  artwork rather than characters, and the readout is 12 px.
- **Undo and redo stay enabled while you drag.** They greyed out for the length
  of the gesture and came back when it ended.
- **Picking the fill, border or background colour a shape already has no longer
  throws redo away.** The swatch wrote regardless, and a write is a commit
  whether or not it changes anything: the document was marked dirty and
  everything you had undone became unreachable. It now writes only where it
  would change something — picking the shown colour for several shapes at once
  still unifies them, since that is a real change to all but one of them.
- The image editor's change emitter is disposed with the extension, instead of
  holding every closed `.jis.png` / `.jis.svg` document's edit history for the
  rest of the session.

### Performance

- **A board of sticky notes zooms smoothly.** Each note's shadow was its own
  blur filter — an offscreen surface per note — which held 400 of them to 14–30
  fps while zooming. The shadow is composed from gradients instead, and the same
  board holds 60.
- Typing through text that does not parse no longer re-renders the canvas: an
  error identical to the one before it leaves the state untouched.

## [0.9.0] - 2026-09-03

Text now decides its own box. A shape can let its height follow what is typed
into it, a `text` shape can be given a fixed width to wrap in, and body text can
be anchored to the whole shape instead of the region its type carves out. Fonts
are no longer whatever the viewer happens to have installed — four families ship
with the extension and are what measurement uses, which is also what makes the
first three possible. A document can declare how it wants to be opened,
`lucideIcon` draws any of Lucide's 1767 icons by name, and the shape set is now
51 drawable types. Starting a canvas is now just creating an empty file — the
New Jiscribe Canvas command is gone — and an image document open in a tab
follows edits made to the file from outside.

### Added

#### Text

- **A shape's height can follow its text.** **Fit height to text**, in its own
  section just above Transform in the object menu, drops `height` from the
  document and derives it from the content instead — as you type, as you widen
  the shape, across undo and across an edit made in the JSON editor. Dragging a
  vertical resize handle turns it back off; the horizontal handles keep it on, so
  widening a shape to lose a line is a single drag. The derived height leaves
  0.75em of breathing room above and below the text (24 px at the default 16 px),
  so a `stadium` no longer has to be tall to be round. Available on the types
  that draw their text inside the box; a type that hangs its label outside
  (`actor`, `brace`, …) still needs an explicit height.
- **A `text` shape can wrap at a fixed width.** **Wrap at a fixed width**, at the
  end of the text shape's menu, saves `width` and wraps to it; **Fit width to
  text** goes back to measuring. In fixed-width mode the shape grows side resize
  handles — `text` had no resize handles at all before. Switching over records
  the width it was already drawn at, so nothing moves at the moment you switch.
  The height is always measured and is never written to the file.
- **Body text can be anchored to the whole shape.** **Fit text to the full
  height** appears right after the text section for the types whose text region
  bites into the box vertically (`db`, `document`, `card`, `ellipse`, …). With it
  on, vertical alignment is computed against the whole height, so a row of
  differently shaped boxes of the same height lines its text up instead of each
  type drifting by its own cap or wave. Auto height follows the same basis.
- **A font picker.** Sans, serif, monospace and handwriting, at the top of the
  text section, each row drawn in its own face. The faces are bundled with the
  extension rather than requested from the network, and Japanese is split by
  unicode-range so only the ranges a document actually draws are loaded.
- **Connector labels get the same four fonts**, at the top of the label text
  section.

#### Shapes

- **`lucideIcon` draws any of Lucide's 1767 icons by name**, in the new **Icon**
  flyout at the end of the toolbar. The flyout carries 20 common icons for
  clicking straight onto the canvas, and the object menu opens a searchable grid
  — 149 icons ordered by use before you type, all 1767 once you do. Old names
  (`user-circle`) and alternative spellings (`fileText`) resolve to the current
  name, and a name that cannot be resolved comes back with near misses rather
  than an empty box. The shape holds no text and is not a connector endpoint; it
  keeps its aspect ratio by default. The shape set is now 51 drawable types.

#### Documents

- **A document can declare how it wants to be opened.** A new `view` object next
  to `root` carries a frame around the drawing (`padding`), how to fit it on open
  (`open`: `fit-width` or `fit-all`), and whether panning is fenced to the
  content (`scroll`: `content` or `infinite`).

  ```json
  {
  	"version": 1,
  	"view": {
  		"padding": { "top": 48, "right": 64, "bottom": 64, "left": 64 },
  		"open": "fit-width",
  		"scroll": "content"
  	},
  	"root": []
  }
  ```

  The padding is also the margin of an exported image. A document without a
  `view` behaves exactly as before and is still saved without one.

#### Files

- **A new canvas is just an empty file.** Create a file with a canvas
  extension — from the Explorer's **New File...** or `touch` — and open it: an
  empty `.jis` / `.jis.json` shows a blank canvas instead of a JSON syntax
  error, and an empty `.jis.png` / `.jis.svg` a blank image document instead of
  "no embedded source". The file stays empty on disk until the first edit
  (text) or the first save (image) writes it.
- **An open `.jis.png` / `.jis.svg` follows the file on disk.** A change made
  outside the editor — a git checkout, an AI writing the file, another
  program — used to go unseen until the tab was reopened, and the next save
  overwrote it. Now an editor with no unsaved edits adopts the disk state
  silently, the way a text editor does; one with unsaved edits asks whether to
  reload (undoable) or keep the edits.

#### Canvas

- **Exported PNGs carry the fonts they were drawn with.** The rasterizer renders
  the SVG in a document of its own, which does not inherit the page's fonts, so
  the export used to fall back to whatever the host had and came out wider than
  what was on screen.

### Changed

- **Text is drawn and measured in fonts that ship with the extension.** The
  default used to name `Noto Sans JP`, which was never actually loaded — the real
  glyphs were whatever the viewer had, and measurement could disagree with
  drawing. The default is now `"Source Sans 3", "Noto Sans JP", sans-serif` from
  the bundled set. **Existing documents can look different**: glyph shapes, line
  heights, and the measured size of anything sized from its content — a `text`
  shape, a hanging label, a connector label — along with the connectors attached
  to them.
- **Font weights 500 and 600 are now drawn as written.** Only 400 and 700 were
  bundled, so a document asking for a weight in between was drawn at the nearest
  bundled face while measurement used the real one — the box and the glyphs
  inside it disagreed. Every bundled face now carries 400, 500, 600 and 700
  upright — bar the Japanese handwriting face, which only draws 400 and 600 —
  which adds about 14 MB to the fonts the extension carries. Italic still ships
  at 400 and 700 only, so an italic weight in between falls back to the nearer
  of those.
- **Text is re-measured when the fonts finish loading**, so a document may settle
  once shortly after it opens instead of keeping the boxes it measured against a
  fallback face.
- **A document saved by this version does not open cleanly in 0.8.0.** A shape
  that omits `height` is rejected outright; a `lucideIcon` is dropped as an
  unknown type and is gone once that older version saves; a fixed-width `text`
  opens as one long unwrapped line and loses `textLayout` and `width` on save.
  Reading older documents is unaffected.
- **Snapping stops while the canvas is auto-scrolling at an edge.** Holding a
  drag against the edge used to walk the shape across one snap candidate after
  another while only the view was moving. The tick the viewport drives itself is
  now treated like holding Ctrl; releasing still snaps.
- **The bundled AI authoring assets cover the new declarations** — auto height,
  fixed-width text, the vertical basis, `view`, `lucideIcon` and the font set —
  and the schema grew from 111 KB to 127 KB. If you use AI authoring, re-run the
  **Set up AI** command to refresh the assets under `.jiscribe/`.

### Removed

- **The New Jiscribe Canvas command.** Creating an empty file (see _Files_
  above) replaces it: any way you already create files — the Explorer, a
  terminal, an AI agent — now starts a canvas, without a command of its own.

### Fixed

- **Saving As writes the format the file name says.** Saving a canvas image
  under a plain `.svg` name (no `.jis.`) used to write PNG bytes into it,
  because only `.jis.svg` was recognized as SVG.
- **Closing a file clears its entry in the Problems panel.** Validation errors
  used to outlive the tab that produced them.
- **Changing a font size no longer throws you out of the text you are editing.**
  Touching the size field or slider blurred the editing surface, losing the
  caret and the highlight even though the change itself applied. Dragging the
  slider also left Ctrl+Z inert until you clicked back into the canvas.
- **Nudging a size slider by one step takes effect while you hold it.** One step
  moves the thumb about 2 px, short of the 3 px it took to be read as a drag, so
  a font size or a line width stayed as it was until you released the button.
- **The text editor no longer grows a scrollbar when sizes are mixed.** A newline
  that ends a line was measured at the shape's size rather than at the size of
  the run it opens, so a box could come up a whole line short of its own text.
- **An empty line keeps the size of the line it was opened from**, instead of
  collapsing to the shape's default — 36 px short on a 40 px line.
- **Shapes no longer shudder while the canvas auto-scrolls at an edge.** A
  dropped frame let the viewport advance twice while the dragged shape was still
  positioned against the old one, so it lagged and snapped back by 10–20 px.
- **The view no longer leaps after you rest at an edge and move again.** The
  self-driven scroll ticks were being recorded as pointer movement, so forty
  frames of resting piled up momentum that all ran in one frame.
- **Straight connectors no longer collect `"points": []` on every save.** The
  empty array made the document compare as changed, which cost you a redundant
  external sync — dropping any gesture in progress and adding a history entry —
  besides the noise in the file.
- **Exported text no longer overflows the width it was given.** Lines now pin
  their own advance width in the exported SVG.
- **A shape can no longer vanish after a reload** because the search for a height
  that fits its text stepped over the band that would have worked.
- **Changing a callout's tail re-measures its text region.** Re-derivation only
  watched the fields the built-in types read, so a change to a type's own field
  left what you saw and what was saved disagreeing.
- **Undo and redo no longer move the camera.** A document coming back through
  history looked new enough to re-apply its `view`, overwriting the position the
  history had preserved.
- **A shape that omits `strokeWidth` is drawn at the documented default of 2.**
  The schema and the reference both say 2, but drawing fell back to 1 — and a
  `lucideIcon` to no stroke at all, so it came out invisible. Shapes created in
  the editor always write the value out, so this only showed on documents
  written by hand or by an AI.
- **The Bold toggle reflects a `fontWeight` of `"700"`.** Only the literal string
  `"bold"` counted, so a document that spells the weight numerically drew bold
  while the toggle showed off. 500 and 600 are not counted as bold.
- **A `polygon` or `polyline` without a `stroke` follows the theme's ink colour**
  instead of being drawn literally black — invisible against a dark theme.
- **A `record` no longer loses a compartment's text.** Slot names that look like
  numbers but are not real array indices (`1.5`, `Infinity`, `4294967295`) were
  being deleted along with their content.
- **Two shapes made from the same stencil no longer share their nested values**,
  where editing one rewrote the other.
- **A document that is actually broken now says so instead of loading quietly.**
  A connector missing its `source` or `target`, a non-boolean
  `lockAspectRatio`, a background that is not a colour, a non-finite number, and
  an out-of-range `textLayout` arriving through a paste all used to pass the
  reader; the last two could be saved and only rejected the next time the file
  was opened.

### Performance

- Deriving an auto height lays the text out once rather than per probe, and reads
  a shape's bounds from a memo.
- Values that were being rebuilt every render — and so defeating the memoization
  meant to prevent re-renders — are stable again, on the text editing path in
  particular.

## [0.8.0] - 2026-08-16

Text is no longer one style per shape: any stretch of it can be bold, italic,
underlined, struck through, coloured or resized on its own, and it is edited on a
surface that draws what it will look like. A frameless `text` shape joins the
library, `.jis` and `.jiscribe` open from the OS shell, and the extension is now
MIT licensed.

### Added

#### Text

- **Style a stretch of text, not just the whole shape.** Select part of a label
  and apply bold / italic / underline / strikethrough, a colour or a size to just
  those characters. **Ctrl/Cmd+B / I / U** toggle the selection while editing, and
  the object menu's text items apply to the selection when there is one and to the
  whole slot when there is not. A property set on the whole slot clears the same
  property from the runs that overrode it, so the change is always visible.
  Per-range styling survives copy / paste, undo / redo, saving, and PNG / SVG
  export, and it works inside a `record`'s compartments row by row.
  A document with no styled range is saved byte-for-byte as before — the plain
  string stays the canonical form.
- **Text is edited on a surface that draws its real styling.** The editor used to
  be a transparent textarea laying the text out in one uniform font, so the caret,
  the selection and the line wrapping sat where the _unstyled_ text would be. It
  now draws the styled text itself, and the box grows around a part drawn larger.
- **Text format buttons sit directly in the object menu** while text has the
  focus (a slot is selected or text is being edited), instead of behind the
  text-format dropdown. With only a shape selected, the dropdown is unchanged.
- **`text`: a shape that is only text.** No frame, no fill, no wrapping — the box
  is derived from the content and grows right and down from the point you place
  it, with line breaks written explicitly. It sits next to Polygon in the toolbar,
  takes rotation, snapping and marquee selection like any other shape, and only
  the resize handles are hidden. Clicks pass through the empty side of a line, so
  a shape underneath stays reachable.

#### Shapes

- **UML Package and UML Component**, in the UML flyout: a tabbed rectangle whose
  name sits in the body, and a rectangle carrying the UML 2 component icon at the
  top right. The shape set is now 50 drawable types.

#### Files

- **`.jis` and `.jiscribe` open in the canvas editor.** OS file association
  resolves only the last dot segment, so a `.jis.json` file could not be opened
  from the shell. Both single-segment extensions are now first-class — they open
  in the canvas editor, are highlighted and schema-validated as JSON, and new
  canvases default to `untitled.jis`. `.jis.json` / `.jiscribe.json` keep working
  unchanged, and the AI adapters written by **Set up AI** cover the new
  extensions.

#### Canvas

- **Panning with the middle or right button carries momentum.** Release while
  moving and the view glides to a stop; release at rest and it stops where it is,
  as before. A new press or a wheel tick cancels the glide immediately. The object
  menu hides for the duration instead of flying across the screen with the
  selection.

### Changed

- **The extension is now MIT licensed** (it shipped under a custom EULA before),
  and the engine behind it is developed in the open at
  [github.com/gznnk/jiscribe](https://github.com/gznnk/jiscribe).
- **Scheme-less URLs are no longer auto-linked in Markdown shapes.** The Markdown
  renderer moved to markdown-it 15, which drops fuzzy link detection: `example.com`
  and `www.example.com` now render as plain text. URLs with a scheme
  (`https://example.com`) and e-mail addresses are unaffected.
- **The bundled AI authoring assets teach per-range styling** and cover the two
  new UML shapes and `text`. The JSON schema also shrank from 164 KB to 104 KB by
  sharing one definition across the 30 box-shaped types, with no change to what it
  accepts. If you use AI authoring, re-run the **Set up AI** command to refresh the
  assets under `.jiscribe/`.

### Fixed

- **Editing one `record` no longer edits every other one.** Shapes were created by
  a shallow copy of their type's defaults, so all records made from the same
  defaults shared the very same text slots — typing into one changed the text and
  typography of the rest.
- **Right-clicking a shape you just left-clicked opens the context menu.** The two
  presses within 300 ms and 5 px were read as one double-click, which the context
  menu does not respond to, so it silently failed to open.
- **Saved files keep clean numbers.** Rounding was applied in the gesture and
  command layers, so shapes whose geometry is derived (`x = cx - width / 2`) still
  wrote values like `83.43334999999999`. Rounding now happens once, where state
  becomes document.
- **Editing a `record` no longer fattens the file.** Its compartments materialized
  six typography fields each on the first save; omitted styling now stays omitted
  and is resolved at draw time instead.
- **A hand-authored or AI-generated document renders with its type's own text
  defaults.** A field left out fell back to a shared centre / middle / 16 px, so a
  bare `text` object drew centred although its type declares left-aligned.
- **Labels hung below a shape no longer wrap early.** They were measured at 14 px
  and drawn at 16 px, so the box came up short of its own text whenever the
  document did not spell out a font size.
- **Long connector, below-shape and group labels no longer wrap at an arbitrary
  width cap**, and a styled label is measured under its real fonts (it used to be
  measured as the literal text `[object Object]`).
- **The object menu stays under your pointer while you use it.** Changing a font
  size or weight re-measures the box, which moved the menu anchored to its bottom
  edge out from under the pointer mid-drag. It also follows the box as it grows
  while you type, instead of anchoring to the pre-edit size.
- **Dragging a size slider over selected text no longer floods undo.** Every
  preview frame was pushing a history entry, so returning to the original size took
  many presses of undo.
- **Keyboard shortcuts no longer steal keystrokes aimed at the text being edited**,
  and the shortcut help (`?`) opens only for the focused canvas instead of once per
  open canvas.
- **Spell-check red squiggles are gone from text editing**, where identifiers and
  abbreviations common in diagrams were being underlined.
- **A shape being dragged no longer teleports when the drag is cancelled.** The
  browser reports the cancel at client (0, 0), which was taken as the pointer's
  position — visible mainly on touch, where a drag taken over as a page scroll
  always ends this way.
- **The UML stencil icons are legible at toolbar size** (their frame was 2 px
  shorter than every other plugin's, leaving 3 px per band).

### Performance

- **Dragging no longer walks every object each frame.** The content re-measure pass
  ran over the whole object map on every pointer move; it now visits only the ids
  that could have changed. At 2000 objects that is 1.56 ms → 0.0005 ms per frame,
  about 9% of a 60 fps budget returned. Duplicating the object record is ~2.8×
  faster (5000 objects: 6.60 ms → 2.35 ms).
- Text measurement sets the canvas font only when it actually changes, and
  unwrapped heights are computed without touching the measuring canvas at all.

## [0.7.0] - 2026-08-08

The largest release so far. The shape set grew from 8 drawable types to 47, text
became addressable per compartment, connectors now follow the real silhouette of
a shape and can be routed by hand, and touch input is supported.

### Added

#### Shapes

The shape library is now organised into categories, each opening as a flyout from
the toolbar: **Flowchart**, **UML**, **Container**, **General**, and **Annotation**,
alongside the pinned Rectangle / Ellipse / Polyline / Polygon / Sticky / Markdown.

- **Flowchart set (18 shapes)**: `subroutine`, `trapezoid`, `manualInput`, `card`,
  `delay`, `display`, `extract`, `cross`, `multiDocument`, `storedData`, `loopLimit`,
  `offPageConnector`, plus `stadium`, `parallelogram`, `hexagon`, `document` and the
  existing `diamond` / `db`. On-page connector, Process and Decision are also
  available as presets. The palette is laid out in meaning groups (core flow →
  data & I/O → manual → loop bounds, markers and connectors).
- **General / system shapes (15)**: `server`, `browserWindow`, `terminalWindow`,
  `folder`, `file`, `package`, `envelope`, `queue`, `gear`, `lock`, `shield`,
  `smartphone`, `laptop`, plus `actor` and `cloud` — aimed at architecture diagrams
  and code-reading notes.
- **Container shapes**: `container` with **Frame** / **Boundary** (dashed) / **Zone**
  (tinted) presets, for enclosing a region of the diagram. Clicks pass through the
  body, so only the header band and the border select it; the title lives in the
  header. Dragging the container moves what it encloses via the existing group
  mechanism. The header fill is its own colour field (`headerFill`, defaults to
  `auto`), and its height can be dragged.
- **UML class shapes**: `record` now has variable compartments — `stereotype`,
  `name`, `attributes` and `operations`, where every key you write becomes a
  compartment and every key you omit disappears. Ships as five stencils: Object,
  Class, Interface, Abstract Class and Enum, each with its own icon and sample
  notation.
- **Annotation shapes (5)**: `brace`, `bracket`, `bracketWithStem`, `note` and
  `callout`. The three bracket-family shapes carry their label outside the band, so
  the bracket stays thin while the label grows, and their tip can be dragged.
- **Markdown is now its own shape type** (`type: "markdown"`) instead of a style
  attribute on a rectangle. See **Changed** for the migration.

#### Text

- **Named text slots**: A shape can hold several independently styled pieces of
  text. Click a compartment of a selected shape to select just that slot — text
  styling then applies to that slot only, the object menu narrows to text items,
  the selection frame turns dashed, and **Tab** / **Shift+Tab** cycle between slots.
  **Escape** clears the slot first and the object second.
- **Italic, underline and strikethrough** for text, carried all the way through to
  PNG / SVG export.
- **Text regions follow the shape's silhouette** rather than its bounding box, so
  text no longer spills out of trapezoids, triangles and other non-rectangular shapes.
- **Line wrapping is measured, not estimated**, so a `record`'s name band and
  connector labels track their real height — including live while you type.
- **Shapes that are drawn edge-to-edge hang their label below the box** (actor,
  server, package, envelope, queue, gear, lock, cross, extract), auto-sized from
  the text content.

#### Connectors

- **Endpoints snap to a shape's true outline**, not its bounding rectangle, so
  connectors on diamonds, hexagons, clouds and the rest meet the shape where it is
  actually drawn.
- **Anchors sit where the shape's form wants them**: an `anchorRegion` per type
  pulls the four side anchors onto the real edge, shapes can declare extra named
  anchors (the tips of `brace` / `bracket` / `bracketWithStem`), and dropping an
  endpoint away from a named anchor pins it to an arbitrary position along an edge.
- **Right-angle routes can be shaped by hand**: drag any segment of an orthogonal
  connector to move it. Runs that touch an endpoint keep their length and stay
  joined to the shape, collinear runs move as one, and the route is cleaned up
  after each drag so every saved corner is a real right angle. **Reset route to
  automatic** in the context menu discards the manual route. Straight connectors
  can be dragged the same way.
- **Connector labels can be dragged** along and away from the line (magnetically
  snapping to the line, **Ctrl** to release), and double-clicking a label-less
  connector creates the label at the point you clicked.
- **Seven new UML / ER arrowheads** (8 → 15): Cross and Hollow Circle for UML,
  plus the five crow's-foot notations (Many, One-Many, Zero-Many, One, Zero-One).
- **Routing defaults follow the anchor kind** — a connector created on a centre
  anchor starts out straight, one created on a side anchor starts out orthogonal.
- **Dragging a free endpoint snaps it to the fixed end's axis**, so a straight
  horizontal or vertical connector is easy to land.
- The transform frame and connection anchors are hidden while dragging.

#### Touch

- **Two-finger pinch to zoom, one-finger drag to pan**, including handing over from
  a pan to a pinch when a second finger lands.
- **Long-press opens the context menu.**
- Drag thresholds are measured in screen pixels with a wider threshold for touch,
  and deselection / text-edit commit wait for the tap to be confirmed.

#### Canvas

- **Background colour can be set in the document** (`background`, a literal CSS
  colour at the top level). It survives save, undo/redo and external sync, and is
  applied to image export as well. The grid colour is derived from it.
- **Grid visibility and size are configurable**, and the grid is now **off by
  default** (see **Changed**).
- **Documents with unrecognised content load instead of failing.** Unknown object
  types, unknown enum values and unknown anchor kinds are dropped at the parse
  boundary and reported as warnings; groups left empty and connectors attached to a
  dropped object are removed with them. Previously a single unknown value rejected
  the whole file.
- **Slider keyboard control**: arrow keys adjust the property, and a burst of key
  presses collapses into a single undo entry. Clicking the slider track now also
  updates the property.

### Changed

- **BREAKING (file format)**: `textType` was removed. A `rect` with
  `textType: "markdown"` must become `type: "markdown"` — loading the old form
  reports a diagnostic pointing at the replacement, but does not convert it
  automatically. Markdown rendering on other shapes (sticky, callout, …) is gone.
- **BREAKING (file format)**: The UML stencil id `entity` was renamed to `object`.
- **Syntax highlighting in Markdown code fences was removed.** The highlight theme
  CSS was never loaded in any host, so `hljs-*` classes were emitted with no colour,
  and highlighting never appeared in PNG / SVG export at all. Removing
  `highlight.js` cut the webview bundle by 14% (1.15 MB → 0.99 MB). Code fences are
  still rendered, and `language-*` classes remain, so a highlighter can be added
  back later.
- **The grid is hidden by default.**
- **Default shape colours changed.** `fill` / `stroke` / `fontColor` set to `auto`
  now resolve through dedicated theme entries (shape ink and shape surface) rather
  than the canvas foreground / surface, so shapes read correctly against the canvas
  in both light and dark VS Code themes.
- **The bundled AI authoring assets (guide, reference, JSON schema) are now
  generated from the shape definitions themselves**, which removes the drift that
  had crept into the connectable list and several default values. They cover all 47
  shapes. If you use AI authoring, re-run the **Set up AI** command to refresh the
  assets under `.jiscribe/`.

### Fixed

- **Math (KaTeX) in Markdown shapes is typeset correctly** — the webview was
  missing the KaTeX stylesheet, so formulas rendered as unstyled markup.
- **Text no longer crawls while panning.** The rendering camera is snapped to device
  pixels, so glyphs and shape outlines move together instead of drifting apart.
- **Text no longer shakes by a pixel while resizing a shape.**
- **The editing textarea lines up with the rendered text.** Its transform is now
  composed from the same local origin as the display layer, its height matches the
  line box exactly, and the auto-grow mode stops at the bottom edge of the shape.
- **Aspect-ratio lock can be toggled on a group selection** (the control was inert).
- **Shortcuts that cannot run no longer swallow the key event**, so the keystroke
  falls through to VS Code instead of disappearing.
- **The object menu is hidden while editing text**, where it used to cover the text
  being typed.
- **Double-click no longer requires both clicks to land on the same element**, which
  makes label editing reliable on top of insertion handles.
- **The arrowhead preview uses the same line width as the arrow it creates.**
- Fixes to shapes and features introduced in this release are not listed
  individually.

### Performance

- **Off-screen objects are skipped.** Viewport culling keeps objects outside the
  visible area out of the reconcile pass, which is the main win on large documents.
- **Dragging no longer copies the whole object map each frame** — it now goes
  through a copy-on-write view.
- **Connector routes are memoised on their geometry**, so edits that do not move
  anything (colour, text, style) no longer re-route the diagram.
- **Multi-select resize** caches vertex collection at drag start instead of
  re-collecting every frame, and **marquee selection** skips recomputation on frames
  where the hit set is unchanged.
- Connection-drag anchor resolution, the object menu's group lookup during drags,
  paste's group-frame rederivation, Markdown re-parsing on the edit toggle, and the
  unknown-content strip pass all do less redundant work.
- The webview bundle is 14% smaller (see **Changed**).

## [0.6.1] - 2026-07-13

### Fixed

- **Panning and zooming no longer shake the canvas.** While panning or zooming continuously (trackpad or pinch), the view could rapidly snap back and forth and make the whole diagram tremble; the viewport is now updated so this feedback loop can no longer happen.
- **Saving `.jis.png` / `.jis.svg` files is more reliable.** Saving from a hidden editor tab no longer leaves a stale image — it re-renders when the tab is shown again — and the embedded source is kept in sync with the bytes written to disk, so a later edit always starts from the saved file.
- **The drag preview matches the font of the shape it creates**, so text no longer looks different while dragging a shape from the library than it does once dropped.

## [0.6.0] - 2026-07-12

### Added

- **Editable images (draw.io-style round-trip)**: The canvas can now be exported as a PNG or SVG that stays editable. Right-click the canvas and choose **Export…**, then pick the format — **PNG** (`.jis.png`, with the document embedded as a PNG `iTXt` chunk) or **SVG** (`.jis.svg`, with the document embedded in SVG `<metadata>`) — the margin kept around the content, whether to embed the source data, and whether to make the background transparent. Exports are fit-to-content, and the file is saved into your workspace rather than the browser download folder. Both files render as plain images everywhere (GitHub, Markdown previews, image viewers). Turning the source embed off produces a plain image saved as `.png` / `.svg` (no `.jis` marker, not re-editable).
- **Open `.jis.png` / `.jis.svg` in the canvas editor**: Files with these double extensions now open in the Jiscribe canvas editor, restoring the full document from the embedded source. Editing and saving re-renders the image (fit-to-content) with the updated source re-embedded, so the file always stays a valid, up-to-date image — the same workflow as draw.io's `.drawio.png`. If the editor UI cannot render at save time, the previous image is kept and only the embedded source is updated, so edits are never lost.
- **Database (cylinder) shape** _(experimental)_: A new `type: "db"` cylinder primitive for data stores in architecture diagrams. It is available in the shape library (next to Polygon), can be drawn like the other shapes, and its text automatically flows below the cap so it never overlaps the rounded top. This is the first of a broader set of shapes planned for upcoming releases.
- Refreshed extension icon (new teal line-art mark).

### Fixed

- **Middle-click now pans the canvas** consistently instead of being swallowed by other handlers.
- **Keyboard shortcuts are scoped to the focused canvas**, so shortcuts no longer fire in the wrong editor when several Jiscribe canvases are open.
- **Snap and axis-lock guides follow your VS Code theme** (they were a hardcoded blue) and their dashes stay fixed in canvas space instead of shimmering while you drag.
- **Text-editing scrollbar** moved to an outer gutter so it no longer shifts word-wrap and misaligns the text while editing.
- **Copy / Paste / Duplicate** keeps free connector endpoints and waypoints aligned by offsetting them together with the shapes.
- **Self-loop connectors** can no longer attach to the invalid `center` anchor; such documents are now rejected up front.
- Connectors can no longer be accidentally swept into a group.
- Rapid consecutive pastes are serialized in order, and a save-flush race that could deliver a stale document was fixed.
- Hardened several geometry edge cases (division-by-zero guards, zero-size groups prevented).

### Performance

- **Hidden editor tabs no longer keep their webview resident** (`retainContextWhenHidden: false`), cutting memory use when many canvases are open.
- The webview bundle is smaller — `highlight.js` was trimmed to its common language set (~47% reduction).
- Numerous canvas and geometry hot paths — connector routing, bounding boxes, frame corner/label recomputation, marquee selection, per-frame gesture DOM reads, and history reconstruction — allocate less and do less redundant work, smoothing drags and routing on large documents.

## [0.5.1] - 2026-07-04

### Added

- **Connector labels**: Connectors can now carry a text label — double-click a connector to add or edit one. Labels support text styling (color, size, bold) plus a background color and border style, all editable from the object menu. Clearing the label text keeps its styling and placement, so re-typing later restores the same look.
- **Keyboard zoom snaps to fixed steps**: Zoom In / Zoom Out now snap to fixed zoom stops (…, 50%, 75%, 100%, 125%, 150%, …) instead of multiplying by a ratio, so zooming in and back out always returns you to exactly 100%. Wheel zoom remains continuous.

### Fixed

- **Connector routes no longer flicker while dragging an attached shape.** Route selection is now fully deterministic — ties between equally good routes (including mirror-symmetric ones) are broken by a fixed total ordering, so bend points stay put during drags instead of oscillating between equivalent routes.
- **Connector endpoints no longer drift** from the shapes they attach to: bounding-box composition was unified into a single implementation shared by rendering, Zoom to Fit / Zoom to Selection, and multi-select bounds, so they can no longer disagree.
- **Drawing mode now exits when you switch intent**: starting a drag & drop from the shape library, or pressing a shape that doesn't support click-to-draw (e.g. Sticky), now clears the active drawing mode instead of leaving the crosshair armed.
- **Rounded rectangles keep their corner radius** when a document is loaded (the `rx` style was dropped during state construction), and the internal `parentId` bookkeeping field no longer leaks into saved `.jis.json` files.
- Double-click detection no longer fires false positives.

### Changed

- **BREAKING (file format)**: A connector endpoint's `owner` is now just `{ "id": "..." }` — the redundant `type` field was removed and is no longer accepted by schema validation. To migrate an existing `.jis.json`, delete the `type` key from every connector `source`/`target` `owner`. The connectable-type rule (rect / ellipse / diamond / sticky) is still enforced, now purely via reference resolution.
- **BREAKING (file format)**: `"center"` is no longer a valid `connectPoint` id (it never resolved to anything); connect points are now only the four side midpoints. Center attachment remains available via the center anchor.
- `connector.points` is now optional and defaults to `[]`, so hand-written or AI-generated documents no longer need to spell out an empty waypoint list.
- The bundled AI authoring assets (guide, reference, JSON schema) were updated for all of the above and strengthened for better first-shot generation. If you use AI authoring, re-run the **Set up AI** command to refresh the assets under `.jiscribe/`.

### Performance

- Geometry hot paths — bounding boxes, intersection tests, and rotated-endpoint resolution — allocate less and do less redundant trigonometry, which smooths out dragging and routing on large documents.

## [0.5.0] - 2026-06-28

### Added

- **Routed connectors with waypoints**: Connectors are now drawn as multi-segment polylines instead of a single straight line. You can drag a connector's mid-point to add a waypoint, and move existing waypoints, to route a line around other shapes by hand.
- **Automatic orthogonal routing**: Connectors can route themselves with clean right-angle (orthogonal) segments that avoid the shapes they attach to. Routing is now switchable per connector from the object menu (orthogonal or straight), and **orthogonal is the default** for newly created connectors.
- **Self-loop connectors**: A connector can now attach both ends to the same shape, drawn as a loop back to itself — useful for state diagrams and retry/feedback flows.
- **Diamond shape**: Added a diamond primitive for flowchart decision/branch nodes. It is available in the shape library and can be drawn like the other shapes.
- **Click zoom to reset**: Clicking the zoom-percentage readout in the toolbar resets the view to 100%.

### Fixed

- **Zoom to Fit / Zoom to Selection** no longer misbehaves on degenerate selections: a zero-area selection is now a no-op, and a perfectly horizontal or vertical line (zero on one axis) now frames correctly instead of failing to fit.
- **Edge auto-scroll** no longer fires spuriously when you grab an object near the canvas edge; scrolling now arms only after the pointer leaves the canvas.
- **Context menus** close more predictably: submenu background clicks no longer dismiss the menu, and a press now closes an open context menu consistently across handlers.
- Wheel/zoom event handling is scoped to the canvas container instead of the whole document, so scrolling outside the canvas no longer zooms it.
- Hardened `.jis.json` loading: documents are validated against the schema's numeric and structural constraints, and unknown object types, empty groups, cyclic clipboard data, and connectors with invalid endpoints are rejected up front. Several rendering-lifecycle issues (stale animation frames after unmount, frame-ordering) were also fixed.
- **Schema validation no longer silently breaks in restricted/untrusted workspaces.** Generated `.jis.json` files no longer embed a `$schema` URL pointing at `https://schema.jiscribe.dev/...`. VS Code prefers an in-document `$schema` over the extension's bundled schema and tries to download it, which fails in untrusted/restricted workspaces (`Unable to load schema from 'https://schema.jiscribe.dev/v1/jiscribe.schema.json': Location ... is untrusted.`) — leaving the file with no validation at all. Validation now always uses the schema bundled with the extension, so it works offline and regardless of workspace trust. Existing files keep working; the `$schema` key is dropped the next time they are saved.

### Changed

- New connectors default to **orthogonal** routing, and the bundled AI authoring guide, reference, and schema now cover diamonds, connector routing, waypoints, and self-loops. The document `version` stays at `1` (these additions are backward-compatible). If you set up AI in an earlier version, re-run the **Set up AI** command to refresh the assets under `.jiscribe/`.

## [0.4.0] - 2026-06-22

### Added

- **Theme-following colors ("Auto")**: Stroke, fill, and font color can now be set to **Auto**, which resolves to your VS Code color theme at render time. The data itself stays theme-independent, so files stay portable and readable in both dark and light themes. Rectangles, ellipses, polygons, and new connectors now default to Auto for stroke and font color, the color picker has an **Auto** button, and the Markdown preset follows the theme too.
- **Inline SVG objects**: A new `type: "svg"` object lets you embed complex artwork — icons, logos, gradients — that the built-in shapes can't express. SVG content is sanitized on render and falls back to a placeholder if it can't be parsed. Its natural size is derived automatically from the `viewBox`, so authored `.jis.json` only needs the SVG text and a box. SVG objects are added via AI or by hand-editing `.jis.json` (they are not in the shape library), and they don't support connections or text editing.
- **Draw mode for Polygon**: Polygons can now be drawn by dragging out an area in the shape library, just like the other shapes, fitting a regular polygon to the region you drag.

### Fixed

- Text editing no longer starts on objects that have no text (SVG, polyline, polygon, connector, and group). Double-click and Enter on these no longer open a ghost text editor.
- The drawing-preview outline now matches the color the shape will have once placed, following both the theme and the preset instead of always rendering black.
- Fixed a group-bounds update path that never ran when the top-level object wasn't a group.

### Changed

- The AI authoring guide and reference now cover Auto colors and inline SVG objects, and clarify that connectors can only attach to rectangles, ellipses, and sticky notes (not polylines, polygons, groups, or other connectors), preventing AI-generated diagrams from being rejected. If you set up AI in an earlier version, re-run the **Set up AI** command to refresh the guide, reference, and schema under `.jiscribe/`.

## [0.3.0] - 2026-06-20

### Changed

- **Connectors now share a single stacking order with shapes (breaking)**. Connectors are no longer drawn always-on-top from a separate list. They live in the same z-order as every other object, so you can send them to back or bring them to front like any shape. Selecting a connector now also shows the **Stack Order** controls in the object menu.

### Removed

- **The top-level `connectors` array in `.jis.json` has been removed (breaking, no migration).** Connectors are now stored inline in `root`, mixed in among the other objects, where array order is the stacking order (back to front). The document `version` stays at `1`.

  To reuse a file authored before this release, merge its `connectors` entries into `root`. Appending them to the end of `root` reproduces the previous always-on-top appearance:

  ```jsonc
  // Before
  {
    "version": 1,
    "root": [ /* shapes */ ],
    "connectors": [ /* connectors */ ]
  }

  // After
  {
    "version": 1,
    "root": [ /* shapes */, /* connectors */ ]
  }
  ```

### Fixed

- **Connectors with both endpoints free are now rejected.** A connector must be attached to a shape on at least one end; floating connectors are flagged in the Problems panel and dropped on load. This also fixes both-ends-free connectors being spuriously duplicated on Copy/Duplicate.

## [0.2.0] - 2026-06-18

### Added

- **Set up AI**: A new command that configures your AI assistant to author Jiscribe diagrams. It places an authoring guide, a reference, and the schema under `.jiscribe/`, and adds a small adapter for each selected agent — **Claude Code**, **Cursor**, and **GitHub Copilot** — so they know how to generate and edit `.jis.json`.

### Changed

- Renamed the **New Empty Jiscribe Canvas** command to **New Jiscribe Canvas**.
- Updated the bundled AI authoring guide and reference for accuracy (default values, text types, sticky notes) and rewrote them in English.

### Removed

- Removed the **Export Jiscribe Canvas Schema** command (superseded by **Set up AI**). The schema is still published at `https://schema.jiscribe.dev/v1/jiscribe.schema.json`.

## [0.1.3] - 2026-06-17

### Added

- **Dark Theme UI**: The canvas UI has been redesigned to follow your VS Code color theme, with a refined dark design across toolbars, menus, and icons.
- **Axis-Locked Movement**: Hold `Shift` while dragging objects or polyline/polygon vertices to constrain movement to the X or Y axis. Viewport-wide guide lines and snapping back to the start position make precise alignment easier.
- **Arrow Key Nudging**: Move the selected objects with the arrow keys. Repeated nudges are grouped into a single undo step.
- **Center Snapping**: Objects now snap to the horizontal and vertical centers (`hCenter` / `vCenter`) of other shapes.
- **Toolbar Zoom**: The zoom `+` / `-` buttons in the toolbar are now wired to the command system.

### Fixed

- **Connectors**: Connector endpoints are now edited directly on the connector for more reliable re-routing.
- **Hollow Arrows**: Removed the white fill from hollow arrowheads, and the line now terminates at the base of the arrow.
- **Context Menu**: Pasting with an empty clipboard no longer leaves the context menu open.
- **Defaults**: New shapes now use a neutral gray for their default stroke and font color.
- Fixed a division-by-zero error when transforming grouped frames, limited hover detection to elements inside the canvas, and made the transparency indicators and shortcut list follow the active theme.

## [0.1.2] - 2026-06-13

### Added

- **Keyboard Shortcuts Help**: Added a new modal pane to view all available keyboard shortcuts. You can open it by pressing `?` or by clicking the `?` button in the bottom right corner of the canvas.
- Improved the Usage section in the README to emphasize command palette and AI generation features.

## [0.1.1] - 2026-06-13

### Fixed

- **TextEditor**: Fixed line-height mismatch between the display layer and the textarea.
- **TextEditor**: Vertical alignment (`verticalAlign`) is now preserved while editing text.
- **TextEditor**: Fixed incorrect `verticalAlign` values in the alignment menu that prevented the TextEditor from opening.
- **TextEditor**: Scrolling the canvas no longer interrupts an active text edit session.
- Various minor bug fixes.

## [0.1.0] - 2026-06-12

First public Beta release.

### Added

- Custom canvas editor for `.jis.json` files, opened automatically in VS Code.
- Two-way sync between the visual canvas and the underlying JSON text editor.
- Canvas primitives: rectangles, ellipses, polylines, and polygons.
- Connectors to link shapes natively.
- Grouping of existing objects.
- JSON Schema integration for auto-completion, served at
  `https://schema.jiscribe.dev/v1/jiscribe.schema.json`.
- Problems panel integration for syntax errors and broken connections.

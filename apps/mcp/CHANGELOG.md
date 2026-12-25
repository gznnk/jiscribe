# Changelog

All notable changes to the `jiscribe-mcp` server are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).
While the version is below 1.0, the tool set and the viewer may change between
minor releases.

What is recorded here is this server's own surface: its tools, the viewer, and
how it is registered. The canvas it draws on — the shapes, the styles, what a
`.jis` file can hold — moves with the engine, and the
[engine's changelog](https://github.com/gznnk/jiscribe/blob/main/CHANGELOG.md)
covers that.

## [Unreleased]

### Added

- **The document tools take a file holding a document of text**, its `root` one
  `page` of paragraphs. `diagnose_canvas` reports it valid, `list_objects` lists
  its paragraphs, and the tools that change texts, text styles, extra
  properties, metadata, order and the background work on them by id, as do
  `delete_objects`, `undo` and `get_changes`; their answers speak of the page.
  A tool that places, sizes, connects, groups or adds shapes, `add_ellipses`
  included, refuses it and leaves the file as it was ("a page document has no
  coordinates: … works on a canvas only"); a save from the viewer that would
  put a shape beside the page is refused too. Of the screen tools,
  `get_selection`, `select_objects` and `get_interaction_status` answer, and
  the others are refused. `list_types` names both types as not creatable,
  `measure_text` says that a paragraph has no box to measure against, and
  `read_drawing_guide` describes the format under `json-format`. The viewer
  shows such a file as a page of text to write on and format: a paragraph's kind,
  the numbers of the headings, and the style of the text selected. A word an
  input method is still composing there is saved too when another file is opened
  or the window closed.
- **A document of text is not drawn as a picture yet**, and what would do so
  says it: `capture_canvas`, `export_image`, and a change to a `.jis.png` /
  `.jis.svg` carrying one, which the document tools read. `open_canvas` refuses
  such an image, and one on display that comes to carry a document of text is
  shown as an error, a save made on the drawing before it writing nothing.
- **The viewer's merge keeps the text of joined paragraphs.** Where a person
  joined a paragraph onto the one before it while an AI rewrote or deleted that
  one, the file wins and the joined paragraph is kept, since its text was only
  in what the person wrote. The notice names it, and speaks of the order of the
  paragraphs where it speaks of the stacking order on a canvas. A page left
  without paragraphs stays a page.
- **`set_text_styles` and `table_set_text_style` set a link, a highlight or
  inline code on part of a text**: `link` (an absolute `http:` / `https:` /
  `mailto:` URL), `highlight` (a CSS color) and `code: true`. `null` takes one
  off, and the result says which were cleared. `set_style` leaves them on the
  text. A value the document could not hold is refused before anything is
  written, an unsafe color included. For text styled only as a whole (a slot of
  rows, a markdown body), the refusal says where a link goes instead. The viewer
  and the images drawn from it show all three, a person editing the text in the
  viewer keeps them, and in the viewer's preview a click on a link opens it. A
  person adds and removes them in the viewer too, from the floating menu, the
  properties sidebar or the keyboard (Ctrl/Cmd+K, Ctrl/Cmd+Shift+H, Ctrl/Cmd+E).
- **`diagnose_canvas` warns about a shape holding a coordinate or size past
  1,000,000 px either way** (a position, a size, a vertex or its handle, a
  connector's corner or free end, a label's offset), naming the tool that
  brings it back: `set_positions` / `resize_objects`, `set_points_many` for a
  polygon or polyline, `update_connectors` for a connector, or deleting and
  adding it again for an ellipse whose box is not even finite. The file still
  opens as before.
- **`diagnose_canvas` warns about a shape stored with a width or height of 0**
  (an ellipse's `rx` / `ry`). Since `resize_objects` cannot scale a shape up
  from 0, the warning says to delete it and add it again at a size,
  reconnecting its connectors, or, for a type `add_objects` cannot make (an
  `svg`, an `image`), to keep it and size it by editing the file. The file
  still opens and writes as before.
- **`add_objects` and `set_points_many` take curve handles.** A vertex of a
  polygon's or a polyline's `points` may carry `handleIn` / `handleOut`, offsets
  from the vertex that bend the segment beside it into a cubic Bézier. Handles
  on a connector's points are refused.
- **The tools that work on the document alone take a `.jis.png` / `.jis.svg`.**
  Give one as the `path` and the tool reads the diagram embedded in the image;
  a change draws the image again and replaces it with the drawing and the
  document together, so the picture and the diagram it carries never part. No
  `open_canvas` is needed first: the server starts its local host itself, with
  nothing on display, and draws in a window-less Chromium of its own beside any
  viewer, which goes after five minutes without a draw. Where no browser can be
  started the call fails and the image is left as it was. An `image` shape
  that could not be drawn, its file missing or no picture, is drawn as a
  placeholder, and the reply counts it.
  A missing image is created by `open_canvas`, as a missing `.jis` is.
- **`open_canvas` shows a `.jis.png` / `.jis.svg`, and a person's edits in the
  viewer are saved into it.** The viewer shows the document the image carries;
  a save draws the image again in the same window-less Chromium (put up as the
  image is opened) and replaces it with the drawing and the document together,
  or, when it cannot be drawn, writes nothing and says why in a notice in the
  viewer without sending it again. A missing image is created carrying an
  empty canvas, drawn in that Chromium; where it cannot be drawn nothing is
  created and the call fails. One carrying no valid document is refused as a
  broken `.jis` is.
- **`export_image` writes a `.jis.png` / `.jis.svg`.** Named so, the output is
  the file on display as last saved (edits still being saved in the viewer are
  not in it), drawn in that window-less Chromium and written carrying its
  diagram, so `open_canvas` and the document tools can edit it. It is drawn
  whole, as the document tools redraw an image, beside the file on display, and replaces what is
  at the output; `scale`, `ids` and `isolate`, the file on display itself and
  any other directory are refused. It used to refuse every such name.
- **`open_canvas` takes `viewOnly`.** With `viewOnly: true` the user's window
  shows the file to look at only: it pans and zooms, draws no toolbar, and
  puts the file name, the "閲覧専用" mark and the host menu in a bar of its own
  above the canvas. Nothing in the window turns it back; the next
  `open_canvas` without it does (as does the desktop app's Open…). A drag under
  way is let go first, within a short wait. A window-less viewer ignores
  it, so the screen tools still select through one, but while the user's
  window is view-only `select_objects` and `capture_canvas`'s selection region
  are unreliable, and the reply says so. A viewer tab from an older build stays
  editable.
- **`get_interaction_status` says when the canvas that answered is in
  preview**, whoever put it there: nothing is edited there, and its selection
  stays empty.
- **`get_interaction_status` says when the user is placing a polyline's or
  polygon's vertices** one click at a time in the viewer, which the canvas now
  lets them do. Those vertices exist only in the viewer until the shape is
  finished, so the viewer holds a file arriving meanwhile, as it does during a
  drag, and takes it in once the shape is placed, which joins it as a new
  object. The AI may go on editing in the meantime.
- **The screen tools work on the `canvas` object the user has open**, and say
  so. A `canvas` object opened in the viewer is the canvas on screen until the
  user goes back: `get_interaction_status` names it, and every other screen
  tool, `capture_canvas` and `export_image` included, answers about its
  document in its own coordinates, with a note naming it. `get_view` names the
  `parentCanvasId` a shape needs to land in front of the user. An id held in
  another document than the one on screen is refused, naming where it is. A
  file write leaves the canvas open.
- **The viewer's shape library offers a `canvas` object**, so the user can place
  an empty one, not only the AI.
- **The viewer says what an edit would lose from the file.** A file holding
  something the viewer cannot take in (a key or a value it does not know, an old
  way of writing one) is drawn without it, and the first edit saved, by a person
  or a tool, drops it from the file or rewrites it. The viewer said nothing of
  it. A notice now says how many such pieces the file has, listed under its "Show
  details" button, and stays until it is closed; a save that loses them is told
  of too, naming the file, and so is a newer file that comes without them. The
  notice is not shown while the viewer is view-only.

### Changed

- **The viewer saves at the latest 3 seconds after an edit**, others following it
  or not. It used to wait for a pause of half a second, however long that took to
  come.
- **A `canvas` object's document counts as one value of it in `get_changes`
  and `undo`** (a known limit). An edit inside a canvas object reads as that
  canvas object changing; `undo` puts its whole document back, and is refused
  when anyone else has changed anything inside the same canvas object since.
  The document tools themselves reach the objects inside (`add_objects` with
  `parentCanvasId`, and the other changes listed in the engine's changelog).
  The viewer's merge goes object by object in there too: the user's unsaved
  edits and a file write inside one canvas object both stay, as do an edit
  inside it and a move of its frame, unless they are of the same object.
- **`export_image`'s reply for an SVG names what was drawn**, as it does for a
  PNG: `wrote <path> (SVG, N bytes): the whole drawing`.
- **A screen tool call on a large file is faster.** Before each call the server
  checks that the file on display is not caught half written, and it ran the
  whole document parser to find that out. It now checks the JSON syntax alone:
  on a file of 5,000 shapes and 5,000 connectors a `get_view` takes about 18 ms
  instead of 60. What counts as half written is unchanged.
- **A document tool refuses to take a shape past 1,000,000 px either way**,
  the write refused as a `diagnose_canvas` finding is, naming each value. It
  is judged by shape, so in a file already holding one, the other shapes and
  that shape itself (put back step by step, or moved further out) are still
  edited; `undo` is not checked, so a fix to one can be undone. The arguments
  that write a coordinate, size, offset or spacing say the same up front, and
  `add_ellipses` holds `cx` / `cy` / `rx` / `ry` to it.
- **`add_objects` refuses a `width` or `height` below 1, and `add_ellipses` an
  `rx` or `ry` below 0.5**, so neither makes a zero-size shape any more;
  `resize_objects` already held sizes to 1.
- **A shape with no `height`, turned or flipped vertically, stores `x` / `y`
  on its own top edge** (the side its first line is on), so a growing text
  moves its own bottom edge alone. `add_objects` still takes `x` / `y` as the
  top-left of the box before the turn and converts them; `set_rotation`,
  `resize_objects` and `set_height_mode` rewrite them so the shape stays where
  it is drawn. An existing file holding such a shape draws it somewhere else
  (see the engine's changelog).
- **`list_types` reports a connector's `geometry` as `"route"`.** It was
  `"poly"`, which now names the polygon and the polyline alone, the types
  whose `points` take curve handles.
- **`get_object_bounds`, `get_combined_bounds`, `list_objects`,
  `find_objects` and `set_positions` work on the box a rotated object occupies
  as drawn**, as `align_objects` / `distribute_objects` already did. A rotated
  shape used to be reported, found and placed by its box before the rotation;
  a box read back from `get_object_bounds` now leaves it where it is when handed
  to `set_positions`. Unrotated objects are measured as before, the box
  reported now rounded as stored coordinates are.
- **`resize_objects` keeps the top-left of the box `get_object_bounds`
  reports.** A rotated shape still takes `width` / `height` as its own before
  the rotation, but now stays where `get_object_bounds` put it instead of
  drifting; a group takes them as the size of the box it reports; a rotated or
  flipped text in `textLayout: "block"` no longer shifts when widened. The box
  a group ends at can miss the size asked for when it holds a shape rotated
  other than by a quarter turn, or a text, table or ER entity, which only
  move; read it back with `get_object_bounds`.
- **A host started only to draw an image counts as no canvas open.** The tools
  that need a viewer and `export_image` answer it as they answer no host at
  all, asking for `open_canvas` first.
- **`list_types` tells which transform fields each type carries.** Every type
  carries `transform: { turnAndFlip, aspectLock }`. `set_rotation` skips an
  object whose type has `turnAndFlip` false, and refuses a group holding one,
  unless it is a polygon or a polyline, which turns by its points, or a
  connector, which follows what it joins.
- **The viewer says a broken or missing file and a failed save over the canvas,
  not in a bar above it.** Each is now a notice at the bottom centre of the
  canvas, and the canvas no longer shifts down to make room for it. It still
  stays until it is resolved, and can meanwhile be minimized to a ⚠ mark that
  brings it back; one of another kind shows in full even then. What the parser
  found in a broken file, which used to fill the bar, is under the notice's
  "Show details" button. The notices that go on their own are drawn there too,
  for as long as before and at most five at once.

### Fixed

- **The viewer no longer writes to a file nobody edited.** Ctrl+S, opening
  another file and closing the window wrote the drawing out whenever its text
  differed from the file's. A file holding something the viewer cannot take in
  lost it that way, one laid out differently was reformatted, and one deleted in
  the meantime could be created again. Nor does it write once every edit has been
  undone, which did the same to such files.
- **A save whose answer alone was lost is not reported as failed once the viewer
  has seen the file hold it.** It said the save had failed and sent it again.
- **An edit undone after a save whose answer was lost is undone in the file too.**
  The save may have landed, and the file then kept the edit, which came back on
  screen without a word. A further edit of the same shape, which the file's
  version won over, is now saved on top. Where another writer has changed the
  shape since, the file's version still wins.
- **An edit refused because another file was open is saved once its own file is
  back on display.** It stayed on screen and out of the file until the next edit
  or Ctrl+S.
- **A failed save is no longer reported once the edit is undone.** With the
  drawing back to what the file holds there is nothing left to save, but the
  notice stayed up. After a save that got no answer it goes once the server has
  been reached again, since until then the file may hold the edit.
- **The viewer goes on saying what is wrong with the file once the canvas has
  failed to draw.** The bar shown in its place named that failure alone, so a
  broken file or a failed save went unsaid from then on. The bar now lists them
  too, and with them the edits that were not saved, which stay there rather than
  go on their own.
- **A resize in the viewer no longer leaves a shape 0 wide or 0 tall.** A
  handle dragged onto the opposite edge stops the shape at 1px.
- **`set_height_mode` keeps a rotated shape where it is drawn.** A rect turned
  90° and made taller used to slide sideways; the shape's own top edge, turned
  and flipped with it, now stays where it was.
- **`resize_objects` on a group scales its rotated shapes along their own
  axes.** A shape turned 90° in a group made twice as wide grew taller instead
  of wider, and moved off its place in the layout.
- **An image whose file is not a picture draws its placeholder in the viewer.**
  An `image` shape naming a file that was there but could not be decoded (text
  saved as `.png`, an SVG named `.png`, an empty file) drew nothing at all,
  where a missing file draws the placeholder box; it now draws the placeholder
  too. `diagnose_canvas` reports such a file as an error, judging it by its
  first bytes.
- **A window-less Chromium's throwaway profile is removed when it goes.** The
  removal ran as the browser's own process exited, while the processes it had
  started were still writing into the profile, so it failed and left about
  half a megabyte under the temporary directory each time, until a launch by
  a later server swept it. It is now tried again for a few seconds, and a server
  shutting down waits for it.
- **A path of the wrong kind is refused naming every kind the tools take.** The
  refusal listed only `.jis`, `.jis.json`, `.jiscribe` and `.jiscribe.json`; it
  now names `.jis.png` and `.jis.svg` too, and for a plain `.png` / `.svg` says
  that an image is read and edited only under those names.
- **`get_changes` says why its record does not reach back.** Every such answer
  blamed a restart or too many writes. A `since` that is no position it gave
  (`"bogus"`, say) is now answered as that; one from before what it still keeps
  says how many changes it keeps; and one of another epoch names the ways that
  comes about, `export_image` writing over the file among them.
- **A file that cannot be read is named in the error.** A directory where the
  file should be was answered `failed to read file: EISDIR: illegal operation on
a directory, read`, naming nothing; the path is now in the message whenever
  Node's own message leaves it out.
- **`diagnose_canvas` reports a shape whose text no height holds.** A shape
  stating no height — a `delay` too narrow for its text, say, which the engine
  used to derive thousands of pixels tall — is now an error naming the type,
  the width and the font size, so widen it or shorten the text.
- **Such a shape reads as the one-line box the viewer first draws it at.**
  `get_object_bounds`, `list_objects`, `get_combined_bounds` and the tools that
  place shapes by their boxes read its height as 0, and `resize_objects`
  refused to widen it ("both sides must be greater than 0"); they now read the
  one-line box, and widening it works.

## [0.13.0] - 2026-12-08

### Security

- **The bundled ws is now 8.23.1** (GHSA-37g9-w4hg-h9qr). A WebSocket peer
  sending pings faster than it read the pongs could grow the viewer host's
  memory without bound; the host lets a WebSocket in only from a client holding
  the session token, and never from a page on another origin, so no page from
  another site could have tried it.

### Added

- **`route_connectors` redraws the lines without moving a shape.** A quick
  draft, for after moving shapes or when speed matters: lines routed by hand
  read better. Each line gets the sides and the
  right-angled route that go around the other shapes, the labels below icons
  and container title bands without hugging their edges or a container's frame, staying inside the
  container both its ends stand in where it finds a way there, crossing and
  running along the other lines as little as it can; each
  line's label is moved to where it covers as little of any shape, and as few
  of the other labels and of the lines redrawn in the same call, as it can. A
  line ending on a container is drawn to the container's side. It runs once, so
  run it again after moving shapes. Give it
  lines, or shapes (a group or a container counting its contents) to redraw the
  lines among them, or nothing for every line. The reply names the lines it
  redrew, the ones it left as they were and why (a self loop, a line between
  a container and a shape inside it, an end on a rotated shape, an end on a
  declared connect point, overlapping shapes,
  no way through),
  and the ones it moved beneath a shape whose label they leave through.

- **`layout_objects` arranges objects automatically as a layered graph.** The
  lines between them decide the layers (a source before its targets), each layer
  is ordered to cut crossings, and every line between two placed objects is
  re-attached to the sides that now face each other, with a right-angled route
  around what lies between and room for its label. The direction (`TB`, `LR`,
  `BT` or `RL`) and the gaps are arguments; omit `ids` for the whole canvas. A
  group or a container shape is resized around what lies inside it, and the
  top-left corner the objects occupied together is kept. The AWS / Azure /
  Google Cloud icons, the pictograms and the flowchart markers that draw their
  text below the box are laid out with that label as part of them, so a label
  stays inside its container's border, clear of its neighbour's and of the
  lines. A line leaving or entering through
  its own shape's label is moved to just beneath that shape in the stacking
  order, so the label reads over it, and the reply names the lines it moved
  ("sent … back to just beneath the shape whose caption each runs under").

- **The viewer arranges the drawing and redraws its lines.** The new **Tidy
  up** section of the properties sidebar runs the same
  layout as `layout_objects` (top to bottom or left to right) on the selection,
  or with nothing selected on each part of the drawing joined by lines, and
  redraws the lines alone without moving a shape, as `route_connectors` does.
  Each run is one undo step.

- **`set_style` and `add_objects` take `labelFill`**, the background painted
  behind the label of a shape that draws its text below its box (actor, server,
  the AWS / Azure / Google Cloud icons, …). Omitted or `"auto"`, the label knocks
  out what runs under it in the page's color, or in the fill of the container
  or AWS group its center lies in; on any other type, a connector included,
  `set_style` names it as not supported by the type.
- **`diagnose_canvas` reports images a reader cannot see, and more.** An image whose
  file is missing, or whose `src` no host accepts, is an error; an image
  reached through a link out of the diagram's directory is a warning, since
  this server's viewer refuses it. It also warns about an `svg` referencing an
  internal id an earlier `svg` defines too, a line-start prohibition at a break
  the author typed in text nothing wraps, and a font measured by estimate
  because the canvas does not ship it.
- **`export_image` writes the drawing to an image file for a person.** It has
  the viewer draw the canvas on display — the whole drawing, or the extent of
  `ids` (with `isolate`, those objects alone) — to a PNG at `scale` (default 2,
  at most 8, the long edge capped at 8192 px) or an SVG, picked by the
  `output` extension, without the `.jis` source embedded. The image is not
  handed back to the AI: the result names the path and the size. `output` has
  to be under the directory of the `.jis` on display (checked through links)
  in a directory that exists; an image already there is replaced, but a name
  ending in `.jis.png` / `.jis.svg` is refused. Like `capture_canvas`, it
  needs a viewer.
- **`connect_many` places the label it draws.** An entry takes
  `labelPosition` and `labelOffset` as an `update_connectors` entry does, so a
  label lands where it should without a second call. Either one needs `label`
  text in the same entry.
- **`set_style`, `connect_many` and `update_connectors` size the arrowheads.**
  They take `arrowScale`, the factor on both heads of a polyline or connector
  (0.2 to 4, omitted = 1); a value outside the range is refused.
  `measure_visual_bounds` now counts the heads in.
- **`diagnose_canvas` warns about an arrowhead drawn over its line's bend.**
  Where a connector with `points`, or a polyline, turns closer to an end than
  that end's head is long, the head covers the corner and points off the line;
  the warning names the end, the two lengths and the fix: move the bend that
  far from the end (`update_connectors`) or the shapes apart.
  `route_connectors` can leave such a bend in a narrow gap, so it is no fix by
  itself.

- **`get_changes` tells the AI what changed in a file since it last asked.**
  One entry per write, oldest first, saying who made it (a person in the
  viewer, another session's tools, or another editor or program) and what it
  changed: the objects added, removed and moved, and for each changed key its
  value before and after (a long value cut short). A connector that only
  followed a shape it is attached to is listed apart, and a person's edit the
  viewer dropped because a tool changed the same object is named as dropped.
  The session's own tool writes are only counted. Without `since` it reads on
  from where this session last read; a `position` from a reply reads a range
  again. It works with no viewer open. The record is kept in the server
  process alone, so after a restart, or past what it keeps, the answer is that
  it does not reach back, and the file has to be read again.
  A person's save that leaves an object a tool wrote alone is not counted as
  their change to it.

- **Rounded connector corners.** `routing` in `connect_many` and
  `update_connectors` takes `"straightRounded"` and `"orthogonalRounded"`: the
  same path as `"straight"` and `"orthogonal"`, its corners drawn rounded. The
  viewer offers them in the routing menu, a self-loop the right-angled two.

- **Curved connectors.** `routing` in `connect_many` and `update_connectors`
  takes `"curved"`: a smooth curve through the connector's `points`, leaving
  each attached side square to it. `measure_connector_path` returns points along
  the curve for one, and every result now notes that a curved line's points
  are not its vertices, which are read from `points` (`get_object`). The viewer
  offers it in the routing menu.

### Changed

- **A line's label can have part of it styled, and lines its text up.**
  `set_text_styles` decorates a stretch of a connector's label as it does a
  shape's text, and fails on a line carrying no label; `set_style` gives the
  label `fontStyle`, `textDecoration`, `textAlign` and `fontFamily` too, and
  takes the decoration it sets off the stretches. On a line, `get_text`,
  `set_texts` and `set_text_styles` take `slot` omitted or `"label"` and refuse
  any other. `set_texts` keeps the decoration of the characters it leaves, and
  `get_text` / `list_objects` read a decorated label as its characters. A
  `.jis` whose label is written in runs needs this version or later.
- **`set_rotation` on a group turns what it holds**, about the group's centre,
  as turning the group in the viewer does; it used to write the group's angle
  and move nothing.
- **`delete_objects`, `remove_from_group`, `add_to_group` and `group_objects`
  dissolve a group they leave with one member**, as editing in the viewer
  does: that member takes the group's place, and the group's name, note and
  angle are gone with it. Grouping every member of a group dissolves the old
  one in favour of the new. The reply names each dissolved group ("… dissolved:
  a group left with one member gives its place to that member"), so an id held
  for it no longer finds anything.
- **A file holding an empty group or a group of one member opens.** The empty
  group is dropped and the group of one dissolved, its member taking its
  place; `diagnose_canvas` reports each as a warning, and the next write saves
  the file without them. A file with an empty group used to be refused as
  broken.
- **Breaking: `resize_objects` takes one entry per object.** It takes
  `entries: [{ id, width?, height? }]` in place of one `ids` list sharing one
  `width` / `height`, so each object gets a size of its own; to even several up,
  give every entry the same value. An id may appear only once, a group and an
  object inside it cannot be named together, an entry naming neither axis
  leaves that object as it is, and one refused entry still leaves every object
  unresized. The reply names each object with its new size.
- **Breaking: `add_ellipse` is now `add_ellipses`.** It takes
  `entries: [{ cx, cy, rx?, ry?, text? }]` beside `path`, adds every entry in
  one write that one `undo` takes back, and replies with each new id and the
  centre it was placed at.
- **The Icon and AWS sections of the shape library can show every icon.**
  **Show all ›** under either section opens all of it: the AWS icons in one
  section per AWS category, Compute first, and the Lucide icons in one section
  per Lucide category, Accounts & access first (an icon in several categories
  shows in each), with a search over that set alone and a back button to the
  library.
- **`capture_canvas` keeps up to 2576 px on the long edge**, up from 1400. A
  part named by `ids`, `rect` or the selection is drawn at full size (1 world
  unit to 1 px) and shrinks only past that edge.
- **The viewer's shape presets moved to a bar down the canvas's left edge.**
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
- **`diagnose_canvas` measures a markdown card's body as the viewer draws
  it.** While the file is open in the viewer and the viewer draws the same
  text as the file (a person's unsaved edits there included), each markdown
  card is measured on screen one at a time and a body that does not fit is an
  error on that card, naming the size it needs and the region it has; one that
  fits is no longer listed. Without a viewer, with another file on display, or
  from the first card the viewer cannot measure (no answer within 8 s, a tab
  too old to send the numbers, other text drawn), the cards are reported as
  not checked, as before.
- **`measure_rendered_text` measures a markdown card as the HTML it renders
  to** — headings, lists and spacing included — rather than as the plain text
  it holds, and reports no line count for it.
- **`measure_text` gives no verdict for a markdown card.** It still reports
  the plain-text lines and the content box, with a note that they are only a
  lower bound on the rendered body and that `measure_rendered_text` measures it
  as drawn; `jiscribe measure` answers the same way.
- **A markdown card reads as rendered in `capture_canvas` and in
  `export_image`'s PNG** — headings, lists, tables, code and math — rather
  than as plain text. `export_image`'s SVG still holds plain text.
- **`find_overlaps` is a measurement for when overlap is suspected, not a
  check to run after every edit.** Its description no longer asks for a call
  after `add_objects` and after each move, and says overlapping is allowed: a
  text on a shape, an icon on a card and a node in a container overlap on
  purpose. The reply drops its verdicts ("usually a layout mistake", "usually
  deliberate") and sorts the pairs into three groups, widest first within each:
  pairs whose boxes are identical (a shape placed twice, or a text sized to its
  shape), then partial overlaps, then pairs where one box contains the other.
  The containments are only counted unless the new `includeContained: true`
  asks for them, which lists them last and names which shape holds the other.
- **The tool descriptions are shorter.** The descriptions of the tools and of
  their arguments keep what a call depends on and drop reasons, examples and
  advice, so the tool list a client loads goes from some 33k tokens to some 24k.
  `connect_many` no longer lists the types an end attaches to and points to
  `list_types`, which says so per type; the note every screen tool carries is
  one sentence.
- **`get_interaction_status` says what work in progress means on this
  server.** It no longer claims a drag refuses or wipes out an edit, nor that an
  idle canvas is safe to write to. File edits do not wait for the user: the
  viewer holds a file arriving mid-edit and merges it object by object once
  they let go, the file winning where both changed the same object and the
  user's change to it dropped with a notice. So while a text is open the AI may
  edit other objects, and during a drag that changes the document it waits. The
  answer comes from one open viewer window.
- **`instructions` sends the AI to `get_interaction_status`** before it edits
  while a person may be at the viewer.
- **`undo` goes through after a person edited something else.** It takes back
  the session's own last change by reverting what that change did, object by
  object, on the file as it is now, so a person's edits to other objects stay.
  It is refused, changing nothing, only when someone has since changed what
  that change touched (the same object, the order of a container it reordered,
  a group it made or took something out of, a document setting it changed); the
  refusal names each of them and who changed it. A connector that only
  followed a shape a person moved does not stand in the way. It is also refused
  when taking the change back would add to what `diagnose_canvas` reports, as
  when a person has connected something to a shape the change added. Each
  session takes back its own changes only, and as many of them as the change
  record still holds.

### Removed

- **Breaking: the single-object tools are gone; their batch forms take one
  entry as well as many.** Use instead:
  - `add_object` → `add_objects`
  - `connect` → `connect_many`
  - `set_position` → `set_positions`
  - `resize_object` → `resize_objects`
  - `set_points` → `set_points_many`
  - `set_text` → `set_texts`
  - `set_text_style` → `set_text_styles`
  - `update_connector` → `update_connectors`
  - `dissolve_group` → `dissolve_groups`
  - `add_rect` → `add_objects` with `type: "rect"`. An entry giving no `width` /
    `height` takes the rect's own default of 100 x 100, not the 160 x 80
    `add_rect` gave
  - `add_ellipse` → `add_ellipses` (see Changed)
- **A placed icon no longer offers to change its icon.** The floating menu's
  icon picker and the properties sidebar's Icon section are gone for AWS and
  Lucide icons; place the icon you want from the shape library instead. The
  icon a file names can still be changed by editing the file.
- The floating menu's **…** button. Open the properties sidebar from the top
  bar instead.
- **Breaking: `to_svg` is gone.** `export_image` with an `.svg` `output` writes
  the same markup, without the `.jis` source, to a file.

### Fixed

- **The package ships `THIRD-PARTY-NOTICES.txt`.** It bundles third-party code
  into the server and the viewer, the viewer's fonts, and the drawings of the
  AWS, Azure and Google Cloud icons, yet carried only its own MIT license. The
  notices now reproduce each bundled package's license and the terms the icons
  are redistributed under, which the MIT license does not cover.
- **`list_types` answers before the file exists.** It lists the shape set, not
  the drawing, yet it read the file it was given and failed with `ENOENT` when
  `open_canvas` had not created it yet. Now it answers without reading the file
  (and still without creating it), so a file that does not parse no longer
  stops it either; the `path` is checked as before.
- **A document tool on a file that does not exist yet points at `open_canvas`.**
  `get_object`, `add_objects`, `diagnose_canvas` and the rest of the tools that
  take a `path` passed the raw `ENOENT` through; now the error says the file
  does not exist yet and that `open_canvas` creates it as an empty canvas.
- **Panning or area-selecting through a file switch is no longer reported as a
  lost drag.** When `open_canvas` moved the viewer to another file mid-drag,
  every drag was named in the "not saved" notice, and the switch waited up to
  1.5 s for it to be let go. Now only a drag that edits the drawing (moving,
  resizing, a connector, a menu slider and the like) is; panning the view and
  an area selection change nothing in the file, so they pass without either.

## [0.12.2] - 2026-10-25

### Security

- **The viewer page carries a Content-Security-Policy.** It lets the page's own
  folded-in script run (named by hash), its inline styles apply, its fonts load
  from the host and its WebSocket and image reads reach the host, and nothing
  else: no other script, and no request to another origin. Markup a drawing
  brings to the page, however it got past the canvas's sanitizing, can then
  neither run nor have the browser fetch a URL of the file author's choosing.

### Added

- **`set_meta` names a document, or one object in it, and says what it is
  about.** Without `id` it writes the `.jis` root's `meta`; with `id` that
  object's, a group or a connector included (`name` / `description`; a field
  left out is kept, null drops it); nothing is drawn from either.
  `describe_canvas` now returns the document's own fields ahead of `root`.
  85 tools in all.
- **`capture_canvas` takes a region**: the current selection
  (`target: "selection"`), the objects named by `ids`, or a world `rect`, so one
  part of a large drawing comes back at a resolution the AI can read. Nothing
  given still captures the whole drawing. The result now says which world rect
  the image covers and its pixel size, so a spot in it can be turned into a
  world point for `hit_test`. `fit_view` takes the same `ids`, framing what
  those objects draw.
- **`capture_canvas` takes `isolate`.** By default a region crops, so whatever
  else lies inside it is in the picture; with `ids` or `target: "selection"`,
  `isolate: true` draws only the objects named, with their descendants and the
  connectors whose attached ends are all on them. Given with a `rect`,
  `target: "all"` or no region, it is refused with an `error:` rather than
  ignored.
- **The host can offer the viewer actions of the process that owns it.** An
  embedding app (the desktop one) hands `createJiscribeMcpRuntime` a callback
  per action it offers, `openFile` (its file open dialog) or `quit`;
  `GET /api/session` lists the offered names beside the token, and the viewer
  asks for one with `POST /api/action`, guarded exactly as a write is (same
  origin, this host's token). This server offers none, so nothing changes for a
  stdio client.
- **The canvas viewer draws a small host menu** (「開く…」, 「終了」) in the
  toolbar's file section when the host announces those actions on
  `GET /api/session`, and asks for them through `POST /api/action`; a browser
  viewer, whose host offers none, looks as before.

### Changed

- **`get_interaction_status` names the kind of drag in progress.** A drag that
  is neither a move nor a transform used to be reported as `"other"`; it is now
  named as what it is — `"marquee"`, `"pan"`, `"connector"`, `"vertex"` and so
  on, or `"inert"` for a drag nothing acts on.

## [0.12.1] - 2026-10-20

### Added

- **`table_set_text_style` decorates part of a cell's text**, as
  `set_text_style` does for one object's: the stretch is named by `match`
  (with `occurrence` counted within each cell), and cells of the range that do
  not hold it are left as they are. 84 tools in all.

### Changed

- **`table_set_cell_style` overrides what part of a cell's text set for the
  same property**, as `set_style` does on a shape's text and as styling a cell
  in the viewer already did; before, a stretch styled on its own kept its
  styling.

### Security

- **The bundled MCP SDK is now 1.32.1** (with hono 4.13.13 and fast-uri 3.1.8
  under it). The SDK advisory concerns its OAuth client sending credentials to
  an authorization server the MCP server picks; this server speaks stdio and
  uses no OAuth client, so it was not exposed.

## [0.12.0] - 2026-10-19

### Added

- **Tools for tables, ER entities and UML records, 83 tools in all.** Seven
  `table_*` tools read a table and edit its tracks, cells and their styles; six
  `er_entity_*` tools read an entity and edit its columns, texts and their
  styles, moving the relationship lines attached to a column along with it; and
  `record_set_compartments` sets a record's compartments and fits its height to
  them. Each takes `path` and the `id` of the object it acts on, and is taken
  back by `undo`. The text tools and `set_style` point to them when they cannot
  reach a type's texts, and `list_types` lists them under `tools`.
- **`connect` and the other connector tools attach an end to a connect point
  a type declares**, such as an ER entity's `col:<index>:left` /
  `col:<index>:right`: the anchors take any id instead of the five built-in
  ones, and an id the object does not offer is refused with the ones it does.
  `diagnose_canvas` warns about an end on a point its object no longer offers,
  which is drawn at the object's center.
- **`diagnose_canvas` reports a record too short for its rows**, which it used
  to call valid while the bottom rows were drawn past the box.

### Fixed

- **A screen tool sees the writes sent before it.** `capture_canvas`, `fit_view`,
  `find_overlaps`, the `measure_*` tools and the rest of the sixteen that ask the
  viewer were answered against whatever the page was drawing, and the page heard
  of a tool's write only when the host's file watch next polled, 300 ms later at
  most. A capture sent right after `set_style` — or in the same batch, which a
  client is free to do — could come back without the style. Now a screen tool
  waits for the file calls that arrived before it to finish, the host sends the
  file on display to the viewer then and there, and the viewer answers only
  once it has drawn that version. When it cannot within five seconds (a person
  holding a drag keeps the file waiting until they let go) or the file does not
  parse, the tool returns an `error:` saying so rather than a stale answer.

- **A headless Chromium that dies as it starts is reported at once, with what
  it said.** `open_canvas` with `headless: true` read a browser's death on a
  signal (how a Chromium that cannot set up its sandbox goes down) as nothing
  at all, so it waited the full twenty seconds for a page that was never
  coming, tried no other Chromium, and then said only that the page never
  connected back — with the browser's own stderr thrown away. Now a browser
  gone within the launch window drops to the next candidate whether it left
  with a code or on a signal, and the `error:` names the signal and carries the
  first lines the browser wrote, minus its stack trace (`No usable sandbox!`
  arrives as such). (#49)

## [0.11.0] - 2026-09-29

### Security

- **The viewer's host checks who is talking to it.** It answered any page a
  browser had open: a WebSocket from another origin was handed the open
  diagram in full and could answer the AI's on-screen queries (capture,
  selection, measurement) with whatever it liked, and a page that had rebound
  its DNS name to `127.0.0.1` could write any file under the diagram's
  directory through the file API. Now the `Host` header has to be one of
  `localhost` / `127.0.0.1` / `[::1]`, an `Origin` has to be the host's own,
  and every WebSocket and every write carries a session token the page
  fetches from the new `GET /api/session`. Writes are accepted only for the
  file on display and are capped at 16 MiB; image responses carry a sandbox
  CSP so an SVG in the workspace cannot run script on the host's origin; the
  workspace boundary is checked through `realpath`, so a symbolic link cannot
  lead a read or a write outside it.
- **Every tool that takes `path` applies the same rule.** The 46 document
  tools from `@jiscribe/ai-tools` accepted a relative path and resolved it
  against the MCP process's working directory, while `add_rect` and
  `diagnose_canvas` refused the same argument. All of them now require an
  absolute path naming a `.jis` / `.jis.json` / `.jiscribe` /
  `.jiscribe.json` file, so a tool can no longer be talked into creating or
  overwriting a file of another kind. **This is a breaking change**: a prompt
  or client that passed a relative path, or a file not named that way, is
  refused.
- The viewer's write is parsed as a canvas document before it lands, the way
  the tools' writes are, and refused with 422 otherwise.
- A malformed `Host` header no longer takes the MCP process down (the URL was
  built outside the handler's error path). The temporary file an atomic write
  goes through is created with the destination's own mode rather than the
  umask default.

### Fixed

- **An object of a type this server does not ship survives an edit.** A
  shape from a plugin the server lacks, or from a newer version, was dropped
  from the file by any tool that wrote it back — `add_rect` replied only
  `added rect ...` — and `undo` could not bring it back, since the history
  held the document without it; saving from the viewer lost it the same way.
  Only `diagnose_canvas` said so, as "will be dropped on save". Such an object
  is now kept exactly as written, in its place among its siblings, through
  every tool, `undo` and the viewer. The viewer does not draw it, and a
  connector attached to it is kept too, undrawn. `list_objects` and
  `find_objects` show it flagged `unknownType`, with the box its
  `x` / `y` / `width` / `height` state; `delete_objects`, `reorder_objects`
  and the group tools act on it, while a tool that would edit what is inside
  it (moving, resizing, styling) refuses or skips it and says why.
  `diagnose_canvas` now reports it as `Object type "…" is not a type this
build knows: the object is kept as it is but not drawn.`
- **A tool no longer leaves a file that `diagnose_canvas` reports on.** A call
  could succeed and write a field the type does not hold, which the drawing
  then ignores: `add_object` / `add_objects` stored a `text` on `lucideIcon`,
  `polygon` and `polyline` (the very types `set_text` and `get_text` call
  textless), and `set_text_style` turned a markdown body into styled runs
  where the renderer takes a plain string only. Both are now
  refused with an error naming why, and the file is left as it was. Behind
  them, every write-back runs the validator `diagnose_canvas` runs and refuses
  a document carrying a finding the file did not have when the tool read it.
  The comparison is against the file as it was, so one already carrying a
  finding of its own (an object of a type this build does not ship) stays
  editable, and that object is written back untouched. A property or enum
  value the format does not know is not kept that way: it is dropped on the
  write (see Changed). The check costs one
  validation per write — about 15 ms at 200 objects and 140 ms at 2,000 — and
  a second one only when the file holds contents this server has not seen
  (the first edit of it, or one after someone else wrote it).
- **A person's edit and a write from elsewhere to the same file both land.**
  A write from the AI or another window replaced the viewer's document
  outright: a drag still inside the 500 ms save debounce, or an edit whose
  save had failed, was drawn over and never reached the file; and any write —
  even to an object nobody was touching — closed the text editor and cut off a
  drag in progress, so typed text and the drag went nowhere. The viewer now
  merges the edits the file does not hold yet onto the newer file, object by
  object at every depth, with group membership, stacking order and the
  document's own fields (background, view) merged apart; the result is drawn
  and written under the newer revision. Where both sides changed the same
  object, or one deleted what the other changed, the file wins and a notice
  names what of the person's was not saved — by the text on the object, or
  its type where it has none, rather than by its id (a UUID for a pasted
  object), and as a count past three. That notice, like the one for an edit
  lost to a file switch, goes on its own after six seconds: it reports
  something that happened, and left in the error bar it stayed up for good
  once nothing more changed, looking like a failure still going on. The error
  bar is kept for what lasts until it is resolved — a broken or missing file,
  a write that failed. While a drag, a resize or the
  text editor is under way, a newer file is held back and taken in once the
  person lets go. A save refused because the file had moved on (412) is no
  longer reported as lost: the newer file follows, and the edit is merged
  onto it.
- **An edit whose save failed on the way is sent again.** When the viewer's
  write did not reach the host (the network dropped, the host was restarting
  or answered with a 5xx), the error bar said so but nothing ever sent the
  edit again, even after the connection came back; and the next change to the
  same file from outside drew over the edit and cleared the error, so it was
  lost without a word. The viewer now remembers edits the file does not hold
  yet, sends them again on a backoff (1 s doubling to 10 s) and at once when
  its connection comes back, and says so in the error bar while it does. A
  refusal about the write itself — a conflict, a host restarted since (401),
  another file on display (409), a file that may not be written to (now 403
  rather than 500), an invalid document — is shown and not sent again.
- **A file put back as it was brings the viewer back.** When a `.jis` that
  had been broken, deleted or unreadable was restored byte for byte (an
  editor or git rewriting the same content, a writer caught half way through
  by the host's poll), the viewer took it for its own save coming back: the
  error stayed up for good, and after a broken file every edit made in the
  page was quietly never saved, until the next change from outside threw
  those edits away. The same text after such an error now clears it, and
  edits made in the meantime — made on that very text — are written out. A
  broken file replaced by different content draws that content, with the
  edits made while it was broken merged onto it. The host also
  sends a file that went missing and came back with its old content, which it
  used to hold back as already known.
- **One file named two ways is one file.** The per-file lock and the undo
  history were keyed by the path as written, so a file reached both directly
  and through a linked directory (`/tmp` against `/private/tmp` on macOS, a
  symlinked project) was two files to the server: parallel additions through
  both spellings all reported success while about half of them were lost, and
  `undo` through the other spelling found nothing to take back. Every `path`
  is now resolved through its symbolic links, and that is what is locked,
  remembered, read and written. A `.jis` that is itself a link is updated
  where it leads instead of being replaced by a plain file, and a
  canvas-named link to another kind of file is refused rather than read.
- **A malformed WebSocket frame no longer kills the server.** A frame the
  viewer's host could not accept (one over 16 MiB, a bad opcode, text that is
  not UTF-8) was raised as an uncaught error, taking the host, the undo
  history and the MCP session down together. Such a socket is now closed on
  its own and everything else keeps running.
- **A read-only `.jis` is no longer overwritten.** A write replaces the file
  by renaming a temporary one over it, which only the directory's permission
  governs, so a file made read-only was replaced all the same. It is now
  refused with `EACCES`, as a direct write would be.
- **`undo` takes back `add_rect` and `add_ellipse`.** They wrote around the
  undo history, so an `undo` after either was refused as "the canvas changed
  after your last edit", and the steps before it were out of reach as well.
  Both now go through the same path as `add_object`; `add_ellipse` reports the
  center it was given alongside the top-left the document holds.
- A write-back that failed (a full disk, a read-only directory) left the undo
  history one step ahead of the file, refusing every later `undo` for the
  same reason. The history is put back when the write fails.
- Two `open_canvas` calls arriving together could start two hosts and leave
  one running with nothing pointing at it; the two tools that own the host now
  run one at a time.
- **A person's save reaches the other windows.** The host recorded it only to
  cancel its own echo, so a headless window the AI looks through, or a second
  tab, kept drawing the diagram as it was before the edit and `capture_canvas`
  returned a stale picture.
- **Edits a person is still holding are written out before the file on
  display changes.** `open_canvas` on another file (or another directory) now
  asks every window to save first and waits for the answers, instead of moving
  on while a debounced save was on its way and refusing it. `close_canvas`
  likewise waits for a write already in flight.
- **Switching to a file in another directory no longer opens a second
  window.** The window the previous host had reconnects on its own, so the new
  host waits for it before deciding to open one, visible or headless.
- **Opening a second new file in the same directory left the viewer on the
  first.** Two freshly created files hold the same empty canvas, and the viewer
  took the second's text for the echo of its own save; from then on its saves
  named the first file and were refused. It now checks the file name as well.
- **Ctrl+Z after switching to a same-named file in another directory no
  longer writes the previous file into it.** The viewer knew a document by its
  path relative to the directory served, which a file of the same name in
  another directory shares, so the canvas kept the previous file's undo
  history and an undo wrote that file's content over the new one. A document
  is now also known by the host that sent it (its session token), and the
  viewer writes it back to that host alone; a reconnect to the same host keeps
  the history.
- **A drag released as `open_canvas` moves to another file no longer lands in
  that file.** The canvas hands a commit over a frame or two after the release,
  which could be after the viewer had answered the host's flush and taken the
  next file; the debounced save then wrote the previous file's objects into the
  new one (same directory), or was refused (another directory). The viewer now
  waits for the canvas to hand over what it is holding before it answers the
  flush, so the edit reaches its own file; one that still arrives after the
  switch is not written anywhere and the error bar names the file it was lost
  from. A drag still held when the flush comes is given up to 1.5 seconds to be
  let go and is then saved the same way. What the switch still takes — text
  being typed in the editor, a drag held past that, which the canvas drops as
  it takes the next file — is named in the error bar as well instead of
  vanishing, and an edit the host refuses because the page's file is no longer
  on display (or, across directories, because it came from the host that has
  gone) reads as that same one message rather than a raw "invalid session
  token" ahead of it.
- **A person's save and the AI's write no longer overwrite each other
  unnoticed.** The viewer's write carried no version and bypassed the lock
  the tools take, so whichever landed last won and the other edit vanished.
  Every `openCanvas` / `docChanged` frame now carries the file's revision
  (its SHA-256), the write names it in `If-Match`, and the host checks it
  under the same per-file lock: a save behind the file is refused with 412
  and the window takes the newer document. The `saved` frame is gone; the
  host broadcasts the change itself. A write from outside the lock — the AI
  saving the file directly, or an editor — that lands between that check and
  the save's rename is no longer replaced unseen either: the save, and a
  tool's write-back the same way, looks at the file once more right before
  the rename and is refused if it has changed, keeping that write. A refused
  save is always followed by the file it was refused over, which the window
  merges its edits onto: a change undone before the host's poll (every
  300 ms) used to be seen by the save alone, and the edit then sat unsaved
  with nothing on screen until the next one. A file that holds the revision
  the save names again once it is looked at — rewritten with the same bytes,
  or caught half way through such a rewrite — takes the save instead of
  refusing it, the host looking again for up to 500 ms; one that will not hold
  still that long is answered with 503, which the viewer sends again. The
  host's watch waits the same way before it passes on a file it catches half
  written, so a writer that saves in pieces no longer flashes the broken-file
  error; a file that stays broken is still reported.
- Two `open_canvas` calls on different files arriving together could leave
  the host showing one file while watching the other; opening is now
  serialised. Two headless opens arriving together no longer start two
  browsers.
- The viewer keeps its window when the canvas throws while drawing (a headless
  one closes itself, since nobody can see the message), refuses to save while
  the file on disk does not parse (an outside editor mid-edit would have been
  overwritten with the last good document), and draws its error bar in the
  canvas theme's colours instead of a fixed dark scheme.
- The URL `open_canvas` returns is `http://127.0.0.1:<port>`, the address the
  host binds, rather than `localhost`.
- The throwaway profile a headless browser runs on is created by the host
  (`mkdtemp`, owner-only) and records its owner; profiles left behind by a
  killed server of any pid are swept, not only those of the current one.
- The published package carries its `LICENSE`; `--watch` builds stage the
  runtime files `diagnose_canvas` and text measurement read; the inlined
  viewer script escapes `<!--` as well as `</script`.
- A `HEAD` request is answered as `GET` is, without the body, wherever `GET`
  is served (the viewer page, its fonts, an image, the session token); it
  used to be a 404.
- **Ctrl+S (Cmd+S) in the viewer no longer opens the browser's Save Page
  dialog.** It writes out a pending edit at once and briefly shows that
  changes are saved automatically.

### Changed

- **`diagnose_canvas` reports a field written in a form the format no longer
  uses.** A `markdown` body written as styled runs, or a text written as an empty
  list of runs, used to keep the file from opening. Both are now read as the text
  they stand for — the runs' plain text, an empty text — and reported as a
  warning saying so; the next tool that writes the file writes the current form.
- **`diagnose_canvas` no longer runs the JSON schema.** The canvas parser — the
  thing that opens the file — reports everything the schema did, at every depth,
  so a document is checked once instead of twice and a single finding is no
  longer reported in two spellings. What the schema refused outright is now a
  warning where the document still opens: an unknown property, an unknown enum
  value, an object of a type this build does not ship. The document loads, and
  the field is gone from the file the next time it is saved. In exchange, a
  write-back is refused when it would add **any** finding the file did not have,
  warnings included: a value the parser only warns about is one the next save
  drops, which is the loss the refusal exists to prevent.
- **`diagnose_canvas` now names a property the shape does not have.** A
  misspelling, or a style a type does not take, used to pass the parser without
  a word and be dropped on the way to the drawing — the value sat in the file
  looking as though it had taken effect, and vanished the next time a tool wrote
  the file. It is now reported as a warning that says the field was ignored and
  will be dropped on save, and any tool that writes the file does drop it. The
  document still opens either way. The same goes for a property inside a text
  run or slot, a polyline's point, a connector's endpoint, anchor or label, and
  at the document root, in `view` and in `view.padding`.
- **A broken value is refused rather than dropped.** An enum field holding
  something other than a string (`"textAlign": 1`) used to be dropped with a
  warning and the document opened without it; a text slot whose id is a plain
  number (`"0"`) used to vanish on load. `diagnose_canvas` now reports both as
  errors, and `$schema` and `meta` (with its `name` / `description` /
  `reference`) are held to their types the same way.
- **A viewer window left open from 0.10.0 or earlier cannot reconnect to this
  release.** It carries neither the session token nor the revision the host now
  demands. Close it; `open_canvas` opens a new one.
- **The host waits an hour, not five seconds, for a viewer to come back.** A
  browser puts a window left in the background to sleep and the page reconnects
  only when the person returns to it; by then the host had shut down and the
  canvas had to be opened again. The port is still released when the MCP client
  disconnects or on `close_canvas`.

## [0.10.0] - 2026-09-15

The AI can now fetch the drawing guide instead of being expected to know it, and
it can be given a canvas to look at without a window appearing on anyone's
screen. Validation has one entry point rather than two.

### Added

- **`read_drawing_guide` hands over the prose the tool declarations cannot
  carry** — `"drawing"` for what the canvas holds and how to draw on it well,
  `"json-format"` for editing a `.jis` file directly rather than through the
  tools. It is fetched on demand because it is far too large to sit in the
  context for a whole session.
- **The handshake carries `instructions`.** They describe this server alone —
  that files are named by absolute path, which tools need a viewer, where
  validation starts, how far `undo` reaches — and deliberately leave the canvas
  itself to the guide above.
- **`open_canvas` takes `headless`.** With `headless: true` it opens a
  window-less Chromium, so the 16 screen-side tools have something to work with
  while the user's screen stays as it is. It names a Chromium executable
  directly and never falls back to a browser tab, since no default browser has a
  headless mode; with none installed it says so rather than leaving the AI blind.
  A headless window counts as a viewer for the host's lifetime, and a later plain
  `open_canvas` still puts a visible window up.
- **Registration for Codex and GitHub Copilot** alongside Claude Code, in the
  README. Note that VSCode calls the server map `servers` where everyone else
  calls it `mcpServers`.

### Removed

- **`validate_canvas`.** Use **`diagnose_canvas`**, which takes the same `path`
  and reports everything the old tool did plus the drawing problems a schema
  cannot see, such as text overflowing its shape. `validate_canvas` took the
  whole document as an argument, which spent context to say less. **This is a
  breaking change**: a client pinned to 0.9.0, or a prompt that names the tool,
  will not find it.

### Changed

- Tool descriptions and messages say `.jis` throughout. The longer spellings
  (`.jis.json`, `.jiscribe`, `.jiscribe.json`) are still read.
- The bundled guides carry the version they were generated at, so a client can
  tell a newer set from an older one.
- The tool count is unchanged at 69 — `read_drawing_guide` takes the place
  `validate_canvas` left.

## [0.9.0] - 2026-08-30

First release on npm.

An MCP server that hands the Jiscribe canvas tool set to an AI over stdio and
opens a local viewer beside it, so a person can watch a drawing take shape and
correct it by hand while the AI works. The `.jis` file on disk is the only
source of truth: the AI edits it through tools that name a path, the host
mirrors it into the viewer, and anything a person changes there is written back
for the AI's next read.

69 tools in three families — seven of the server's own, 46 that a document alone
can answer, and 16 that only a canvas on screen can. The viewer opens as a
Chromium app-mode window and the host's lifetime follows it.

Node 22 or newer is all that is required: the published package carries the
server, the viewer, and the files the text measurement needs at runtime.

> 🌐 日本語版: [14-page-documents.ja.md](./14-page-documents.ja.md)

# Page Documents

A `.jis` whose `root` holds one `page` is a document of text rather than a drawing. What
the file holds, and what is refused in it, is in
[Data Model and Persistence](./03-data-model-and-persistence.md); this document is about
how `<Canvas>` shows one and has it written. Under `viewOnly` it is there to be read: the
text can be selected, copied and scrolled, and its links open.

## A screen of its own

A page has no positions, no camera and no shapes, and a canvas is made of little else.
Text flowing from one paragraph into the next is what a browser lays out by itself, and
what the text editor of a shape, one box at a time, does not do. So a page document is
not an object drawn on a canvas but another screen under the same component:

| Screen                             | Shows           | State                                                                    |
| ---------------------------------- | --------------- | ------------------------------------------------------------------------ |
| `CanvasFile` (`controllers/`)      | a drawing       | `canvasFileReducer` (see [State Update Flow](./06-state-update-flow.md)) |
| `PageScreen` (`controllers/page/`) | a page document | ProseMirror's `EditorState`                                              |

`Canvas` picks between them for the `doc` it is given (`resolveFileScreenKind`), and is
what stays when a document changes from the one kind to the other, as when the file is
rewritten outside. The new screen starts as a file just opened, with these exceptions:

- **The handle** the host took from the `ref` is one object throughout and passes each
  call on to the screen in sight (`createCanvasFileHandle`).
- **`onCommit`** is closed to a screen that has left (`useShownScreenCommit`): a canvas
  delivers the save it holds back as it unmounts, which would overwrite the document that
  replaced it.
- **`initialConfig`** is the one of the mount, without its `viewport`, which was for the
  document it came with, and with the sidebars as the person left them (`useFileScreen`).
- **The focus** goes to the new screen only when the old one had it, and only while the
  browser window has it. It is asked while the change is rendered: once React has taken the
  old screen off the page, `document.activeElement` is `body` already.
- **`onSelectionChange([])`** is told once when something was selected
  (`useSelectionReport`).
- **The notices** stay up: `Canvas` holds them (`useCanvasNotices`), and the screen in
  sight draws them.

**A host whose `initialConfig.objectTypes` leaves out `page`** gets the canvas for a page
document too, an empty one: the page is held there as an opaque object and written back
whole. That canvas is view-only whatever the host passes, since a shape drawn on it would
be saved beside the page, and the parser refuses such a file. Nor does it save anything:
going view-only commits a text edit open in the drawing before, and by the time that save
is delivered the document on the canvas is the page.

## The folder

```
packages/canvas/src/controllers/page/
├── PageScreen.tsx          # the screen: the frame, what scrolls in it, the column of text
├── PageScreenStyled.ts     # their styles, and those of every kind of paragraph
├── createPageHandle.ts     # what the imperative handle answers for a page
├── pageDomAttributes.ts    # the data attributes the blocks carry
├── resolveParagraphFace.ts # the font face of a kind
├── editor/                 # all that knows ProseMirror: schema, paragraph ↔ node, plugins, input
│   └── commands/           # what the keys, a paste and a drop change, each as one transaction
└── hooks/                  # the page kept in step with the host's document, scrolling
```

Two boundaries are held by ESLint (`pageScreenFences` in `eslint.config.js`):

- `prosemirror-*` is imported in `page/editor/` alone, types included. The rest asks
  `PageEditor` (`createPageEditor`), which speaks of the page document.
- `page/` takes no value from `reducer/`, `gestures/`, `file/`, `registries/` or
  `states/`: they work on a canvas's state, which a page has none of.

## The state

ProseMirror holds the text and draws it; React renders the frame around it and no
paragraph. A paragraph becomes one node (`convertBlockToNode`), kept per paragraph object
(`readCachedBlockNode`), so that a new version of the file costs what changed in it. The way
back is kept too (`readCachedNodeBlock`): a paragraph nobody touched is handed over as the
very object it came as, whatever defaults its file spells out.

Documents come in through `usePageEditor`, told apart by the same `classifyHostDoc` as on
a canvas ([External Sync](./07-external-sync.md)). Another document (`docLoadId`) replaces
the page and shows it from the top, with an empty history. An edit from outside replaces the
one run of blocks the two versions differ in (`applyPageDoc`) and is one undo step. The
scroll position stays, and what is selected is found again by the ids of its paragraphs and,
inside one, by the letters that did not change (`followSelection`), so that what is typed
next goes into the words the person had the caret in.

What the file leaves out is filled in for the screen and not written to it: a paragraph
without a `kind` is a body paragraph (`DEFAULT_PARAGRAPH_KIND`), and a page without
children shows one empty paragraph.

## Writing

Every change goes through the view's one `dispatchTransaction`, which applies it and then
hands the document over (`deliver` in `createPageEditor`): at once, one commit a letter. A
host cannot lose what it already has. What the last hand-over left, and what came in last, is
the version the page is compared with; a page equal to it is not handed over again.

**A word composed with an IME** is held back until it ends, and everything else waits with
it: a document from outside, a paste, `viewOnly` being turned on. `createCompositionOwner`
says when it ends, by the events of the text alone: two microtasks after `compositionend`,
ProseMirror reading the screen in the first; or after `blur`, WebKit sending no
`compositionend` for a focus taken away; or at a key that is no part of one.
`view.composing` stays true too long to be asked, and a timer would always end inside the
next word. At the end the document held back is taken in first, since handing the word over
before would overwrite it. It is merged block by block (`mergePageBlocks`): what changed on
one side only is kept, and where both changed the same paragraph the word gives way, which
the person is told (`pageInputLost`).

**The history** is ProseMirror's. One function answers Ctrl+Z, the browser's own menu
(`beforeinput`) and, but for asking the host's `onUndo` first, the handle. Letters typed in a
row are one step, paragraphs begun and joined between them included; a paste, a cut, a drop
and a change of a paragraph's kind or level are each one by itself (`markOwnStep`).
`undoStepKey` tells a host the same (`createUndoStepKeys`).

**Keys and pastes** are handled here where ProseMirror's defaults would do something else.
Enter, Backspace and Delete are functions from a state to a transaction (`commands/`). What
is pasted or dropped comes in as plain text, a paragraph a line; shapes copied on a canvas
and files are not taken. Selected text dragged elsewhere on the page is moved whole, with the
ids and `meta` of its paragraphs. A plugin gives new paragraphs their ids and tells doubles
apart (`createParagraphRepairPlugin`).

**The focus.** The Tab key stops at the frame around the page and goes past the text, in
which it is a key like any other. Enter on the frame goes into the text, Escape out of it.

## What the screen promises

- **Looks come from `@jiscribe/doc`**: sizes, weights and indents from `PARAGRAPH_LOOKS`,
  spaces from `calcParagraphSpaceBefore`, a run's style as on a canvas
  (`resolveTextRunCss`). The CSS restates none of them.
- **Marks and numbers are no text.** `calcParagraphMarkers` works them out from the order,
  a plugin writes them to the block's element, and `::before` draws them, so they are
  neither selected nor copied. The plugin writes the attribute itself after a change that
  can move one (`createParagraphMarkerPlugin`), no decorations, whose cost grows with the
  square of the blocks that have one. The outline of blocks a program selected is written
  the same way (`createSelectionMarkPlugin`), and `createTextBlockView` has ProseMirror
  pass over both.
- **The elements are real ones**: `h1` for a title, `h2` to `h4` for the headings, `pre`
  for code, `p` for the rest. The text is a named `textbox`; under `viewOnly` the element
  that scrolls is a named region that takes the focus, and the browser's own keys scroll it.
- **Nothing inside the text has a `position`, an `opacity` or a `transform`.** WebKit draws
  such text in the wrong place inside an SVG's `foreignObject`, and a page is to be shown in
  a drawing one day.
- **Text shows once its fonts have come**, as on a canvas (`useDocFonts`, see
  [Rendering and Theme](./08-rendering-and-theme.md)).
- **The paper** is the document's `background`, or the theme's canvas color. The ink is the
  theme's either way, so a `background` chosen for one theme can be hard to read in the
  other, as on a canvas.
- **A block of an unknown type** is a box with the name of its type. It can be selected and
  deleted, and nothing in it changed: what is typed while it is selected is refused, a word
  composed over it included (`createSelectedBlockPlugin`).
- **The handle answers for what a page has.** The camera is the scroll position at zoom 1,
  in px from the page's top left corner; the selection is of blocks; there is no
  measurement or image, and `isBusy` is always false (`CanvasHandle` in
  `controllers/handles/CanvasHandle.ts` and the namespaces it names have the details).
- **The host's notices are drawn over it** as over a canvas, outside the element that
  scrolls (`PageOverlay`). The toolbar and its host `slot`s are not drawn: what a host
  keeps there it has to show beside `<Canvas>`.

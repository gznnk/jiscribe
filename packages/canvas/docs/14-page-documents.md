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
├── pageDomAttributes.ts    # the data attributes of the blocks and of what floats over them
├── paragraphSymbols.ts     # what is typed at the start of a line for a kind
├── resolveParagraphFace.ts # the font face of a kind
├── editor/                 # all that knows ProseMirror: schema, paragraph ↔ node, plugins, input
│   ├── clipboard/          # the HTML and the text a copy writes, and what a paste or a drop is read as
│   └── commands/           # what keys, symbols, buttons, a paste and a drop change, each as one transaction
├── ui/                     # what floats over the page: the pills, the menu over the text, the help
└── hooks/                  # the page kept in step with the host's document, scrolling, which menu is open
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
the person is told (`pageInputLost`). Then go in the pastes, kinds and formats asked for
during the word, in order. A page that turned view-only meanwhile takes in what was asked for
before it did, as it does the word, and nothing asked for since.

**The history** is ProseMirror's. One function answers Ctrl+Z, the browser's own menu
(`beforeinput`) and, but for asking the host's `onUndo` first, the handle. Letters typed in a
row are one step, paragraphs begun and joined between them included; a paste, a cut, a drop
and a change of a paragraph's kind or level are each one by itself (`markOwnStep`).
`undoStepKey` tells a host the same (`createUndoStepKeys`).

**Keys and drags** are handled here where ProseMirror's defaults would do something else.
All of them are functions from a state to a transaction (`commands/`). Selected text dragged
elsewhere on the page is moved whole, with the ids and `meta` of its paragraphs. A plugin
gives new paragraphs their ids and tells doubles apart (`createParagraphRepairPlugin`).

**The focus.** The Tab key stops at the frame around the page, goes past the text, in which it
moves list items in and out, to the pills, and then out of the canvas. Enter on the frame goes
into the text; Escape closes the menu that is open, else goes out of the text.
`useCanvasFocusScope` is called in `PageControls`, so that a button that vanishes under the
focus gives it back to the text; so does one its own press disables, as the last undo does. A
key held down on a control writes nothing in the text the focus goes to (`useHeldKeyGuard`).

## The clipboard

A copy writes HTML and plain text (`clipboard/`). The HTML is of the tags other programs read
(`h1` for a title and a first heading, nested `ul` / `ol`, `blockquote`, `pre`, `strong` and so
on), not of those on screen; what they cannot say, the exact kind, the exact value of a format
and the id, is in `data-jiscribe-…` attributes beside them (`createClipboardSerializer`). Blocks
of an unknown type are left out, and nothing but such blocks leaves the clipboard as it was.

What comes in takes this way, pasted or dropped:

1. The paste is taken from ProseMirror in `createInputProps`, and held while a word is being
   composed. Shapes copied on a canvas are refused, by the name in their text; files are not
   looked at.
2. `view.pasteHTML` parses the HTML in a document of its own, never in the page, and
   `readPastedBlocks` reads it as a flat row of paragraphs and code: headings, lists, quotes,
   code, bold, italic, struck-through text, inline code and links from any program, everything
   from a page. Before that `preparePastedHtml` marks Word's lists and writes what the
   `<style>` elements say on the elements, up to a limit of work beyond which a style sheet
   is left out (`applyStyleSheets`).
3. `cleanPastedSlice` makes every block anew from values the parser would take in a file. Any
   HTML may carry a page's attributes, and ProseMirror's `data-pm-slice` any node, so nothing
   comes in but through it.
4. `createInsertedBlocksTransaction` puts the row in: in the place of an empty body paragraph,
   else its first and last going on in the text around the caret. In code it is the plain text.
   A pasted paragraph keeps its id where the page has none of that id, so that what was cut comes
   back as itself; `meta` never comes in.

Plain text goes in by the same command, a paragraph for each line there is something on. It is
taken where there is no HTML, where nothing is left of the HTML and in code.

## Formatting

**Kinds and levels.** One function makes a paragraph of another kind (`changeBlockKind`), for
the list to pick from and for Enter and Backspace (`setParagraphKind.ts`) and for a symbol typed
(`convertTypedSymbol.ts`). The rules of a list's levels are `changeListLevel.ts`. A symbol and a space are changed after they
have gone in, as a second transaction, so that one undo gives them back; this holds for typed
text, for a composition once it is over and for text put in without a key, not for a paste.

**The style of the text** is written and read as on a canvas ([Style System](./10-style-properties.md)):
a control or a key makes a `StyleIntent`, which `pageTextStyles.ts` turns into marks, and the
controls read the selection through a `SelectionStyleReader` of the page's own. The rules of
what a second press does are the canvas's (`toggleTextFormatIntent`, `toggleHighlightIntent`).
Code paragraphs and blocks of an unknown type are passed over. At a caret a format is for the
letters typed next.

**What React draws** comes from a small value, the summary of the state (`pageSummary.ts`):
which kind, whether there is a step to undo, the styles of the selected text. A letter that
changes none of it draws nothing anew. A change of the undo and redo steps alone is drawn in a
transition, behind the frame of the letter that made it. The selected text is told of only
while its menu could be shown (`setTextMenuOffered`), so that selecting a long text by a
pointer does not read it at every move.

- **The pills** (`PagePills`) stand over the top corners: of the host's `toolbar.sections` the
  `slot`s and the commands for undo, redo and the help (`filterPageToolbar`), and on the left the
  kind of the paragraphs and the numbers of the headings. `collapsedAlign` is not looked at.
- **The menu over the text** (`PageTextMenu`) is there while letters outside code are selected,
  the text or the menu has the focus, and no word is being composed nor text selected or dragged
  by a pointer. It lies in what scrolls and is placed when the text, the selection or the width
  changes and when one of its panels opens (`calcTextMenuPosition`).
- **The link** is typed into the canvas's `LinkField`. The field takes the focus and the browser
  draws no selection meanwhile, so the stretch is drawn by a decoration
  (`createLinkStretchPlugin`). A change from outside that leaves the selected letters leaves the
  field; one that does not closes it, drops what was typed and puts the focus on the frame, for
  the rest of the address not to replace the text.
- **The help** (`PageShortcutHelp`) is the canvas's modal with the page's keys, opened by its
  button alone, `?` being a letter here. It holds the focus while it is open.

A press on any of them is read off its `data-action` by one handler on the frame
(`createPagePresses`), which also keeps the focus and the selection in the text; a host's `slot`
and the link field see to their own (`data-gesture="none"`). `toolbar.show: false` and
`viewOnly` draw neither pills nor menu; the keys still format under the first, but for the
link, whose key does nothing.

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
  pass over both. It keeps a block's element for as long as its tag is the same, writing a
  new kind or level on it, since a change can be of thousands of paragraphs.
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
  scrolls (`PageOverlay`).

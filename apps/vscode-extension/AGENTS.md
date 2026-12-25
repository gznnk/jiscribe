# AGENTS.md — apps/vscode-extension

Implementation notes for the VSCode extension (package name `jiscribe`).

## Manual testing

`pnpm --filter jiscribe watch`, open `engine/apps/vscode-extension` in VSCode
(or `apps/vscode-extension` in a standalone clone), press `F5`, and open a
`.jis` file in the Extension Development Host.

## Writing canvas edits into the document (`src/editor/textDocumentSync.ts`)

- **VSCode makes one undo step of every write**, so the edits of one
  `undoStepKey` are held (`commitHold.ts`) until the step ends: another key, a
  pause of 1 s, or 5 s in all. On a saved document the first one is written at
  once, so that the tab shows it as unsaved. An edit of a drawing is a step by
  itself and is never held.
- **A held edit is in no file, no undo history and no backup.** Whatever goes by
  the document's text has to flush it first: undo and redo, a save
  (`onWillSaveTextDocument`), a Webview starting over (`ready`), and the `flush`
  message the Webview sends as the focus or the pointer leaves it or Ctrl / Cmd /
  Alt goes down, since VSCode's menus, shortcuts and window say nothing before
  they act.
- **A change is made outside when the file says something else** (`knownContent.ts`,
  compared as JSON), not when its text differs. A final newline or a formatter's
  work is neither sent to the canvas nor a reason to refuse an edit. What it is
  compared with is the newer of the last write and the last document sent, or a
  redo of the last write would be taken for no news.
- **The image editor has none of this**: an edit is in its document as it is
  received (`JiscribeImageEditorProvider.ts`).

## Automated tests

Two layers, both run from the repository root:

- **`pnpm --filter jiscribe test`** — vitest over the logic split out so it
  needs no VSCode API (`src/**/__tests__/`).
- **`pnpm --filter jiscribe test:e2e`** — builds, then `@vscode/test-cli` /
  `@vscode/test-electron` launch a real VSCode, both 1.85.0 (the
  `engines.vscode` minimum) and stable, and run the suites in `e2e/`. The
  first run downloads VSCode into `.vscode-test/`.

**The e2e suite cannot see inside a Webview, but it can stand in for one.**
`activate` returns a `JiscribeTestApi` (`src/types/testApi.ts`) only when
`context.extensionMode` is `vscode.ExtensionMode.Test`. Through it a test
posts messages as the Webview (e.g. `update`) and observes what the extension
posts back (`src/editor/webviewBridgeRegistry.ts`; helpers in
`e2e/support/webviewBridge.ts`). So Webview-originated flows are covered —
commit → write-back → dirty, and for the image editors (`.jis.png` /
`.jis.svg`) save, the fallback when the canvas cannot render (a hidden tab),
repairing the stale image afterwards, and revert, because the test answers the
render request in the Webview's place. Out of reach is only what the Webview
does of itself. After changing one of these, try it in a real VSCode:

- **The `flush` message**: type on a page document and choose Undo from the Edit
  menu at once, which takes back the letters just typed; type and quit with
  Ctrl+Q, and the text is there after a restart.
- **`inert` while the JSON is broken**: with the caret in a page document, break
  the JSON in a text editor beside it. Typing, clicking and Tab must not reach the
  page under the message, and typing works again once the JSON is mended.
- **The version moved on only after `flushSync`** (the `update` case in
  `src/webview/index.tsx`): on a page document type a letter, wait two seconds,
  press Ctrl+Z and go on typing without a pause. The letter taken back must not
  return, a warning says that letters typed meanwhile were not written, and after a
  save the file holds what is on screen. The gap is milliseconds wide, so the trial
  passes by luck too: repeat it, and do not take it for proof.
- **The page-in-picture notice stays minimized**: open a `.jis.svg` holding a page
  document, minimize the notice, and write another page into the file from
  outside. The notice must not open again; it does after a drawing was shown in
  between.

**VSCode 1.85.0 needs an existing `XDG_RUNTIME_DIR`.** Under WSL it may point at
a directory that does not exist; `.vscode-test.mjs` then fails fast with the
reason instead of hanging. Run with a fresh one:

```bash
XDG_RUNTIME_DIR=$(mktemp -d) pnpm --filter jiscribe test:e2e
```

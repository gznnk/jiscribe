> 🌐 日本語版: [05-command-system.ja.md](./05-command-system.ja.md)

# Command System

A mechanism that centrally manages the operations triggered from keyboard shortcuts,
context menus, and toolbars using the Command pattern.

## CommandRegistry: three entry points share the same path

Operation logic is consolidated into `Command` objects, and no matter whether it is invoked
from a shortcut, menu, or toolbar, **the same Command is executed via `dispatch({ type: "COMMAND", commandId })`**.

```
Keyboard shortcut  ┐
Context menu        ┼─ dispatch({type:"COMMAND", commandId}) ─→ canvasReducer
Toolbar            ┘        │
                            ▼
                  handleCommand(state, commandId, registries)
                            │
                  registries.command.get(id) → Command.execute(state, registries) ⇒ new state
```

This eliminates duplication of operation logic (DRY) and unifies the flow with the same Reducer
pattern used for `GESTURE` (see [State Update Flow](./06-state-update-flow.md)).

### Command type

A command is defined as a `Command` (`commands/CommandTypes.ts`). Besides an ID, a label shown in menus,
and optional shortcuts (mac / win / default can be specified individually), it has two functions:

- `canExecute` — returns whether the command can run in the current state; used to enable/disable menu items and control UI display
- `execute` — a pure function (no side effects) returning the new state. **It may be omitted**: a command that
  cannot be a pure state transition, such as Paste with its asynchronous clipboard read, registers only its
  definition (label / shortcuts), and its execution is wired through the `callbacks` of `useKeyboardShortcuts`

Both receive the state (`CanvasControllerState`) and the canvas's registry bundle (`ICanvasRegistries`).
Because `execute` is a pure function, each Command can be tested in isolation (see [Testing](./09-testing.md)).
A command that blocks the main thread long enough to need it, a plugin's included, may also declare a `busyLabel`:
a press from any entry then paints an indicator with that text before running it.

### Key components

- `CommandRegistry` (`commands/CommandRegistry.ts`) — one per canvas, reached as the registry bundle's `registries.command`; `get` looks a command up by ID and `findAllByShortcut` returns every command a key event matches, among others
- `handleCommand` (`commands/handlers/handleCommand.ts`) — records a command declaring a `busyLabel` as pending, for `RUN_PENDING_COMMAND` to run once its indicator is painted, and hands any other to `executeCommand` (same file), which returns the state unchanged when the command it got has no `execute` or `isCommandRunnable` refuses it (the category gate below, then `canExecute`), and calls `execute` otherwise
- `useKeyboardShortcuts` (`hooks/`) — resolves keydown events via `findAllByShortcut` and dispatches the first match whose `canExecute` passes (plugin-contributed commands are offered the key before the built-ins), leaving the keystroke to the browser when none does (disabled while an input field is focused); a command whose execution is passed in `callbacks` is run through that instead. In preview, and while a pointer press is held (see below), a key a non-view command would take is swallowed without running it
- `CommandUtils` — platform detection, `getPlatformShortcuts` / `formatShortcut` (`⌘A` ↔ `Ctrl+A`)
- Registration is done all at once in `registries/` (`initializeCommands`)

## Categories and included commands

Commands are split into directories by purpose (under `controllers/commands/`; e.g. `selection/`, `arrange/`, `view/`).
The built-in commands are `ALL_COMMANDS` (`controllers/registries/initializeCommands.ts`), which is the source of truth for all of them but one, plus `routeConnectors`, which `initializeCommands` builds per canvas because it needs that canvas's document definitions.
A canvas registers those first and then each plugin's own (`CanvasPlugin.commands`), in plugin declaration order, so the registered set is the two together.
`createCanvasRegistries` registers all of them by default, or only a subset when the configuration restricts the enabled commands — one list narrows both.

`Command.category` is a classification used for grouping in the UI; the values it can take are in `CommandTypes.ts`.
It also gates running: while a drag is under way and in preview, only a `"view"` command runs (`commands/utils/isCommandRunnable.ts`; a plugin's command with no category is stopped too).
The keyboard shortcuts refuse the same commands while a pointer press is held short of the drag threshold (`CanvasControllerState.isPressHeld`), so the press cannot go on to drag a state they changed; this gate is in the keyboard entries only, not in the reducer (what it leaves alone is listed where `useKeyboardShortcuts` reads `isPressHeld`).
The directory structure is more fine-grained because it is the organizational unit at the implementation level.

## Undo / Redo (history)

History is held as `history` (`past` / `present` / `future`) within `CanvasControllerState` (`controllers/CanvasTypes.ts`).
When `commitVersion` advances on an operation that requires a commit, `canvasReducer` pushes `present`
onto `past` and records the history. Consecutive operations (such as repeated nudges) are collapsed into a
single entry within a time window. See [State Update Flow](./06-state-update-flow.md) for the details of
recording and collapsing.

`Undo` / `Redo` are ordinary commands: like every other command they run through the `COMMAND` action
(`handleCommand`), and their `execute` restores `present` from `past` / `future` (there is no dedicated
`UNDO` / `REDO` action).

### Keys while a path is open

While a polyline or polygon is being placed one vertex at a time (`mode.path`, see
[Gesture System](./04-gesture-system.md)), Enter and Escape finish it (`finishPathDraw`), and Backspace,
Delete and Ctrl/Cmd+Z take back its last vertex (`removeLastPathPoint`; taking back the only one leaves the
tool armed). The commands that hold these keys otherwise — `escapeSelection`,
`start-text-edit`, `delete` and `undo` — stand down for as long as the path is open, whatever is selected, and so do
`deselectAll` and `redo`: the toolbar's undo and redo look disabled, and the host's history handle refuses undo,
redo and revert. Which command takes a key is decided by `canExecute` alone, except for a host's `onUndo`, which is
called without asking `canExecute`; Ctrl/Cmd+Z stays off it while a path is open through the order of
`ALL_COMMANDS` (see the comment at its head). A host's `onRedo` keeps Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y.

## Clipboard: copy / cut / paste / duplicate

`copy` / `cut` write the selection to the internal clipboard (the state's `internalClipboard`), and `useClipboardWrite`
writes that out to the system clipboard. `paste` reads the system clipboard and hands what it holds to the reducer in the
`PASTE_CLIPBOARD` action (`useClipboardPaste` → `handleClipboardPaste`), which decides what to paste against the selection
and the internal clipboard as they stand: the canvas objects the system clipboard holds (`handlePaste`); else the
internal clipboard's objects when it cannot be read or holds other text. `duplicate` clones the selection without going
through the clipboard. A move drag started with Alt copies it the same way (`insertSelectionDuplicates`; see
"Alt-dragging a selection copies it" in [Gesture System](./04-gesture-system.md)).

With parts picked inside one object whose kind declares `copy` / `paste` (`ObjectPartKindDefinition`; the table's cells
do), the three act on the parts instead. `copy` puts the kind's content on the internal clipboard as parts, its `text`
going to the system clipboard (a table writes tab-separated values), its `html` beside it as text/html (a table writes
an HTML table a spreadsheet reads the formatting from) and its `data` in a format of jiscribe's
own with the copy's id beside it (`commands/selection/PartClipboardFormat.ts`), where the browser takes one
(Chromium-based); `html` and the `data` JSON are each written only up to `PART_CLIPBOARD_MAX_BYTES`, and a browser
refusing jiscribe's formats is written the text and the text/html alone, then the text alone;
`cut` copies and then empties the parts through the kind's `delete`, keeping the pick while the kind's `list`
is unchanged. `paste` hands the kind the copy's `data` when the system clipboard carries parts of the same type in that
format (copied on another screen; a paste reads the payload and the text/html only when the copy id is not the internal
clipboard's, the text/html only while parts of a kind declaring `paste` are picked, and parses the payload only when a
picked part kind's `paste` is asked), else when the internal clipboard holds parts of the same type and the system
clipboard still holds the text that copy wrote (with the copy's `html` when it gave no `data`), else other text with the
system clipboard's text/html as `html` — asked for unsanitized, so a spreadsheet's `<style>` comes with it where the
browser allows — and its write is settled like a part deletion in one
undo step. Every way a paste ends, the one pasting nothing included, closes the context menu.

> **Validating untrusted input**: JSON coming from outside via the clipboard cannot be trusted, so it is validated
> at the paste boundary (see "Defense at the boundary" in [Design Philosophy](./01-design-philosophy.md)).
> `useClipboardPaste` passes the JSON it read through `isClipboardData` (`commands/selection/ClipboardData.ts`, which
> validates each object with the `ObjectStateValidatorRegistry`) and does not take anything that fails. Copied parts in
> jiscribe's own format are taken only within a size limit, as a version 1 payload whose text is the item's text/plain
> (`parseClipboardParts`); their `data` is the receiving part kind's to validate, and so is the text/html, handed
> over unparsed within the same size limit for the kind to parse inertly (`DOMParser`, never into the page). `handlePaste`
> re-stamps each pasted object's `features` from the canvas's own registry instead of trusting the carried value.
> Related issues: **#40 / #46**.

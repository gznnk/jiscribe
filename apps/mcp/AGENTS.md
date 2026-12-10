# AGENTS.md — apps/mcp

Implementation notes for `jiscribe-mcp`. What the server does for its users
(install, env vars, headless, the viewer's security model as seen from outside)
is in [README.md](./README.md); this file is the invariants behind it and why
they hold.

## Layout

- `src/server.ts` — `createJiscribeMcpServer()`: every tool definition and the
  handshake `instructions`. Its header comment is the authoritative list of the
  tool families. `src/index.ts` only wires stdio and shutdown.
- `src/runtime.ts` — `createJiscribeMcpRuntime()`: what every session of the
  process shares (the host, the path locks, the callBarrier, the change log
  undo reads too, and `open_canvas` / `close_canvas` themselves). A server given
  no runtime makes its own and folds it when its client leaves; given one, its
  owner folds it. `apps/desktop` builds one and shares it across its HTTP
  sessions, plugging its windows in through `launchViewer` /
  `raiseVisibleViewer`. Each server opens one `JiscribeMcpSession` on it
  (`openSession`), and every file tool goes through the session, so each tool
  write is recorded as that session's.
- `src/host/` — the HTTP + WebSocket host `open_canvas` starts. `canvasHost.ts`
  is wiring only: `viewerRegistry` (sockets, host lifetime),
  `viewerRequestBroker` (requestId round trips), `fileMirror` (the file on
  display: state, watch, writes), `headlessLauncher` (a window-less browser:
  one instance for the headless viewer, one for the drawer),
  `httpServer` + `requestGuards` (HTTP surface and access checks).
- `src/viewer/` — the SPA. `useCanvasHostSocket` owns connect/reconnect,
  `useDocSync` owns sync and saving.
- `src/shared/` — what both sides read: WS frames (`canvasHostProtocol.ts`),
  the file API route, headers and status codes (`fileApiRoute.ts`), the
  host actions' names, route and session answer (`hostActionsRoute.ts`; the
  owner's callbacks themselves are `HostActions` in `host/canvasHostTypes.ts`),
  and the changes a merge drops, which the viewer makes and the host records
  (`canvasMergeConflict.ts`).

## Tools

- **Four families**, listed in the header of `src/server.ts`: this server's own
  tools; `@jiscribe/ai-tools` doc ops (`registerDocTools`, each given a `path`
  so a declaration written for "the open document" becomes a file operation);
  ai-tools screen ops (`registerHandleTools`, run as a WS round trip to the
  viewer); and the shape plugins' tools (`standardAiToolPlugins`, registered
  like doc ops). Do not hardcode counts elsewhere; only the 15 screen tools are
  pinned by a test (`toolRegistry.test.ts`).
- **Routing is by the declaration's `drives`**: a tool that names a `handle.*`
  goes to the viewer, everything else to the file.
- **Declaration and application come from one `canvasToolSet`**
  (`canvasDefinitions.ts`, re-exporting `@jiscribe/doc-tools/canvas-tools`,
  which the CLI's `jiscribe op` shares), so a declared tool that cannot be
  applied cannot exist. Plugin tools that move connect points declare it through
  `connectPointRemap`; `applyCanvasOp` rewrites the attached connector ends.
- **Every name goes through `registerName`**, which throws on a duplicate at
  startup (the SDK would otherwise let the later one win silently).
  `measure_text` is the one clash: ours (dimensions only) keeps the name, the
  ai-tools one is registered as `measure_rendered_text`.
- **Every argument schema is `.strict()`** — zod drops unknown keys by default,
  so a mistyped argument would succeed as a default.
- **`instructions` carries the MCP layer only** (path addressing, which tools
  need a viewer, reading `get_interaction_status` before editing while a person
  may be at the viewer, reading what changed with `get_changes` when a person
  may have edited, where validation starts, undo scope, the pointer to
  `read_drawing_guide`). It costs context all session; the canvas model, shape
  usage, drawing craft and JSON format belong in the guides.
- **`read_drawing_guide` resolves the guides through `@jiscribe/doc-schema`'s
  exports** (`@jiscribe/doc-tools/guides`, shared with `jiscribe guide`) and
  errors when they are missing rather than returning empty.
- **`diagnose_canvas` is the only validation entry point.** Do not add a
  variant that takes the document text.
- **`export_image` is ours but runs as a screen op**: its `exportImage` op
  (`shared/canvasHostProtocol.ts`, not an `AiHandleOp`) goes through
  `runHandleOp` with a 60 s timeout, and the bytes come back on
  `handleOpResult` (the drawer's `drawDoc` answers the same way). Its `output` is held to the host's `workspaceRoot`
  through links (`exportImageOutput.ts`) and never named `.jis.png` /
  `.jis.svg`, since it writes over what is there.

## Files and concurrency

- **Every `path` goes through `toCanvasDocPath`** (`canvasStore.ts`): an image
  name (`.jis.png` / `.jis.svg`) through doc-tools' `toCanvasImagePath`,
  anything else through `toCanvasFilePath`; absolute, a known extension,
  resolved through symlinks. Its result keeps its kind, and is the lock key,
  the change-log key and the path read and written. `add_ellipses` goes
  through `applyDocOpToFile` as `addObjects`, so it shares the lock and undo.
  `open_canvas` takes canvas files alone and refuses an image with its own
  message before taking any lock (the lock order below depends on it).
- **An image is written only as a fresh drawing of what it carries.**
  `saveCanvasFile` hands an image to `saveCanvasImageFile` with
  `runtime.drawCanvasImage` as its `drawImage`, so the drawing and the document
  land in one atomic write; with no drawing the call fails and the image is
  untouched. The drawing comes from the drawer (below), never from a viewer.
- **Calls on one file are serialised** (`pathLock.ts`, entered through
  `canvasFileLock.ts`, which also admits calls in arrival order while their
  paths resolve). Every tool is load → modify → write back, and the AI sends
  independent adds in parallel by default, so without the lock parallel adds
  overwrite each other (`concurrency.test.ts`).
- **`runtime.ts`, `canvasFileLock.ts` and `server.ts` reach the file layer
  through `canvasStore.ts`**, which re-exports `@jiscribe/doc-tools/file` and
  binds `saveCanvasFile`'s refusal to the name `diagnose_canvas`. Tests that
  `vi.mock` a tool's file call mock it there; a tool importing doc-tools
  directly would bypass them. `host/` imports doc-tools directly.
- **Writes go through a temp file and rename** (`@jiscribe/doc-tools/file`'s
  `atomicWrite.ts`). The lock only orders our own writers; the host's watch and
  outside editors read without it and must never see a half-written file.
- **A read-only op writes nothing back**: `applyDocOpToFile` saves only if the
  op called `replaceDoc`, so reads do not shake the viewer or add a step to
  undo.
- **Undo reverts a change-log entry, not a snapshot**: the calling session's
  newest tool write not undone yet (`planUndo`), taken back off the file as it
  is now with `revertCanvasDocDiff`. It is refused, writing nothing, when a
  later write by anyone else touched what that write touched (a person's edit
  elsewhere does not stand in the way), and when the result would add a
  finding (`IntroducedDiagnosticsError`); either way the write stays to be
  tried again. Its depth is what the record still holds of the session's
  writes, so `reset` and the caps end it. `applyCanvasOp`'s own history is a
  throwaway per call.
- **The change log (`canvasChangeLog.ts`) behind `get_changes` is observed
  under the file's lock only**: after a tool's load (anything changed since is
  an `outside` write), after its save (the written text parsed again, not the
  doc handed over, which the parser would trim into a false `outside` entry on
  the next read), and inside a person's save (`onViewerWrite`, synchronous and
  without I/O, since it runs inside the lock `pathLock` cannot re-enter). It is
  keyed by the `toCanvasDocPath` result, which for a canvas file is also what the host's
  `workspaceRoot` joined with the file on display comes to. It lives in the
  process alone: what a restart, `reset` or the caps drop is answered as
  `unknown`. A viewer's `editsDropped` frame is recorded only when its
  `relPath` is the file on display, under that file's lock.

## Host and viewer

- **The `.jis` on disk is the only state.** Tools hold no canvas state; the host
  mirrors the file to the viewer and the viewer writes people's edits back.
- **Access** (`requestGuards.ts`, `httpServer.ts`): `Host` must be
  `localhost` / `127.0.0.1` / `[::1]` with our port; WS and PUT with an `Origin`
  must be ours (DNS rebinding). A per-host UUID token from `GET /api/session`
  is required on WS (`?token`) and PUT (`X-Jiscribe-Token`), so a window left
  over from a previous host on the same port cannot write. PUT writes only the
  file on display (409 otherwise), requires `If-Match` with the revision last
  synced (SHA-256 of the doc text, carried on `openCanvas` / `docChanged`;
  428 when absent, 412 when stale, checked against a re-read under the lock),
  and takes the same pathLock as the tools. Containment checks go through
  realpath. `POST /api/action` (`shared/hostActionsRoute.ts`) runs one of the
  callbacks the host's owner passed as `hostActions` (the desktop app's file
  dialog and quit; the stdio server passes none) and is guarded exactly as PUT
  is (Origin, then token); `GET /api/session` lists the offered names as
  `actions`, so a viewer draws a menu only where something answers it.
- **A person's save is broadcast** as `docChanged` to every window; the sender
  drops its own echo by text match and keeps the revision. There is no `saved`
  frame. Without this a headless window kept drawing the pre-edit doc and
  `capture_canvas` returned a stale picture.
- **Questions go to every open window; the first answer wins**
  (`viewerRequestBroker`). Viewers reconnect on their own, so forgotten tabs
  from earlier sessions join a new host; asking only one would time out
  whenever it picked such a tab.
- **A screen tool sees what was sent before it.** It waits on `callBarrier` for
  earlier file calls (reads, `open_canvas` and `close_canvas` included), pushes
  the file with `fileMirror.syncOpenFile` instead of waiting for the poll, and
  sends `expectedRevision` on `handleOpRequest`. The viewer draws that revision
  before acting: 5 s if a person's drag holds it, an immediate `error:` if the
  file is broken. Old tabs ignore the field and answer at once.
- **Pending edits are flushed before switching files**: `openFile` and a
  workspace switch (before the old host closes) send `flushEdits` to all
  windows and wait for every `flushed` or 3 s (`FLUSH_EDITS_TIMEOUT_MS`).
  Since PUT only accepts the file on display, a debounced save would otherwise
  die with 409.
- **Windows are closed with `window.close()` over the WS.** It is the only thing
  that reaches a Windows-side browser launched from WSL — `child.kill()` only
  kills the WSL interop proxy. Kill is a last resort for a Linux Chromium.
  `close_canvas` follows the same path and, if a window refuses to close,
  reports it and leaves the server up: a stopped host makes the stray window
  hunt for a port and join whichever host takes it next.
- **Host lifetime follows the windows** (`viewerRegistry.ts`): one hour after
  the last viewer leaves with none back, the host shuts down. The grace is long
  because background windows are frozen and only reconnect when a person
  returns. A headless window counts as a window.
- **The drawer is a window of its own, not a viewer** (`viewerRegistry.ts`'s
  drawer set, the second `headlessLauncher`, `?headless=1&drawer=1`). It is
  launched beside any viewer, waited for by its own waiter, and asked only
  `drawDoc` (`drawDocImage`); it is not in `openSockets`, is sent no
  `openCanvas` / `docChanged` / `flushEdits`, starts no part of the host's
  lifetime and is not counted by `close_canvas`. A viewer would answer
  screen tools for another file, take the file on display with it and be
  drawn from the viewer's own state; the drawer draws only the document it is
  sent, off screen, in a React root of its own (`drawDocOffScreen.tsx`).
- **A draw reads image files through a grant**: `drawDocImage` registers a
  random key for the image's directory, sent on the `drawDoc` op.
  `GET /api/file?path=…&draw=<key>` serves from that directory (same
  containment as the workspace read) and answers 404 for any key not in the
  air. It is removed once the draw settles.
- **Lock order: image file lock → host lock.** `drawCanvasImage` takes the host
  lock (start a host with nothing on display if none, put up the drawer) inside
  the image's file lock, and draws outside the host lock. `open_canvas` takes
  host lock → file lock, which is no cycle only because it refuses images
  before either.
- **A host with nothing on display counts as no host** for the screen tools,
  `export_image` (`findHostWithCanvasOpen` in `server.ts`) and the desktop
  app's restore. One started only to draw has no file on display.
- **The drawer closes after `DRAWER_IDLE_MS` without a draw** (unref'd,
  re-armed by each draw under the host lock). When it fires it takes the host
  lock and acts only if the arm is still set for the running host, no draw is
  in the air and that arm's time has run out; it closes the host too when no
  viewer is connected and nothing is on display.
- **Client disconnect must fold the host** (`index.ts`: stdin `end`, SIGINT,
  SIGTERM → `server.close()`, which asks windows to close then closes the
  host; a 10 s unref'd timer forces exit). Without it a connected headless
  window keeps the HTTP server, and so the process, alive. A headless page
  that cannot reach the host for 15 s closes itself (the SIGKILL case).

## Build

- **`dist/` must run on its own** — no checkout. `build.mjs` produces
  `dist/index.mjs` (esbuild, single file), `dist/client/` (JS and CSS inlined
  into `index.html`; only fonts remain beside it) and `dist/node_modules/`.
  The source maps (`dist/index.mjs.map`, and the viewer's, moved out of
  `dist/client/` into `dist/viewer-sourcemaps/`) are not shipped; they are what
  `scripts/generateNotices.mjs` reads to write `THIRD-PARTY-NOTICES.txt`.
  The build fails if `index.mjs` or `client/index.html` names a
  `sourceMappingURL`, or a `*.map` is left under `dist/client/`.
- **`dist/node_modules/` is read at runtime by node resolution**: the two guides
  (`canvas-prompt.md`, `authoring-json.md`) and the measurement fonts
  (`resolveFontSourceDir`). No JSON schema. Dropping it fails
  `read_drawing_guide` and degrades Japanese measurement to an estimate
  (doc-tools falls back without erroring: `measure_text` says nothing, and
  `diagnose_canvas` warns that text was measured by estimate). Only the weights the
  browser ships are staged (see `build.mjs`), so `findNearestWeight` picks the
  same face. `verifyDist.mjs` (on `prepublishOnly`) refuses to publish a dist
  missing any of this.
- **The host refuses to start without a build** rather than serving 404s. For
  viewer-only work use `dev:viewer` (see README.md).

## Tests

- **vitest** (`pnpm --filter jiscribe-mcp test`): `src/__tests__/mcpTestClient.ts`
  connects a client over the in-memory transport to `createJiscribeMcpServer()`
  and drives `tools/call`.
- **Playwright** (`pnpm --filter jiscribe-mcp test:e2e`, `e2e/`): builds first,
  then drives the built viewer against a real host while the AI side talks
  stdio to `dist/index.mjs` (`e2e/support/mcpStdioClient.ts`). The specs whose host
  launches a window-less Chromium (the headless viewer, the drawer) skip when
  run as uid 0 unless `JISCRIBE_E2E_CHROMIUM_PATH` names one
  (`e2e/support/headlessChromium.ts`): Chromium will not start as root without
  `--no-sandbox`, which the launcher never passes, so on such a machine it
  names an executable that adds it itself. Hosts take port 5190 upward, so nothing else may be serving
  a canvas meanwhile.

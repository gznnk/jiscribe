# DocOps

Programmatic editing of a `CanvasDoc`. This is what a caller with no canvas on screen
uses to build and rework a document: the VSCode extension, the MCP server, an AI agent's
tool layer, a script.

The public entry is [`src/index.ts`](../index.ts), not this directory. Consumers call
`createDocOps(config?)` and get a `DocOps` — one instance bound to a resolved set of
`ObjectDocDefinition`s, so built-in and plugin types are handled uniformly.

`DocOps` in [`createDocOps.ts`](./createDocOps.ts) is the authoritative list of ops. This
document covers the rules that hold across all of them, not the ops themselves.

## Layer boundary

This is the headless document layer. It must not import `react`, `react-dom`,
`@emotion/*`, or the canvas rendering / control / state layers — the package boundary
and ESLint both enforce it (see `eslint.config.js`). It reads and writes the plain JSON
`CanvasDoc` and nothing else.

## Directory structure

| Path              | Description                                                                                                                                                                                                                                                                                                                         |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `createDocOps.ts` | The `DocOps` type and its factory. Every op is bound to the resolved definitions here, and this is where a new op is wired                                                                                                                                                                                                          |
| `index.ts`        | What the directory exports, re-exported in turn by `src/index.ts`                                                                                                                                                                                                                                                                   |
| `errors.ts`       | `DocOperationError` — the only exception these ops throw — and its subclasses                                                                                                                                                                                                                                                       |
| `<group>.ts`      | The ops, one file per group (`text.ts`, `connectors.ts`, …). Named for the group they belong to, not for one op, so adding an op does not make a file name a lie                                                                                                                                                                    |
| `query.ts`        | The reads that answer about the doc as a whole rather than about one group of ops                                                                                                                                                                                                                                                   |
| `types.ts`        | `listTypes`, the one op that answers from the definitions instead of from a doc                                                                                                                                                                                                                                                     |
| `surface.ts`      | The ops writing the document's own properties rather than the drawing in `root` (background, view declaration, meta; `setMeta` given an id writes one object's note)                                                                                                                                                                |
| `utils/`          | What the ops share: id allocation, the document an op works on, a supplied nested document's check, object lookup, settling the groups, moving / resizing / turning an object, endpoint building, style/transform field writing, argument checks; also the steps of one op split out of its file when they are large (`layout*.ts`) |
| `__tests__/`      | One suite per op file plus `createDocOps.test.ts`, with shared fixtures in `__tests__/support/`                                                                                                                                                                                                                                     |

The ops export no building blocks: per-object logic a plugin's own tools need as well moves
down to `model/` (or whichever layer it belongs to), is exported from the package root, and
the ops use it from there — `styleRichTextMatches` behind `setInlineTextStyle` is one.

## The contract every op holds

Every editing op mutates `doc` in place, and checks its arguments **before** it writes. A call that
throws `DocOperationError` therefore leaves the document exactly as it was — there is no
half-applied state to clean up and no need to snapshot before calling.

For a batch op this holds across the whole list, which is the reason to reach for one over
a loop: a bad element anywhere means nothing was written. Implementations achieve this by
splitting into two phases — resolve and validate everything, then write — rather than by
copying the doc. `translateObjects` ("measure every object first") and the
`plan…` / `apply…` pairs in `text.ts` and `connectors.ts` are the shape to follow.

A read never writes, but it shares the other half of the contract: **naming an id that the
document does not hold is an error, not an empty answer.** A caller asking about something
that is not there has made a mistake, and a null would hide it. Ask `listObjects` or
`findObjects` when the question is whether something exists at all.

## Groups

Every group holds two or more members, and an op is handed a document that already keeps
to this: the parser's output does (`parse/settleGroupTree.ts`). The ops that can take a member away from a group — `deleteObjects`,
`removeObjectsFromGroup`, `addObjectsToGroup`, `groupObjects` — restore it as their last
write (`utils/settleGroupStructure.ts`): a group left with nothing is removed, and one left
with a single member is dissolved, that member taking its place and the group's own fields
going with it. The pass covers the whole document, so the groups an op reports as dissolved
are every group the pass dissolved.

## The documents of a file

A file is a set of documents: its own, and one per `canvas` object (`readFileDocuments`).
The op bodies and the walkers they use work on one `CanvasDoc` and never cross into a
nested one, whose coordinates are another space. `createDocOps` scopes each op before
calling the body: `utils/documentScope.ts`'s `resolveOpDocument` finds the document holding
the ids named, or the one a trailing `canvasId` names, and refuses ids from two documents.
An op exported on its own that other packages call directly (`routeConnectors`) scopes
itself the same way. Ids are unique across the file, so an op that allocates takes an
allocator built from the file's own document rather than the one it works on.

### A page document

A file whose own document is a page of text (`isPageDocument`) is edited through the same
ops, but its paragraphs have no coordinates. An op that works by them — placing, sizing,
turning, joining, grouping or adding shapes, or framing the view on them — is scoped by
`resolveCanvasOpDocument` instead (`scopeCanvas` in `createDocOps.ts`), which finds the
document the same way and refuses a page document with `CanvasOnlyOperationError`. The op
bodies never ask. A read about such a thing keeps the plain scope and answers that there is
none (`getObjectBounds` null, `getConnectors` empty), except `getGroupMembers`, which is
refused: it names the group to read, and a page holds none. `setStyle` reports every property
as ignored. `__tests__/pageDocument.test.ts` holds a table of what each op does there and
fails when one is missing from it.

## Reading

A `get` / `list` / `find` prefix marks an op that only reads. `get` names one subject and
returns what it holds, `list` returns everything, `find` narrows by a filter. Every other op
writes.

Each read sits beside the op that writes what it reads — `getZOrder` after `reorderObjects`,
`getText` after `setTexts` — so a write always has its counterpart in view. Only the reads
with no write to pair with (`getObject`, `listObjects`, `findObjects`, `listTypes`) sit in a
block of their own.

**There is no getter per property.** `getObject` hands back the doc's own object, so style,
rotation, points, endpoints and slots are all read from it; a getter per written field would
mean one read op per write op. The exceptions earn their place by doing work the caller
would otherwise repeat: `getObjectBounds` derives a box the doc does not store, `getText`
flattens styled runs and rows into plain characters, and `listObjects` summarizes.

`listObjects` exists because handing over the whole document does not scale — a 47-object
diagram is over 100 KB of JSON, and the AI tool layer truncates its dump at 20,000
characters. A summary carries id, type, bounds, parent and text, which is what a caller
needs to decide what to touch next.

**A read hands back the document's own objects, never copies.** Changing what comes back
edits the doc behind every check these ops make, so the return types are `Readonly` and the
JSDoc says so. TypeScript's `Readonly` is shallow — the arrays underneath are still the
doc's — so treat the whole of it as read-only and edit through the ops.

## Tests

A suite calls `createDocOps()` and drives the ops through it, rather than importing an op
module. That is what lets the internals move: reorganising the op files, splitting an op into
validate-and-apply halves, and reordering internal arguments all left the suites untouched.

`__tests__/` mirrors the op files one for one, and a single op's single and batch forms sit
together — `setText` and `setTexts` are both in `text.test.ts`. `support/docFixtures.ts`
holds the doc-building helpers and the shared built-in `docOps` instance;
`support/pluginFixtures.ts` holds the fake plugin definitions a few suites need. A suite
that needs plugin types builds its own `createDocOps({ plugins })` locally, named for what
it is testing (`slotOps`, `factoryOps`).

## Naming rules

**The noun is the verb's direct object** — what is acted on, not what identifies it.
`deleteObjects(ids)` deletes objects, so the noun is `Objects`. `setStyle(ids, style)` sets
a style and the ids only say whose, so it is not `setObjectsStyle`. Every op follows this,
which is why some carry `Objects` and others do not.

**A batch op pluralises that noun**: `addObject` → `addObjects`, `updateConnector` →
`updateConnectors`. Where there is no noun to pluralise, or it is plural already, the op
takes `Many` instead — `connect` → `connectMany`, `setPoints` → `setPointsMany`.

**A batch op takes one of two shapes**, decided by the op rather than by preference. An
argument that means the same for every object is given once, beside a list of ids
(`setStyle(ids, style)`, `setRotation(ids, rotation)`). One that differs per object is
given as a list of entries (`addObjects(entries)`, `setPositions(entries)`,
`resizeObjects(entries)`). The parameter is named `ids` or `entries` accordingly, and that
name appears verbatim in error messages.

**An entry type is the single op's name plus `Entry`** — `AddObjectEntry`,
`SetPositionEntry`, `ResizeObjectEntry`, `SetTextEntry` — pairing with the `Params` types
the single ops take. `connectMany` is the exception that proves it useful: its entries are
exactly `ConnectParams`, so it has no type of its own.

**A result type is the op's name plus `Result`**, and only exists where the return value
needs naming (`DeleteObjectsResult`, `RemoveObjectsFromGroupResult`). An op returning bare
ids returns `string[]`. A read that reports a shape of its own names it for what it reports
rather than for the op (`ObjectSummary`, `ObjectTypeSummary`, `ObjectFilter`), since more
than one op takes or returns it.

## Argument order

Op module functions take `(doc, what to act on, what to do, definitions)`. `definitions`
is always last, so an argument that `DocOps` exposes as optional is a `| undefined`
positional here — `setText`'s `slot`, `distributeObjects`' `spacing`,
`getCombinedBounds`' `ids`. The `DocOps` method hides `definitions` entirely, which is why
the two signatures differ in length.

Op modules export `const` arrow functions, not `function` declarations.

## Errors

Failures are `DocOperationError` with a message meant to be shown to whoever made the call,
including an AI agent reading it back as a tool result. A batch op wraps a per-element
failure through `utils/batchErrors.ts`:

```
entries[2] (rect-1): <reason> — the document was left unchanged
```

The subject in brackets is the id for an element already in the document, and the type name
for one being created (`entries[0] (rect)`), since there is no id yet. It is dropped where
the element has neither. Failures that name every offending id at once — a missing id in
`requireObjects`, a repeated id in `rejectIds` — are reported unwrapped, because listing
them together tells the caller more than pointing at the first index would.

The wrapped error keeps the element's own failure as its `cause`. A refusal a host may want
to word or add to from what it knows itself is a subclass carrying the facts it needs:
`TextKeptInOwnFieldsError` names the object and type a text op could not reach, so a host
offering that type's own tools can point at them, and `CanvasOnlyOperationError` lets the
tool layer say its sentence (`describeCanvasOnlyRefusal`) with the tool's name in place of
the op's.

## Adding an op

0. Decide what its arguments have to satisfy, and check that before writing anything. A
   value that only fails when the document is re-parsed is caught a save away for a host
   writing files, and never for one holding a document in memory. `utils/numberArgs.ts`
   rejects a coordinate or measurement that is not finite; `utils/styleFields.ts` runs the
   doc validators themselves over a requested style, so the constraints are never restated.
1. Put it in the file for its group, beside the single or batch form it pairs with.
   Do not add a file per op
2. Follow the two-phase rule above if it is a batch op, reusing `requireObjects` from
   `utils/objectAccess.ts` to resolve every id before writing
3. Wire it into `DocOps` and `createDocOps` in `createDocOps.ts`, placing it next to its
   counterpart so the pairing reads down the type, and scope it to one document there
   (see "The documents of a file"), with `scopeCanvas` when it has nothing to do on a page
   document. Say which in the table of `__tests__/pageDocument.test.ts`
4. Export any new parameter or entry type from `index.ts`, then from `src/index.ts`
5. Cover it in the `__tests__/` file matching its op file, beside the counterpart it
   pairs with. For a batch op that means the happy path, atomicity on a mid-list failure,
   the empty list, a repeated id, and the error message
6. Take ids from an allocator `createDocOps` builds with `createIdAllocator` from
   `utils/ids.ts` over the file's own document, one allocator per op. A batch that stages
   objects before pushing them shares that one across its entries, since the allocator
   reads the file only when it is created
7. For a read, prefix it `get` / `list` / `find`, throw for an id the doc does not hold, and
   check first whether `getObject` already answers it — a getter per written property is
   what this layer does not do

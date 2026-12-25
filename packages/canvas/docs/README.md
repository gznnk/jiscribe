> 🌐 日本語版: [README.ja.md](./README.ja.md)

# canvas Design Documentation

A set of documents that organize the design of `@jiscribe/canvas` pillar by pillar.
For a high-level overview, we recommend reading [Design Philosophy](./01-design-philosophy.md) and
[Architecture](./02-architecture.md) first.

For a map of the entire design documentation set (a mind map), see [00-overview.jis.json](./00-overview.jis.json).
It is in jiscribe format, so you can view it as a diagram by opening it in the VSCode extension or in the "File I/O" example of canvas-examples (`apps/canvas-examples`).

## Table of Contents

| #   | Document                                                         | Overview                                                                                                               |
| --- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1   | [Design Philosophy](./01-design-philosophy.md)                   | The four decision criteria: performance first, pure functions, handler responsibilities, and defense at the boundaries |
| 2   | [Architecture](./02-architecture.md)                             | Layer separation (`@jiscribe/doc` + states → rendering → controllers, plus registries) and unidirectional dependencies |
| 3   | [Data Model and Persistence](./03-data-model-and-persistence.md) | Doc ↔ State conversion via the Mapper, the `.jis` specification, and the parser's two-stage validation                 |
| 4   | [Gesture System](./04-gesture-system.md)                         | GestureRecognizer, handler composition, and the `data-gesture` linking attribute                                       |
| 5   | [Command System](./05-command-system.md)                         | CommandRegistry, unification of shortcuts/menus/toolbar, and Undo/Redo                                                 |
| 6   | [State Update Flow (Reducer)](./06-state-update-flow.md)         | The `canvasReducer` actions and the mechanism for recording and aggregating history                                    |
| 7   | [External Sync / VSCode Integration](./07-external-sync.md)      | `useSyncExternalDoc` / `SYNC_EXTERNAL` and the saveNonce round-trip                                                    |
| 8   | [Rendering and Theme](./08-rendering-and-theme.md)               | Pure rendering in rendering, color usage conventions, and VSCode theme tokens                                          |
| 9   | [Testing](./09-testing.md)                                       | Unit / integration (vitest), E2E (Playwright), and circular dependency checks (madge)                                  |
| 10  | [Style System](./10-style-properties.md)                         | StyleIntent, per-type `{ apply, read }` tables, the two walkers, and how a shape declares a style of its own           |
| 11  | [Shape Design Decisions](./11-shape-design.md)                   | The criteria for adding or extending a shape (e.g., splitting geometry into user-specified vs. engine-derived)         |
| 12  | [Plugin Architecture](./12-plugin-architecture.md)               | `CanvasPlugin` contributions, the UI / headless split, the public surface, and state ownership                         |
| 13  | [Authoring Plugins](./13-authoring-plugins.md)                   | Shape package layout, the `@jiscribe/canvas-sdk` kit, the enforced boundaries, and the wiring checklist                |
| 14  | [Page Documents](./14-page-documents.md)                         | A file of text instead of a drawing: the screen that shows it, how `<Canvas>` picks it, and what it promises           |

## AI Reference

Materials intended for AI, such as the format specification and authoring procedures, are located under `packages/doc-schema/assets/` (a separate track from this design documentation).

- [AI Authoring Guide](../../doc-schema/assets/ai-guide.md)
- [Canvas Doc JSON Schema](../../doc-schema/assets/jiscribe.schema.json) — the field-level reference

import type { CanvasPlugin } from "@jiscribe/canvas-sdk";

import { TABLE_CELL_SELECTION_COMMANDS } from "./commands/tableCellSelectionCommands";
import { TABLE_INSERT_COMMANDS } from "./commands/tableInsertCommands";
import { tableDefinition } from "./definition";

/**
 * `CanvasPlugin` declaration for the table shape
 * (packages/canvas/docs/12-plugin-architecture.md). Hosts wire this into
 * `<Canvas initialConfig>` via `plugins`; `objects` also feeds
 * `createCanvasParser` since the definition extends `ObjectDocDefinition`. The
 * headless (Node-side) parse entry is `tableDocPlugin` in `./doc`.
 *
 * `commands` carries the four insertions, answering to Alt+Shift+arrow and
 * offered as buttons in the ObjectMenu and the properties sidebar while a row,
 * column or cell is picked. Removal has no command: Delete over a picked row or
 * column takes it (the `row` / `column` part definitions' `delete`). It also
 * carries the four cell steps, taking the bare arrows from the built-in nudge
 * while a cell is picked. Each command carries its own wording per locale.
 * Copy, Cut and Paste over a cell pick need no command of their own: the cell
 * part declares what they mean (`copy` / `paste` in ./definition).
 */
export const tablePlugin: CanvasPlugin = {
	id: "table-shape",
	objects: { table: tableDefinition },
	commands: [...TABLE_INSERT_COMMANDS, ...TABLE_CELL_SELECTION_COMMANDS],
};

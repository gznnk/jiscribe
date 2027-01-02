import { memo, useRef } from "react";

import {
	Menu,
	MenuItem,
	MenuItemLabel,
	MenuItemShortcut,
	MenuSeparator,
} from "./ContextMenuStyled";
import { useContextMenuPosition } from "./useContextMenuPosition";
import { useCanvasLocale } from "../../../../foundation/i18n/CanvasLocaleContext";
import { useCanvasMessages } from "../../../../foundation/i18n/CanvasMessagesContext";
import type { CanvasControllerState } from "../../../CanvasTypes";
import {
	formatShortcut,
	getPlatformShortcuts,
	resolveCommandLabel,
} from "../../../commands/CommandUtils";
import { commandAction } from "../../../gestures/handlers/menu/utils/menuActions";
import {
	type ResolvedCommandState,
	useCommandState,
} from "../../../hooks/useCommandState";

/**
 * Both kinds resolve label / shortcut / enabled from the command registry;
 * they differ only in execution wiring: "command" dispatches via the gesture
 * system (data-action), "callback" invokes callbacks[commandId] directly
 * (definition-only commands such as paste). See resolveMenuRows for the items a
 * canvas leaves out.
 */
type CommandMenuItem =
	| { type: "command"; commandId: string }
	| { type: "callback"; commandId: string }
	| { type: "separator" };

/** The menu over the canvas background, where nothing is selected (see selectContextMenuTarget). */
const CANVAS_MENU_ITEMS: readonly CommandMenuItem[] = [
	{ type: "command", commandId: "undo" },
	{ type: "command", commandId: "redo" },
	{ type: "separator" },
	{ type: "callback", commandId: "paste" },
	{ type: "command", commandId: "selectAll" },
	{ type: "separator" },
	{ type: "callback", commandId: "addImage" },
	{ type: "separator" },
	{ type: "command", commandId: "export" },
];

/**
 * The menu over a selection. Every item this canvas has is listed whatever is
 * selected, and one that cannot run is drawn disabled, so the rows keep their
 * places.
 */
const SELECTION_MENU_ITEMS: readonly CommandMenuItem[] = [
	{ type: "command", commandId: "cut" },
	{ type: "command", commandId: "copy" },
	{ type: "command", commandId: "duplicate" },
	{ type: "callback", commandId: "paste" },
	{ type: "command", commandId: "delete" },
	{ type: "separator" },
	{ type: "command", commandId: "selectAll" },
	{ type: "command", commandId: "deselectAll" },
	{ type: "separator" },
	{ type: "command", commandId: "bringToFront" },
	{ type: "command", commandId: "bringForward" },
	{ type: "command", commandId: "sendBackward" },
	{ type: "command", commandId: "sendToBack" },
	{ type: "separator" },
	{ type: "command", commandId: "group" },
	{ type: "command", commandId: "ungroup" },
	{ type: "separator" },
	{ type: "command", commandId: "export" },
];

/** Runs the "callback" items, keyed by command id; a missing one leaves its item out. */
type ContextMenuCallbacks = Partial<Record<string, () => void>>;

type ContextMenuProps = {
	position: { clientX: number; clientY: number } | null;
	canvasState: CanvasControllerState;
	callbacks: ContextMenuCallbacks;
};

type ContextMenuBodyProps = {
	position: { clientX: number; clientY: number };
	canvasState: CanvasControllerState;
	callbacks: ContextMenuCallbacks;
};

/** One row the menu draws. `onRun` is set for a "callback" item alone. */
type MenuRow =
	| { type: "separator" }
	| (ResolvedCommandState & { type: "command"; onRun?: () => void });

/**
 * The rows left once the items this canvas cannot offer are out: a command that is
 * not registered, and a callback the canvas was given no function for. A separator
 * is drawn only between two items, so none is left at an end or beside another.
 */
const resolveMenuRows = (
	menuItems: readonly CommandMenuItem[],
	resolveCommand: (commandId: string) => ResolvedCommandState | null,
	callbacks: ContextMenuCallbacks,
): MenuRow[] => {
	const menuRows: MenuRow[] = [];
	let isSeparatorDue = false;
	for (const item of menuItems) {
		if (item.type === "separator") {
			isSeparatorDue = menuRows.length > 0;
			continue;
		}
		const resolved = resolveCommand(item.commandId);
		const onRun =
			item.type === "callback" ? callbacks[item.commandId] : undefined;
		if (!resolved || (item.type === "callback" && onRun === undefined)) {
			continue;
		}
		if (isSeparatorDue) {
			menuRows.push({ type: "separator" });
			isSeparatorDue = false;
		}
		menuRows.push({ type: "command", ...resolved, onRun });
	}
	return menuRows;
};

const ContextMenuBody: React.FC<ContextMenuBodyProps> = ({
	position,
	canvasState,
	callbacks,
}) => {
	const menuRef = useRef<HTMLDivElement>(null);
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const resolveCommand = useCommandState(canvasState);
	const menuRows = resolveMenuRows(
		canvasState.selection.objectIds.length > 0
			? SELECTION_MENU_ITEMS
			: CANVAS_MENU_ITEMS,
		resolveCommand,
		callbacks,
	);
	const { left, top } = useContextMenuPosition(
		position,
		menuRef,
		menuRows.length,
	);

	return (
		// A target of its own, so a press on a separator or a disabled item stays
		// with the menu instead of reaching the canvas under it, where a right
		// click would drop the selection the menu is about.
		<Menu
			ref={menuRef}
			style={{ left, top }}
			data-kind="menu"
			data-id="context-menu"
		>
			{menuRows.map((row, index) => {
				if (row.type === "separator") {
					return <MenuSeparator key={`sep-${index}`} />;
				}

				const { command, enabled, onRun } = row;
				const shortcuts = command.shortcuts
					? getPlatformShortcuts(command.shortcuts)
					: null;
				const firstShortcut = shortcuts?.[0];

				// Execution wiring is the only difference between the two kinds.
				const executionProps = onRun
					? {
							"data-testid": `context-menu-callback:${command.id}`,
							"data-gesture": "none",
							onClick: enabled ? onRun : undefined,
						}
					: {
							"data-kind": "menu",
							"data-id": "context-menu",
							"data-action": commandAction(command.id),
						};

				return (
					<MenuItem key={command.id} disabled={!enabled} {...executionProps}>
						<MenuItemLabel>
							{resolveCommandLabel(command, messages, locale)}
						</MenuItemLabel>
						{firstShortcut && (
							<MenuItemShortcut>
								{formatShortcut(firstShortcut)}
							</MenuItemShortcut>
						)}
					</MenuItem>
				);
			})}
		</Menu>
	);
};

const ContextMenuComponent: React.FC<ContextMenuProps> = ({
	position,
	canvasState,
	callbacks,
}) => {
	if (!position) {
		return null;
	}

	return (
		<ContextMenuBody
			position={position}
			canvasState={canvasState}
			callbacks={callbacks}
		/>
	);
};

export const ContextMenu = memo(ContextMenuComponent);

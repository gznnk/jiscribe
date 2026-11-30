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
import { useCommandState } from "../../../hooks/useCommandState";

/**
 * Both kinds resolve label / shortcut / enabled from the command registry;
 * they differ only in execution wiring: "command" dispatches via the gesture
 * system (data-action), "callback" invokes callbacks[commandId] directly
 * (definition-only commands such as paste).
 *
 * An item with `isShownWhenEnabledOnly` is left out while its command cannot run,
 * for a command that only means something for some selections (the flow
 * commands); every other item stays, drawn disabled. A separator left with
 * nothing after it before the next one, or at the end, is dropped with them.
 */
type CommandMenuItem =
	| { type: "command"; commandId: string; isShownWhenEnabledOnly?: true }
	| { type: "callback"; commandId: string }
	| { type: "separator" };

type ContextMenuProps = {
	position: { clientX: number; clientY: number } | null;
	canvasState: CanvasControllerState;
	callbacks: Record<string, () => void>;
};

type ContextMenuBodyProps = {
	position: { clientX: number; clientY: number };
	canvasState: CanvasControllerState;
	callbacks: Record<string, () => void>;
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
	const { left, top } = useContextMenuPosition(position, menuRef);

	const menuItems: CommandMenuItem[] = [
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
		{ type: "command", commandId: "placeInFlow", isShownWhenEnabledOnly: true },
		{
			type: "command",
			commandId: "removeFromFlow",
			isShownWhenEnabledOnly: true,
		},
		{
			type: "command",
			commandId: "moveUpInFlow",
			isShownWhenEnabledOnly: true,
		},
		{
			type: "command",
			commandId: "moveDownInFlow",
			isShownWhenEnabledOnly: true,
		},
		{ type: "separator" },
		{ type: "command", commandId: "layoutTopToBottom" },
		{ type: "command", commandId: "layoutLeftToRight" },
		{ type: "command", commandId: "routeConnectors" },
		{ type: "separator" },
		{ type: "command", commandId: "export" },
	];

	const shownItems = menuItems.filter((item) => {
		if (item.type !== "command" || item.isShownWhenEnabledOnly !== true) {
			return true;
		}
		return resolveCommand(item.commandId)?.enabled === true;
	});
	// A separator with nothing but another separator (or the end) after it divides nothing.
	const visibleItems = shownItems.filter(
		(item, index) =>
			item.type !== "separator" ||
			(index + 1 < shownItems.length &&
				shownItems[index + 1].type !== "separator"),
	);

	return (
		<Menu ref={menuRef} style={{ left, top }}>
			{visibleItems.map((item, index) => {
				if (item.type === "separator") {
					return <MenuSeparator key={`sep-${index}`} role="separator" />;
				}

				const resolved = resolveCommand(item.commandId);
				if (!resolved) {
					return null;
				}

				const { command, enabled } = resolved;
				const shortcuts = command.shortcuts
					? getPlatformShortcuts(command.shortcuts)
					: null;
				const firstShortcut = shortcuts?.[0];

				// Execution wiring is the only difference between the two kinds.
				const executionProps =
					item.type === "callback"
						? {
								"data-testid": `context-menu-callback:${command.id}`,
								"data-gesture": "none",
								onClick: enabled ? callbacks[command.id] : undefined,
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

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
import type {
	CanvasControllerState,
	ContextMenuPosition,
} from "../../../CanvasTypes";
import {
	formatShortcut,
	getPlatformShortcuts,
	resolveCommandLabel,
} from "../../../commands/CommandUtils";
import {
	FLOW_INSERT_CHILD_TYPES,
	FLOW_INSERT_COMMAND_IDS,
	isFlowInsertChildTypeOffered,
} from "../../../commands/flow/flowInsertChildTypes";
import { commandAction } from "../../../gestures/handlers/menu/utils/menuActions";
import { useCommandState } from "../../../hooks/useCommandState";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";

/**
 * Both kinds resolve label / shortcut / enabled from the command registry;
 * they differ only in execution wiring: "command" dispatches via the gesture
 * system (data-action), "callback" invokes callbacks[commandId] directly
 * (definition-only commands such as paste).
 */
type CommandMenuItem =
	| { type: "command"; commandId: string }
	| { type: "callback"; commandId: string }
	| { type: "separator" };

type ContextMenuProps = {
	position: ContextMenuPosition | null;
	canvasState: CanvasControllerState;
	callbacks: Record<string, () => void>;
};

type ContextMenuBodyProps = {
	position: ContextMenuPosition;
	canvasState: CanvasControllerState;
	callbacks: Record<string, () => void>;
};

/**
 * The menu a flow's "+" opens: one item per type it can put in whose type and
 * command this canvas registers (isFlowInsertChildTypeOffered), each running the
 * command that inserts at the place the menu was opened for
 * (InsertFlowChildCommands).
 */
const FlowInsertMenuBody: React.FC<{
	position: ContextMenuPosition;
	canvasState: CanvasControllerState;
}> = ({ position, canvasState }) => {
	const menuRef = useRef<HTMLDivElement>(null);
	const messages = useCanvasMessages();
	const locale = useCanvasLocale();
	const registries = useCanvasRegistries();
	const resolveCommand = useCommandState(canvasState);
	const { left, top } = useContextMenuPosition(position, menuRef);

	return (
		<Menu ref={menuRef} style={{ left, top }}>
			{FLOW_INSERT_CHILD_TYPES.map((childType) => {
				const resolved = isFlowInsertChildTypeOffered(childType, registries)
					? resolveCommand(FLOW_INSERT_COMMAND_IDS[childType])
					: null;
				if (resolved === null) {
					return null;
				}
				return (
					<MenuItem
						key={childType}
						data-kind="menu"
						data-id="context-menu"
						data-action={commandAction(resolved.command.id)}
					>
						<MenuItemLabel>
							{resolveCommandLabel(resolved.command, messages, locale)}
						</MenuItemLabel>
					</MenuItem>
				);
			})}
		</Menu>
	);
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
		{ type: "command", commandId: "layoutTopToBottom" },
		{ type: "command", commandId: "layoutLeftToRight" },
		{ type: "command", commandId: "routeConnectors" },
		{ type: "separator" },
		{ type: "command", commandId: "export" },
	];

	return (
		<Menu ref={menuRef} style={{ left, top }}>
			{menuItems.map((item, index) => {
				if (item.type === "separator") {
					return <MenuSeparator key={`sep-${index}`} />;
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

	if (position.flowInsert) {
		return <FlowInsertMenuBody position={position} canvasState={canvasState} />;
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

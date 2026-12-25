import type { CanvasRegistries } from "./CanvasRegistries";
import type { CanvasPlugin } from "../../plugin/CanvasPlugin";
import { alignCommands } from "../commands/arrange/align/AlignCommands";
import { distributeCommands } from "../commands/arrange/align/DistributeCommands";
import { BringForwardCommand } from "../commands/arrange/BringForwardCommand";
import { BringToFrontCommand } from "../commands/arrange/BringToFrontCommand";
import {
	LayoutLeftToRightCommand,
	LayoutTopToBottomCommand,
} from "../commands/arrange/layout/LayoutCommands";
import { createRouteConnectorsCommand } from "../commands/arrange/layout/RouteConnectorsCommand";
import { moveCommands } from "../commands/arrange/MoveCommands";
import { SendBackwardCommand } from "../commands/arrange/SendBackwardCommand";
import { SendToBackCommand } from "../commands/arrange/SendToBackCommand";
import { SwapArrowsCommand } from "../commands/arrow/SwapArrowsCommand";
import type { Command } from "../commands/CommandTypes";
import { ResetConnectorRouteCommand } from "../commands/connector/ResetConnectorRouteCommand";
import {
	SetRoutingCurvedCommand,
	SetRoutingOrthogonalCommand,
	SetRoutingOrthogonalRoundedCommand,
	SetRoutingStraightCommand,
	SetRoutingStraightRoundedCommand,
} from "../commands/connector/SetConnectorRoutingCommand";
import { FinishPathDrawCommand } from "../commands/draw/FinishPathDrawCommand";
import { RemoveLastPathPointCommand } from "../commands/draw/RemoveLastPathPointCommand";
import { ExportCommand } from "../commands/export/ExportCommand";
import { GroupCommand } from "../commands/group/GroupCommand";
import { UngroupCommand } from "../commands/group/UngroupCommand";
import { RedoCommand } from "../commands/history/RedoCommand";
import { UndoCommand } from "../commands/history/UndoCommand";
import { CopyCommand } from "../commands/selection/CopyCommand";
import { CutCommand } from "../commands/selection/CutCommand";
import { DeleteCommand } from "../commands/selection/DeleteCommand";
import { DeselectAllCommand } from "../commands/selection/DeselectAllCommand";
import { DuplicateCommand } from "../commands/selection/DuplicateCommand";
import { EscapeSelectionCommand } from "../commands/selection/EscapeSelectionCommand";
import { PasteCommand } from "../commands/selection/PasteCommand";
import { SelectAllCommand } from "../commands/selection/SelectAllCommand";
import { SelectNextTextSlotCommand } from "../commands/selection/SelectNextTextSlotCommand";
import { SelectPreviousTextSlotCommand } from "../commands/selection/SelectPreviousTextSlotCommand";
import { ToggleAutoHeightCommand } from "../commands/shape/ToggleAutoHeightCommand";
import { ToggleLockAspectRatioCommand } from "../commands/shape/ToggleLockAspectRatioCommand";
import { ToggleTextLayoutCommand } from "../commands/shape/ToggleTextLayoutCommand";
import { ToggleTextVerticalBasisCommand } from "../commands/shape/ToggleTextVerticalBasisCommand";
import { CommitTextEditCommand } from "../commands/text/CommitTextEditCommand";
import { createEditLinkCommand } from "../commands/text/EditLinkCommand";
import { StartTextEditCommand } from "../commands/text/StartTextEditCommand";
import { ToggleHighlightCommand } from "../commands/text/ToggleHighlightCommand";
import { toggleTextFormatCommands } from "../commands/text/ToggleTextFormatCommands";
import { CloseCanvasCommand } from "../commands/view/CloseCanvasCommand";
import { EscapeCanvasCommand } from "../commands/view/EscapeCanvasCommand";
import { OpenCanvasCommand } from "../commands/view/OpenCanvasCommand";
import { ResetZoomCommand } from "../commands/view/ResetZoomCommand";
import { ShortcutHelpCommand } from "../commands/view/ShortcutHelpCommand";
import { TogglePreviewCommand } from "../commands/view/TogglePreviewCommand";
import { TogglePropertyPanelCommand } from "../commands/view/TogglePropertyPanelCommand";
import { ToggleSidebarsCommand } from "../commands/view/ToggleSidebarsCommand";
import { ToggleStencilLibraryCommand } from "../commands/view/ToggleStencilLibraryCommand";
import { ZoomInCommand } from "../commands/view/ZoomInCommand";
import { ZoomOutCommand } from "../commands/view/ZoomOutCommand";
import { ZoomToFitCommand } from "../commands/view/ZoomToFitCommand";
import { ZoomToSelectionCommand } from "../commands/view/ZoomToSelectionCommand";
import { findLinkFieldSectionId } from "../ui/menu/utils/findLinkFieldSectionId";

/**
 * Every command available to a canvas whatever its registries, in registration order.
 * `createCanvasRegistries` registers all of these by default, or a filtered
 * subset when `config.commands` restricts the enabled command ids.
 */
export const ALL_COMMANDS: Command[] = [
	// Path drawing commands. canExecute keeps them apart from every built-in
	// sharing their keys, except where a host takes undo / redo through a
	// callback (Canvas's onUndo), which useKeyboardShortcuts runs without asking
	// canExecute: ahead of UndoCommand, Ctrl+Z reaches the path's last vertex
	// before that callback.
	FinishPathDrawCommand,
	RemoveLastPathPointCommand,
	// Edit commands
	UndoCommand,
	RedoCommand,
	// Clipboard commands
	CopyCommand,
	CutCommand,
	PasteCommand,
	DuplicateCommand,
	// Selection commands
	SelectAllCommand,
	DeselectAllCommand,
	EscapeSelectionCommand,
	SelectNextTextSlotCommand,
	SelectPreviousTextSlotCommand,
	DeleteCommand,
	// Arrange commands
	BringToFrontCommand,
	BringForwardCommand,
	SendBackwardCommand,
	SendToBackCommand,
	// Align (6) and distribute (2) commands
	...alignCommands,
	...distributeCommands,
	// Automatic layout commands
	LayoutTopToBottomCommand,
	LayoutLeftToRightCommand,
	// Move (nudge) commands: 8 commands (up/down/left/right x normal/Shift)
	...moveCommands,
	// Arrow commands
	SwapArrowsCommand,
	// Connector routing commands
	SetRoutingStraightCommand,
	SetRoutingStraightRoundedCommand,
	SetRoutingOrthogonalCommand,
	SetRoutingOrthogonalRoundedCommand,
	SetRoutingCurvedCommand,
	ResetConnectorRouteCommand,
	// Group commands
	GroupCommand,
	UngroupCommand,
	// Shape commands
	ToggleAutoHeightCommand,
	ToggleLockAspectRatioCommand,
	ToggleTextLayoutCommand,
	ToggleTextVerticalBasisCommand,
	// Text commands
	StartTextEditCommand,
	CommitTextEditCommand,
	// Text format commands, then the marks that carry a value of their own
	...toggleTextFormatCommands,
	ToggleHighlightCommand,
	createEditLinkCommand(findLinkFieldSectionId),
	// Opening a canvas object and going back
	OpenCanvasCommand,
	CloseCanvasCommand,
	EscapeCanvasCommand,
	// View commands
	ZoomInCommand,
	ZoomOutCommand,
	ResetZoomCommand,
	ZoomToFitCommand,
	ZoomToSelectionCommand,
	ShortcutHelpCommand,
	ToggleStencilLibraryCommand,
	TogglePropertyPanelCommand,
	ToggleSidebarsCommand,
	TogglePreviewCommand,
	// Export command (opens the dialog; the export itself runs via callback)
	ExportCommand,
];

/**
 * Clears the bundle's command registry and registers the enabled commands.
 *
 * Clears first so re-running it — tests, partial init, hot reload — never leaves
 * stale commands behind: the registry always ends up with exactly the listed
 * command ids. `routeConnectors` is built here, per canvas, after `ALL_COMMANDS`.
 *
 * @param registries Target bundle to populate.
 * @param commandIds When provided, only commands whose id is included are
 * registered (enables per-canvas command restriction). Defaults to all.
 * @param plugins Command-contributing plugins, registered after `ALL_COMMANDS` in
 * declaration order and marked as contributed, so a keystroke they share with a
 * built-in is offered to them first (`CommandRegistry.findAllByShortcut`): a
 * contributed command claims the key whenever its `canExecute` is true. They
 * pass through the same `commandIds` filter, so a host still narrows the
 * built-in and the contributed set with one list. A contributed id that is
 * already taken throws (`CommandRegistry.register`).
 *
 * Throws when `openCanvas` ends up registered without `closeCanvas`, whose buttons
 * are the way back on every device.
 */
export const initializeCommands = (
	registries: CanvasRegistries,
	commandIds?: readonly string[],
	plugins?: readonly CanvasPlugin[],
): void => {
	registries.command.clear();
	const contributed = (plugins ?? []).flatMap(
		(plugin) => plugin.commands ?? [],
	);
	const enabled = commandIds ? new Set(commandIds) : undefined;
	const isEnabled = (command: Command): boolean =>
		enabled === undefined || enabled.has(command.id);
	registries.command
		.registerAll(ALL_COMMANDS.filter(isEnabled))
		.registerAll(
			[createRouteConnectorsCommand(registries, plugins)].filter(isEnabled),
		)
		.registerAll(contributed.filter(isEnabled), "contributed");
	if (
		registries.command.get(OpenCanvasCommand.id) !== undefined &&
		registries.command.get(CloseCanvasCommand.id) === undefined
	) {
		throw new Error(
			`the command "${OpenCanvasCommand.id}" is enabled without "${CloseCanvasCommand.id}": a person who opened a canvas object would have no way back`,
		);
	}
};

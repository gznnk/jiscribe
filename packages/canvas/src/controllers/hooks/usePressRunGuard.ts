import {
	type MouseEvent,
	type PointerEvent,
	useLayoutEffect,
	useMemo,
	useRef,
} from "react";

import { RedoCommand } from "../commands/history/RedoCommand";
import { UndoCommand } from "../commands/history/UndoCommand";
import { parseMenuAction } from "../gestures/handlers/menu/utils/menuActions";
import type { ClickSnapshot } from "../gestures/recognizer/GestureRecognizerTypes";
import { isDoubleClick } from "../gestures/recognizer/utils/isDoubleClick";

/** Presses following each other as closely as the two of a double-click do. */
type PressRun = {
	/** The screen in sight when the run began. */
	screenKey: number;
	/** The history command whose button the run is on; null for a run on anything else. */
	historyCommandId: string | null;
	lastPress: ClickSnapshot;
};

type PressRunGuardHandlers = {
	onPointerDownCapture: (event: PointerEvent) => void;
	onClickCapture: (event: MouseEvent) => void;
};

const HISTORY_COMMAND_IDS: readonly string[] = [UndoCommand.id, RedoCommand.id];

const readPressedHistoryCommandId = (
	target: EventTarget | null,
): string | null => {
	const action =
		target instanceof Element
			? parseMenuAction(
					target.closest("[data-action]")?.getAttribute("data-action") ??
						undefined,
				)
			: null;
	return action?.kind === "command" &&
		HISTORY_COMMAND_IDS.includes(action.commandId)
		? action.commandId
		: null;
};

/**
 * Keeps a run of quick presses from landing on what another screen has at the same
 * place, once one of them has switched the screen: an opened canvas's bar starts with
 * the way back, which puts its undo where the main document's has redo. The rest of a run
 * on undo or redo goes on as that command, on the screen now in sight; the rest of any
 * other run (the back button pressed twice, a third press after the double-click that
 * opened the canvas) does nothing.
 *
 * @param screenKey - Tells the screens apart; changing it is what a switch is
 * @param runHistoryCommand - Runs `undo` or `redo` on the screen in sight
 * @returns Handlers for the element around every screen, on the capture phase, so
 *   that they come ahead of the recognizer and of a host's own buttons. Stable
 */
export const usePressRunGuard = (
	screenKey: number,
	runHistoryCommand: (commandId: string) => void,
): PressRunGuardHandlers => {
	// In a layout effect, unlike useLatestRef: the next press can come before the
	// passive effects of the commit that switched the screen.
	const screenKeyRef = useRef(screenKey);
	const runHistoryCommandRef = useRef(runHistoryCommand);
	useLayoutEffect(() => {
		screenKeyRef.current = screenKey;
		runHistoryCommandRef.current = runHistoryCommand;
	});
	const pressRunRef = useRef<PressRun | null>(null);
	const isClickRefusedRef = useRef(false);

	return useMemo(
		() => ({
			onPointerDownCapture: (event) => {
				const press: ClickSnapshot = {
					clientPos: { x: event.clientX, y: event.clientY },
					time: event.timeStamp,
					button: event.button,
					pointerType: event.pointerType,
				};
				const previousRun = pressRunRef.current;
				const isRunGoingOn = isDoubleClick(
					previousRun?.lastPress ?? null,
					press,
				);
				const hasSwitched =
					isRunGoingOn && previousRun?.screenKey !== screenKeyRef.current;
				isClickRefusedRef.current = hasSwitched;
				if (previousRun === null || !hasSwitched) {
					pressRunRef.current = {
						screenKey: screenKeyRef.current,
						historyCommandId: readPressedHistoryCommandId(event.target),
						lastPress: press,
					};
					return;
				}
				pressRunRef.current = { ...previousRun, lastPress: press };
				event.stopPropagation();
				if (previousRun.historyCommandId !== null) {
					runHistoryCommandRef.current(previousRun.historyCommandId);
				}
			},
			onClickCapture: (event) => {
				if (isClickRefusedRef.current) {
					isClickRefusedRef.current = false;
					event.preventDefault();
					event.stopPropagation();
				}
			},
		}),
		[screenKeyRef, runHistoryCommandRef],
	);
};

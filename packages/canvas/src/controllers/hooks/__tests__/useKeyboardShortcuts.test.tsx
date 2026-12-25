// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { createTestPathDrawMode } from "../../__tests__/support/createTestPathDraw";
import type { CanvasControllerState } from "../../CanvasTypes";
import { createCommandState } from "../../commands/__tests__/support/createCommandState";
import { twoRectsWithConnectorDoc } from "../../commands/__tests__/support/fixtures";
import type { Command } from "../../commands/CommandTypes";
import { NOTICE_DETAILS_PROPS } from "../../notices/noticeDetailsElement";
import type { CanvasRegistries } from "../../registries/CanvasRegistries";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { useKeyboardShortcuts } from "../useKeyboardShortcuts";

/**
 * Which command a keystroke reaches when several share its binding: the matches
 * are walked in registry order (contributed ahead of built-ins), and the first
 * that has a callback or can execute takes the key. Also that the recognizer's
 * pending gestures are dispatched and committed before the key is decided, and
 * that Escape mid-marquee cancels the drag rather than reaching the commands,
 * and that preview and a held press take only view commands. And which keys are
 * left to what holds the focus: a field, a notice's details, a button.
 */

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: { unmount: () => void }[] = [];

/** A contributed command bound to Ctrl+V, the binding the built-in paste holds. */
const contributedPasteCommand = (canExecute: boolean): Command => ({
	id: "plugin.pasteIntoCell",
	label: "Paste into cell",
	shortcuts: { default: [{ code: "KeyV", ctrl: true }] },
	canExecute: () => canExecute,
	execute: (state) => state,
});

/** A contributed command bound to Ctrl+K that runs only while something is selected. */
const selectionOnlyCommand: Command = {
	id: "plugin.selectionOnly",
	label: "Selection only",
	shortcuts: { default: [{ code: "KeyK", ctrl: true }] },
	canExecute: (state) => state.selection.objectIds.length > 0,
	execute: (state) => state,
};

/** A contributed command that always runs, bound to Enter alone and to it with each modifier. */
const enterCommand: Command = {
	id: "plugin.enter",
	label: "Enter",
	shortcuts: {
		default: [
			{ code: "Enter" },
			{ code: "Enter", ctrl: true },
			{ code: "Enter", meta: true },
			{ code: "Enter", alt: true },
			{ code: "Enter", shift: true },
		],
	},
	canExecute: () => true,
	execute: (state) => state,
};

const initialCanvasState = createCommandState(twoRectsWithConnectorDoc);

/** Stands in for a drag under way; only its kind is read before dispatch. */
const withDrag = (
	kind: "marquee" | "move",
	canvasState: CanvasControllerState = initialCanvasState,
): CanvasControllerState => ({
	...canvasState,
	drag: {
		kind,
		startSnapshot: {},
		snapFeedback: null,
		axisLockFeedback: null,
		edgeScrollEnabled: true,
	} as unknown as CanvasControllerState["drag"],
});

const selectedCanvasState: CanvasControllerState = {
	...initialCanvasState,
	selection: { ...initialCanvasState.selection, objectIds: ["rect-1"] },
};

const mountShortcuts = (
	registries: CanvasRegistries,
	callbacks: Partial<Record<string, () => void>>,
	/**
	 * Stands in for the recognizer's drain; receives the Probe's state setter so it
	 * can play the gesture actions it would dispatch.
	 */
	onProcessPendingGestures: (
		setCanvasState: (canvasState: CanvasControllerState) => void,
	) => void = () => {},
	/** The state the Probe starts from. */
	startCanvasState: CanvasControllerState = initialCanvasState,
) => {
	const containerElement = document.createElement("div");
	document.body.appendChild(containerElement);
	const dispatch = vi.fn();
	const processPendingGestures = vi.fn();

	const Probe = () => {
		const [canvasState, setCanvasState] = useState(startCanvasState);
		useKeyboardShortcuts({
			containerRef: { current: containerElement },
			canvasState,
			dispatch,
			callbacks,
			processPendingGestures: () => {
				processPendingGestures();
				onProcessPendingGestures(setCanvasState);
			},
			registries,
		});
		return null;
	};

	const root = createRoot(document.createElement("div"));
	roots.push(root);
	act(() => {
		root.render(<Probe />);
	});

	return {
		dispatch,
		processPendingGestures,
		/**
		 * Fires Ctrl+<code> and reports whether it was claimed. `targetElement` is
		 * appended inside the container and fires the key, as a focused field would;
		 * omitted, the container fires it.
		 */
		pressCtrl: (code: string, targetElement?: HTMLElement) => {
			const event = new KeyboardEvent("keydown", {
				code,
				ctrlKey: true,
				bubbles: true,
				cancelable: true,
			});
			if (targetElement) {
				containerElement.appendChild(targetElement);
			}
			(targetElement ?? containerElement).dispatchEvent(event);
			return event.defaultPrevented;
		},
		/** Fires Enter with the given modifiers from an element inside the container, and reports whether it was claimed. */
		pressEnter: (
			targetElement: HTMLElement,
			modifiers: Pick<
				KeyboardEventInit,
				"ctrlKey" | "metaKey" | "altKey" | "shiftKey"
			> = {},
		) => {
			const event = new KeyboardEvent("keydown", {
				key: "Enter",
				code: "Enter",
				...modifiers,
				bubbles: true,
				cancelable: true,
			});
			containerElement.appendChild(targetElement);
			targetElement.dispatchEvent(event);
			return event.defaultPrevented;
		},
		/** Fires Escape, with Shift when `shiftKey`, and reports whether it was claimed. */
		pressEscape: (shiftKey = false) => {
			const event = new KeyboardEvent("keydown", {
				key: "Escape",
				code: "Escape",
				shiftKey,
				bubbles: true,
				cancelable: true,
			});
			containerElement.dispatchEvent(event);
			return event.defaultPrevented;
		},
	};
};

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
	document.body.replaceChildren();
});

describe("useKeyboardShortcuts", () => {
	it("gives a shared key to a contributed command that can execute ahead of the paste callback", () => {
		const registries = createTestRegistries();
		registries.command.register(contributedPasteCommand(true), "contributed");
		const paste = vi.fn();
		const { dispatch, pressCtrl } = mountShortcuts(registries, { paste });

		expect(pressCtrl("KeyV")).toBe(true);
		expect(dispatch).toHaveBeenCalledWith({
			type: "COMMAND",
			commandId: "plugin.pasteIntoCell",
		});
		expect(paste).not.toHaveBeenCalled();
	});

	it("falls through to the paste callback while the contributed command cannot execute", () => {
		const registries = createTestRegistries();
		registries.command.register(contributedPasteCommand(false), "contributed");
		const paste = vi.fn();
		const { dispatch, pressCtrl } = mountShortcuts(registries, { paste });

		expect(pressCtrl("KeyV")).toBe(true);
		expect(paste).toHaveBeenCalledTimes(1);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("runs the paste callback when only the built-in claims the key", () => {
		const paste = vi.fn();
		const { dispatch, pressCtrl } = mountShortcuts(createTestRegistries(), {
			paste,
		});

		expect(pressCtrl("KeyV")).toBe(true);
		expect(paste).toHaveBeenCalledTimes(1);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("runs an undo callback without consulting canExecute", () => {
		// The fixture state has no history, so the built-in undo cannot execute.
		const undo = vi.fn();
		const { dispatch, pressCtrl } = mountShortcuts(createTestRegistries(), {
			undo,
		});

		expect(pressCtrl("KeyZ")).toBe(true);
		expect(undo).toHaveBeenCalledTimes(1);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("takes back a path's last vertex on Ctrl+Z ahead of an undo callback", () => {
		const undo = vi.fn();
		const { dispatch, pressCtrl } = mountShortcuts(
			createTestRegistries(),
			{ undo },
			undefined,
			{ ...initialCanvasState, mode: createTestPathDrawMode() },
		);

		expect(pressCtrl("KeyZ")).toBe(true);
		expect(dispatch).toHaveBeenCalledWith({
			type: "COMMAND",
			commandId: "removeLastPathPoint",
		});
		expect(undo).not.toHaveBeenCalled();
	});

	it("leaves the key to the browser when no matching command can execute", () => {
		const { dispatch, pressCtrl } = mountShortcuts(createTestRegistries(), {});

		expect(pressCtrl("KeyZ")).toBe(false);
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("dispatches a built-in command that can execute", () => {
		const { dispatch, pressCtrl } = mountShortcuts(createTestRegistries(), {});

		expect(pressCtrl("KeyA")).toBe(true);
		expect(dispatch).toHaveBeenCalledWith({
			type: "COMMAND",
			commandId: "selectAll",
		});
	});

	it("decides the key against the state the pending gestures leave behind", () => {
		const registries = createTestRegistries();
		registries.command.register(selectionOnlyCommand, "contributed");
		const { dispatch, processPendingGestures, pressCtrl } = mountShortcuts(
			registries,
			{},
			(setCanvasState) => {
				// Plays a marquee's dragEnd selecting a shape, as the drain would dispatch it.
				setCanvasState({
					...initialCanvasState,
					selection: {
						...initialCanvasState.selection,
						objectIds: ["rect-1"],
					},
				});
			},
		);

		expect(pressCtrl("KeyK")).toBe(true);
		expect(processPendingGestures).toHaveBeenCalledTimes(1);
		expect(processPendingGestures.mock.invocationCallOrder[0]).toBeLessThan(
			dispatch.mock.invocationCallOrder[0],
		);
		expect(dispatch).toHaveBeenCalledWith({
			type: "COMMAND",
			commandId: "plugin.selectionOnly",
		});
	});

	it("drains the pending gestures ahead of a callback-executed command", () => {
		const paste = vi.fn();
		const { processPendingGestures, pressCtrl } = mountShortcuts(
			createTestRegistries(),
			{ paste },
		);

		expect(pressCtrl("KeyV")).toBe(true);
		expect(processPendingGestures.mock.invocationCallOrder[0]).toBeLessThan(
			paste.mock.invocationCallOrder[0],
		);
	});

	it.each([
		["an input", () => document.createElement("input")],
		["a textarea", () => document.createElement("textarea")],
		["a select", () => document.createElement("select")],
		[
			"a contenteditable element",
			() => {
				const editableElement = document.createElement("div");
				editableElement.contentEditable = "true";
				// jsdom does not implement isContentEditable, which the hook reads.
				Object.defineProperty(editableElement, "isContentEditable", {
					value: true,
				});
				return editableElement;
			},
		],
	])("leaves a key fired from %s to that field", (_, createField) => {
		const undo = vi.fn();
		const { dispatch, processPendingGestures, pressCtrl } = mountShortcuts(
			createTestRegistries(),
			{ undo },
		);

		expect(pressCtrl("KeyA", createField())).toBe(false);
		expect(pressCtrl("KeyZ", createField())).toBe(false);
		expect(dispatch).not.toHaveBeenCalled();
		expect(undo).not.toHaveBeenCalled();
		expect(processPendingGestures).not.toHaveBeenCalled();
	});

	it("still takes a key fired from an element that is not a field", () => {
		const { dispatch, pressCtrl } = mountShortcuts(createTestRegistries(), {});

		expect(pressCtrl("KeyA", document.createElement("button"))).toBe(true);
		expect(dispatch).toHaveBeenCalledWith({
			type: "COMMAND",
			commandId: "selectAll",
		});
	});

	it("leaves every key fired inside a notice's opened details to them", () => {
		const undo = vi.fn();
		const { dispatch, processPendingGestures, pressCtrl } = mountShortcuts(
			createTestRegistries(),
			{ undo },
		);
		const detailsElement = document.createElement("div");
		Object.entries(NOTICE_DETAILS_PROPS).forEach(([name, value]) => {
			detailsElement.setAttribute(name, value);
		});

		expect(pressCtrl("KeyA", detailsElement)).toBe(false);
		expect(pressCtrl("KeyZ", detailsElement)).toBe(false);
		expect(dispatch).not.toHaveBeenCalled();
		expect(undo).not.toHaveBeenCalled();
		expect(processPendingGestures).not.toHaveBeenCalled();
	});

	describe("Enter on a button", () => {
		const mountEnterCommand = () => {
			const registries = createTestRegistries();
			registries.command.register(enterCommand);
			return mountShortcuts(registries, {});
		};

		const createOptedOutElement = (tagName: "button" | "div"): HTMLElement => {
			const element = document.createElement(tagName);
			element.dataset.gesture = "none";
			return element;
		};

		it("presses a button that takes its own events, whatever command holds the key", () => {
			const { dispatch, pressEnter } = mountEnterCommand();

			expect(pressEnter(createOptedOutElement("button"))).toBe(false);
			expect(dispatch).not.toHaveBeenCalled();
		});

		it.each([["ctrlKey"], ["metaKey"], ["altKey"], ["shiftKey"]] as const)(
			"is still the canvas's with %s held",
			(modifier) => {
				const { dispatch, pressEnter } = mountEnterCommand();

				expect(
					pressEnter(createOptedOutElement("button"), { [modifier]: true }),
				).toBe(true);
				expect(dispatch).toHaveBeenCalledTimes(1);
			},
		);

		it.each([
			["a button the gestures drive", () => document.createElement("button")],
			[
				"an opted-out element that is no button",
				() => createOptedOutElement("div"),
			],
		])("is still the canvas's on %s", (_name, createTarget) => {
			const { dispatch, pressEnter } = mountEnterCommand();

			expect(pressEnter(createTarget())).toBe(true);
			expect(dispatch).toHaveBeenCalledTimes(1);
		});
	});

	describe("Escape during a drag", () => {
		it.each([
			["Escape", false],
			["Shift+Escape", true],
		])(
			"cancels a marquee on %s instead of running a command",
			(_, shiftKey) => {
				const { dispatch, processPendingGestures, pressEscape } =
					mountShortcuts(
						createTestRegistries(),
						{},
						undefined,
						withDrag("marquee", selectedCanvasState),
					);

				expect(pressEscape(shiftKey)).toBe(true);
				expect(dispatch).toHaveBeenCalledTimes(1);
				expect(dispatch).toHaveBeenCalledWith({ type: "CANCEL_DRAG" });
				expect(processPendingGestures).toHaveBeenCalledTimes(1);
			},
		);

		it("cancels a marquee the pending gestures start in the same frame", () => {
			const { dispatch, processPendingGestures, pressEscape } = mountShortcuts(
				createTestRegistries(),
				{},
				(setCanvasState) => {
					// Plays a marquee's dragStart, as the drain would dispatch it.
					setCanvasState(withDrag("marquee"));
				},
			);

			expect(pressEscape()).toBe(true);
			expect(dispatch).toHaveBeenCalledTimes(1);
			expect(dispatch).toHaveBeenCalledWith({ type: "CANCEL_DRAG" });
			expect(processPendingGestures).toHaveBeenCalledTimes(1);
		});

		it("runs escapeSelection with no drag under way", () => {
			const { dispatch, processPendingGestures, pressEscape } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				selectedCanvasState,
			);

			expect(pressEscape()).toBe(true);
			expect(dispatch).toHaveBeenCalledTimes(1);
			expect(dispatch).toHaveBeenCalledWith({
				type: "COMMAND",
				commandId: "escapeSelection",
			});
			expect(processPendingGestures).toHaveBeenCalledTimes(1);
		});

		it("leaves Escape to the commands during a drag other than a marquee", () => {
			const { dispatch, processPendingGestures, pressEscape } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				withDrag("move", selectedCanvasState),
			);

			expect(pressEscape()).toBe(true);
			expect(dispatch).toHaveBeenCalledTimes(1);
			expect(dispatch).toHaveBeenCalledWith({
				type: "COMMAND",
				commandId: "escapeSelection",
			});
			expect(processPendingGestures).toHaveBeenCalledTimes(1);
		});
	});

	it("leaves the pending gestures to their frame for a key no command claims", () => {
		const { processPendingGestures, pressCtrl } = mountShortcuts(
			createTestRegistries(),
			{},
		);

		expect(pressCtrl("KeyQ")).toBe(false);
		expect(processPendingGestures).not.toHaveBeenCalled();
	});

	describe("in preview", () => {
		const previewCanvasState: CanvasControllerState = {
			...initialCanvasState,
			previewOwner: "toggle",
		};

		it("swallows a key a non-view command would take, without running it", () => {
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				previewCanvasState,
			);

			expect(pressCtrl("KeyA")).toBe(true);
			expect(dispatch).not.toHaveBeenCalled();
		});

		it("swallows a callback-executed command's key without calling it", () => {
			const undo = vi.fn();
			const paste = vi.fn();
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{ undo, paste },
				undefined,
				previewCanvasState,
			);

			expect(pressCtrl("KeyZ")).toBe(true);
			expect(pressCtrl("KeyV")).toBe(true);
			expect(undo).not.toHaveBeenCalled();
			expect(paste).not.toHaveBeenCalled();
			expect(dispatch).not.toHaveBeenCalled();
		});

		it("still runs a view command", () => {
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				previewCanvasState,
			);

			expect(pressCtrl("Equal")).toBe(true);
			expect(dispatch).toHaveBeenCalledWith({
				type: "COMMAND",
				commandId: "zoomIn",
			});
		});

		it("runs a view command sharing the key of a non-view one offered ahead of it", () => {
			const registries = createTestRegistries();
			registries.command.register(
				{
					id: "plugin.zoomKeyEdit",
					label: "Edit on the zoom key",
					category: "edit",
					shortcuts: { default: [{ code: "Equal", ctrl: true }] },
					canExecute: () => true,
					execute: (state) => state,
				},
				"contributed",
			);
			const { dispatch, pressCtrl } = mountShortcuts(
				registries,
				{},
				undefined,
				previewCanvasState,
			);

			expect(pressCtrl("Equal")).toBe(true);
			expect(dispatch).toHaveBeenCalledWith({
				type: "COMMAND",
				commandId: "zoomIn",
			});
			expect(dispatch).toHaveBeenCalledTimes(1);
		});

		it("leaves a key no command would take while editing to the browser", () => {
			// Nothing to undo: the same key is left to the browser while editing.
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				previewCanvasState,
			);

			expect(pressCtrl("KeyZ")).toBe(false);
			expect(dispatch).not.toHaveBeenCalled();
		});
	});

	describe("while a press is held", () => {
		const pressHeldState: CanvasControllerState = {
			...initialCanvasState,
			isPressHeld: true,
		};

		it("swallows a key a non-view command would take, without running it", () => {
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				pressHeldState,
			);

			expect(pressCtrl("KeyA")).toBe(true);
			expect(dispatch).not.toHaveBeenCalled();
		});

		it("swallows a callback-executed command's key without calling it", () => {
			const undo = vi.fn();
			const paste = vi.fn();
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{ undo, paste },
				undefined,
				pressHeldState,
			);

			expect(pressCtrl("KeyZ")).toBe(true);
			expect(pressCtrl("KeyV")).toBe(true);
			expect(undo).not.toHaveBeenCalled();
			expect(paste).not.toHaveBeenCalled();
			expect(dispatch).not.toHaveBeenCalled();
		});

		it("still runs a view command", () => {
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				pressHeldState,
			);

			expect(pressCtrl("Equal")).toBe(true);
			expect(dispatch).toHaveBeenCalledWith({
				type: "COMMAND",
				commandId: "zoomIn",
			});
		});

		it("leaves a key no command claims to the browser", () => {
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				undefined,
				pressHeldState,
			);

			expect(pressCtrl("KeyZ")).toBe(false);
			expect(dispatch).not.toHaveBeenCalled();
		});

		it("runs the command once the pending gestures release the press", () => {
			const { dispatch, pressCtrl } = mountShortcuts(
				createTestRegistries(),
				{},
				(setCanvasState) => {
					setCanvasState(initialCanvasState);
				},
				pressHeldState,
			);

			expect(pressCtrl("KeyA")).toBe(true);
			expect(dispatch).toHaveBeenCalledWith({
				type: "COMMAND",
				commandId: "selectAll",
			});
		});
	});
});

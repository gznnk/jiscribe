import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { applyActions } from "./support/dispatch";
import { twoRectsDoc } from "./support/fixtures";
import type {
	CanvasControllerState,
	CanvasDrag,
	PathPreview,
} from "../../CanvasTypes";
import type { CanvasAction } from "../CanvasActions";

const setHeld = (isHeld: boolean): CanvasAction => ({
	type: "SET_PAN_KEY_HELD",
	isHeld,
});

/** A state with a drag open; the reducer reads no more of it than that it is there. */
const draggingState = (
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState =>
	createTestState(twoRectsDoc, {
		...overrides,
		drag: { kind: "inert" } as unknown as CanvasDrag,
	});

describe("canvasReducer - SET_PAN_KEY_HELD", () => {
	it("starts lowered", () => {
		expect(createTestState(twoRectsDoc).isPanKeyHeld).toBe(false);
	});

	it("raises and lowers the flag", () => {
		const raised = applyActions(createTestState(twoRectsDoc), [setHeld(true)]);
		expect(raised.isPanKeyHeld).toBe(true);

		const lowered = applyActions(raised, [setHeld(false)]);
		expect(lowered.isPanKeyHeld).toBe(false);
	});

	it("returns the state as it is for a value that changes nothing", () => {
		const lowered = createTestState(twoRectsDoc);
		expect(applyActions(lowered, [setHeld(false)])).toBe(lowered);

		const raised = createTestState(twoRectsDoc, { isPanKeyHeld: true });
		expect(applyActions(raised, [setHeld(true)])).toBe(raised);
	});

	it("refuses to raise it while a drag is open", () => {
		const dragging = draggingState();

		expect(applyActions(dragging, [setHeld(true)])).toBe(dragging);
	});

	it("refuses to raise it while a modal is up", () => {
		const withModal = createTestState(twoRectsDoc, { activeModal: "export" });

		expect(applyActions(withModal, [setHeld(true)])).toBe(withModal);
	});

	it("lowers it while a drag is open or a modal is up", () => {
		const dragging = draggingState({ isPanKeyHeld: true });
		const withModal = createTestState(twoRectsDoc, {
			isPanKeyHeld: true,
			activeModal: "export",
		});

		expect(applyActions(dragging, [setHeld(false)]).isPanKeyHeld).toBe(false);
		expect(applyActions(withModal, [setHeld(false)]).isPanKeyHeld).toBe(false);
	});

	it("hides an open path's rubber band when raised, and leaves it alone when lowered", () => {
		const pathPreview: PathPreview = {
			point: { x: 10, y: 20 },
			snapFeedback: null,
			axisLockFeedback: null,
			isClosing: false,
		};

		const raised = applyActions(createTestState(twoRectsDoc, { pathPreview }), [
			setHeld(true),
		]);
		expect(raised.pathPreview).toBeNull();

		const lowered = applyActions(
			createTestState(twoRectsDoc, { isPanKeyHeld: true, pathPreview }),
			[setHeld(false)],
		);
		expect(lowered.pathPreview).toBe(pathPreview);
	});
});

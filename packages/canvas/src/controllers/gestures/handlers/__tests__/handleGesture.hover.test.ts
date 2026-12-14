import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../../selection/__tests__/support/textSlotPartSelection";
import type { Gesture } from "../../recognizer/GestureRecognizerTypes";
import { handleGesture } from "../handleGesture";

const registries = createTestRegistries();

/** A rect whose body text is open for editing, so a press on the background would commit it. */
const editingState = (): CanvasControllerState =>
	({
		objects: {
			a: { id: "a", type: "rect", text: { body: { text: "old text" } } },
		} as unknown as Record<string, ObjectState>,
		rootIds: ["a"],
		selection: selectionOf(["a"], textSlotPartSelection("body")),
		multiSelectGroup: null,
		contextMenuPosition: null,
		objectMenuOpenId: null,
		mode: { kind: "textEdit", draft: { text: "edited text" } },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		commitVersion: 0,
		drag: null,
		previewOwner: null,
	}) as unknown as CanvasControllerState;

const hover = (targetKind: string): Gesture =>
	({
		type: "hover",
		pointerType: "mouse",
		button: -1,
		target: null,
		targetKind,
		targetId: targetKind,
		start: { x: 10, y: 10 },
		last: { x: 10, y: 10 },
		delta: { x: 0, y: 0 },
		clientStart: { x: 10, y: 10 },
		clientLast: { x: 10, y: 10 },
		clientDelta: { x: 0, y: 0 },
		mods: { shift: false, alt: false, ctrl: false, meta: false },
		getHovered: () => [],
		time: 0,
	}) as unknown as Gesture;

describe("handleGesture - hover", () => {
	it("returns the state as it is, leaving an open text edit open", () => {
		const state = editingState();

		expect(handleGesture(state, hover("canvas"), registries)).toBe(state);
	});
});

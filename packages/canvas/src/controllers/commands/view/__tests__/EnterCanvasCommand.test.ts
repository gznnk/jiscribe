import { describe, expect, it } from "vitest";

import {
	insideFrame,
	openedOn,
	outerDoc,
} from "../../../reducer/__tests__/support/nestedCanvas";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../selection/__tests__/support/selectionOf";
import { EnterCanvasCommand } from "../EnterCanvasCommand";

const registries = createTestRegistries();

const selecting = (...ids: string[]) =>
	openedOn(outerDoc(), { selection: selectionOf(ids) });

describe("EnterCanvasCommand", () => {
	it("asks to enter the sole selected canvas object", () => {
		const state = selecting("frame-1");
		expect(EnterCanvasCommand.canExecute(state, registries)).toBe(true);
		expect(EnterCanvasCommand.execute(state, registries)).toEqual({
			...state,
			pendingScopeChange: { kind: "enter", frameId: "frame-1" },
		});
	});

	it.each([
		["nothing is selected", selecting()],
		["the selection holds another object too", selecting("frame-1", "outer-1")],
		["the selected object is no canvas", selecting("outer-1")],
		["the person is inside a canvas object already", insideFrame()],
		["a modal is open", { ...selecting("frame-1"), activeModal: "export" }],
		[
			"the context menu is open",
			{
				...selecting("frame-1"),
				contextMenuPosition: { clientX: 0, clientY: 0 },
			},
		],
	] as const)("is unavailable while %s", (_, state) => {
		expect(EnterCanvasCommand.canExecute(state, registries)).toBe(false);
	});
});

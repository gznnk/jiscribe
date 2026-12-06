import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasAction } from "../../reducer/CanvasActions";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { enqueueClipboardPaste } from "../useClipboardPaste";

const registries = createTestRegistries();

const rect = (id: string) => ({
	id,
	type: "rect",
	cx: 0,
	cy: 0,
	width: 10,
	height: 10,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
	text: { body: { text: "" } },
});

/** A clipboard holding one group, with `group` laid over the group's state. */
const clipboardText = (group: Record<string, unknown>): string =>
	JSON.stringify({
		__type: "jiscribe-canvas-clipboard",
		version: 1,
		center: { x: 0, y: 0 },
		rootIds: ["g1"],
		objects: {
			r1: { ...rect("r1"), parentId: "g1" },
			r2: { ...rect("r2"), parentId: "g1" },
			g1: {
				id: "g1",
				type: "group",
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
				childIds: ["r1", "r2"],
				...group,
			},
		},
	});

/** Pastes `text` as what the OS clipboard holds (readText only, no internal copy, no part picked). */
const pasteFromOsClipboard = async (text: string): Promise<CanvasAction[]> => {
	vi.stubGlobal("navigator", {
		clipboard: { readText: () => Promise.resolve(text) },
	});
	const dispatched: CanvasAction[] = [];
	await enqueueClipboardPaste(
		{ current: Promise.resolve() },
		(action) => {
			dispatched.push(action);
		},
		registries.objectStateValidator,
		registries.objectMapper,
		() => null,
		() => false,
	);
	return dispatched;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("pasting from the OS clipboard through enqueueClipboardPaste", () => {
	it("hands the reducer the objects of a well-formed group", async () => {
		const dispatched = await pasteFromOsClipboard(clipboardText({}));

		expect(dispatched).toHaveLength(1);
		const [action] = dispatched;
		expect(action.type).toBe("PASTE_CLIPBOARD");
		expect(
			action.type === "PASTE_CLIPBOARD" ? action.objects?.rootIds : undefined,
		).toEqual(["g1"]);
	});

	it("pastes nothing for a group whose parentId names itself", async () => {
		const text = clipboardText({ parentId: "g1" });
		const dispatched = await pasteFromOsClipboard(text);

		expect(dispatched).toEqual([
			{
				type: "PASTE_CLIPBOARD",
				text,
				objects: null,
				partsJson: null,
				html: null,
			},
		]);
	});
});

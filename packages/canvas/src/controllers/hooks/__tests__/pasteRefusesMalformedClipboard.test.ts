import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasAction } from "../../reducer/CanvasActions";
import { createCanvasDocValidatorRegistry } from "../../registries/createCanvasDocValidatorRegistry";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { enqueueClipboardPaste } from "../useClipboardPaste";

const registries = createTestRegistries();
const docValidatorRegistry = createCanvasDocValidatorRegistry(undefined);
const readDocValidatorRegistry = () => docValidatorRegistry;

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

/** A clipboard holding one embedded canvas, whose `doc` is `embeddedDoc`. */
const embeddedCanvasClipboardText = (embeddedDoc: unknown): string =>
	JSON.stringify({
		__type: "jiscribe-canvas-clipboard",
		version: 1,
		center: { x: 0, y: 0 },
		rootIds: ["c1"],
		objects: {
			c1: {
				id: "c1",
				type: "canvas",
				cx: 0,
				cy: 0,
				width: 320,
				height: 200,
				doc: embeddedDoc,
			},
		},
	});

/** Pastes `text` as what the OS clipboard holds, with no internal clipboard to fall back on. */
const pasteFromOsClipboard = async (text: string): Promise<CanvasAction[]> => {
	vi.stubGlobal("navigator", {
		clipboard: { readText: () => Promise.resolve(text) },
	});
	const dispatched: CanvasAction[] = [];
	await enqueueClipboardPaste(
		{ current: Promise.resolve() },
		null,
		(action) => {
			dispatched.push(action);
		},
		registries.objectStateValidator,
		registries.objectMapper,
		readDocValidatorRegistry,
	);
	return dispatched;
};

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("pasting from the OS clipboard through enqueueClipboardPaste", () => {
	it("dispatches PASTE for a well-formed group", async () => {
		const dispatched = await pasteFromOsClipboard(clipboardText({}));

		expect(dispatched.map(({ type }) => type)).toEqual(["PASTE"]);
	});

	it("pastes nothing for a group whose parentId names itself", async () => {
		const dispatched = await pasteFromOsClipboard(
			clipboardText({ parentId: "g1" }),
		);

		expect(dispatched).toEqual([{ type: "CLOSE_CONTEXT_MENU" }]);
	});

	it("pastes nothing for an embedded canvas whose document fails the full check", async () => {
		const dispatched = await pasteFromOsClipboard(
			embeddedCanvasClipboardText({
				version: 1,
				root: [{ id: "inner", type: "rect" }],
			}),
		);

		expect(dispatched).toEqual([{ type: "CLOSE_CONTEXT_MENU" }]);
	});

	it("pastes an embedded canvas with its document normalized", async () => {
		const dispatched = await pasteFromOsClipboard(
			embeddedCanvasClipboardText({
				version: 1,
				root: [
					{ id: "inner", type: "rect", x: 0, y: 0, width: 10, height: 10 },
				],
				view: { open: "no-such-mode" },
			}),
		);

		expect(dispatched).toHaveLength(1);
		const [paste] = dispatched;
		expect(paste.type).toBe("PASTE");
		const { doc } = (paste as Extract<CanvasAction, { type: "PASTE" }>).data
			.objects.c1 as unknown as { doc: { view: unknown } };
		expect(doc.view).toEqual({});
	});
});

import { afterEach, describe, expect, it, vi } from "vitest";

import { stubCssColorSupport } from "../../../foundation/color/__tests__/support/stubCssColorSupport";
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

/** A clipboard holding one nested canvas, whose `doc` is `nestedDoc`. */
const nestedCanvasClipboardText = (nestedDoc: unknown): string =>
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
				doc: nestedDoc,
			},
		},
	});

/**
 * A clipboard holding a rect and a connector out of it, `run` being the one run of
 * the rect's body or of the connector's label.
 */
const clipboardTextWithRun = (
	run: Record<string, unknown>,
	place: "body" | "label",
): string => {
	const marked = [{ text: "docs", ...run }];
	return JSON.stringify({
		__type: "jiscribe-canvas-clipboard",
		version: 1,
		center: { x: 0, y: 0 },
		rootIds: ["r1", "c1"],
		objects: {
			r1: {
				...rect("r1"),
				text: { body: { text: place === "body" ? marked : "" } },
			},
			c1: {
				id: "c1",
				type: "connector",
				points: [],
				source: { owner: { id: "r1" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 90, y: 0 } } },
				text: { label: { text: place === "label" ? marked : "" } },
			},
		},
	});
};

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

	it("pastes nothing for a nested canvas whose document fails the full check", async () => {
		const dispatched = await pasteFromOsClipboard(
			nestedCanvasClipboardText({
				version: 1,
				root: [{ id: "inner", type: "rect" }],
			}),
		);

		expect(dispatched).toEqual([{ type: "CLOSE_CONTEXT_MENU" }]);
	});

	it("pastes a nested canvas with its document normalized", async () => {
		const dispatched = await pasteFromOsClipboard(
			nestedCanvasClipboardText({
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

	describe.each(["body", "label"] as const)("a run in a %s", (place) => {
		it("pastes with a link, a highlight and inline code", async () => {
			stubCssColorSupport();
			const dispatched = await pasteFromOsClipboard(
				clipboardTextWithRun(
					{ link: "https://example.com/", highlight: "#ffe08a", code: true },
					place,
				),
			);

			expect(dispatched.map(({ type }) => type)).toEqual(["PASTE"]);
		});

		it.each([
			{ highlight: "red;}body{x:y" },
			{ highlight: "auto" },
			{ link: "javascript:alert(1)" },
			{ code: false },
		])("pastes nothing with %o", async (run) => {
			stubCssColorSupport();
			const dispatched = await pasteFromOsClipboard(
				clipboardTextWithRun(run, place),
			);

			expect(dispatched).toEqual([{ type: "CLOSE_CONTEXT_MENU" }]);
		});
	});
});

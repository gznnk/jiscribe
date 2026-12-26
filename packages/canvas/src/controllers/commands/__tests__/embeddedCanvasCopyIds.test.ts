import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import {
	createCanvasParser,
	readChildren,
	readEmbeddedDoc,
} from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createCommandState } from "./support/createCommandState";
import { runCommand } from "./support/dispatch";
import { canvasToDoc } from "../../../states/canvas/CanvasMapper";
import type { EmbeddedCanvasState } from "../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { CanvasAction } from "../../reducer/CanvasActions";
import { createCanvasReducer } from "../../reducer/canvasReducer";
import { handlePaste } from "../../reducer/handlers/handlePaste";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { EMBEDDED_DOC_TREE_DEFINITIONS } from "../../utils/tree/embeddedDocTreeDefinitions";
import { CopyCommand } from "../selection/CopyCommand";

/**
 * Every way an embedded canvas is copied on the canvas — paste, Duplicate and an
 * Alt drag, all ending in cloneObjects — gives the copy's document objects ids
 * of their own, so the file saved afterwards still parses (ids are unique
 * across the whole file, embedded documents included).
 */

const registries = createTestRegistries();
const parser = createCanvasParser();

const rectDoc = (id: string, x: number) => ({
	id,
	type: "rect",
	x,
	y: 0,
	width: 40,
	height: 40,
});

const embeddedDoc = {
	version: 1,
	background: "#ffffff",
	root: [
		rectDoc("inner-a", 0),
		{
			id: "inner-g",
			type: "group",
			children: [rectDoc("inner-b", 100), rectDoc("inner-c", 200)],
		},
		{
			id: "inner-line",
			type: "connector",
			source: { owner: { id: "inner-a" }, anchor: { kind: "center" } },
			target: { owner: { id: "inner-b" }, anchor: { kind: "center" } },
		},
		{
			id: "inner-frame",
			type: "canvas",
			x: 0,
			y: 100,
			width: 80,
			height: 60,
			doc: { version: 1, root: [rectDoc("deep", 0)] },
		},
	],
};

/** A canvas holding one embedded canvas, which is selected. */
const createEmbeddedCanvasState = (): CanvasControllerState => {
	const parsed = parser.parse(
		JSON.stringify({
			version: 1,
			root: [
				{
					id: "frame",
					type: "canvas",
					x: 0,
					y: 0,
					width: 320,
					height: 200,
					doc: embeddedDoc,
				},
			],
		}),
	);
	if (parsed.kind !== "ok") {
		throw new Error(`fixture does not parse: ${JSON.stringify(parsed)}`);
	}
	return createCommandState(parsed.doc, { selection: selectionOf(["frame"]) });
};

/** Every object id of a document, those of the canvases in it included, in document order. */
const collectIds = (doc: CanvasDoc): string[] => {
	const ids: string[] = [];
	const visit = (objects: readonly ObjectDoc[]): void => {
		objects.forEach((object) => {
			ids.push(object.id);
			const heldDoc = readEmbeddedDoc(object, EMBEDDED_DOC_TREE_DEFINITIONS);
			if (heldDoc !== null) {
				ids.push(...collectIds(heldDoc));
			}
			visit(readChildren(object, EMBEDDED_DOC_TREE_DEFINITIONS));
		});
	};
	visit(doc.root);
	return ids;
};

/**
 * Checks the copy of `frame` that `after` added: a document of its own under
 * fresh ids, its connector following the copied ends, the original left as it
 * was, and the whole file still parsing.
 */
const expectCopyWithFreshEmbeddedIds = (
	before: CanvasControllerState,
	after: CanvasControllerState,
): void => {
	const original = after.objects.frame as EmbeddedCanvasState;
	const [copyId] = Object.keys(after.objects).filter(
		(id) => !(id in before.objects),
	);
	const copy = after.objects[copyId] as EmbeddedCanvasState;

	expect(copy.type).toBe("canvas");
	expect(original.doc).toBe((before.objects.frame as EmbeddedCanvasState).doc);
	expect(collectIds(original.doc)).toEqual([
		"inner-a",
		"inner-g",
		"inner-b",
		"inner-c",
		"inner-line",
		"inner-frame",
		"deep",
	]);

	const copiedIds = collectIds(copy.doc);
	expect(copiedIds).toHaveLength(7);
	expect(new Set(copiedIds).size).toBe(7);
	for (const copiedId of copiedIds) {
		expect(collectIds(original.doc)).not.toContain(copiedId);
		expect(copiedId).not.toBe(copyId);
		expect(copiedId).not.toBe("frame");
	}
	const [copiedA, , copiedB, , copiedLine] = copiedIds;
	const copiedConnector = copy.doc.root.find(
		(object) => object.id === copiedLine,
	) as unknown as {
		source: { owner: { id: string } };
		target: { owner: { id: string } };
	};
	expect(copiedConnector.source.owner.id).toBe(copiedA);
	expect(copiedConnector.target.owner.id).toBe(copiedB);

	const savedDoc = canvasToDoc(after, registries.objectMapper);
	expect(parser.parse(JSON.stringify(savedDoc)).kind).toBe("ok");
};

/** An Alt drag frame on `targetId`, `delta` from where it started; Ctrl keeps snapping out of it. */
const altDrag = (
	type: "dragStart" | "drag" | "dragEnd",
	targetId: string,
	delta: { x: number; y: number },
): CanvasAction =>
	({
		type: "GESTURE",
		gesture: {
			type,
			button: 0,
			pointerType: "mouse",
			targetKind: "object",
			targetId,
			start: { x: 0, y: 0 },
			last: delta,
			clientLast: delta,
			delta,
			clientDelta: delta,
			mods: { shift: false, alt: true, ctrl: true, meta: false },
		},
	}) as unknown as CanvasAction;

describe("copying an embedded canvas re-issues the ids of its document", () => {
	it("paste", () => {
		const state = createEmbeddedCanvasState();
		const clipboard = CopyCommand.execute(state, registries).internalClipboard;
		expect(clipboard).not.toBeNull();

		expectCopyWithFreshEmbeddedIds(
			state,
			handlePaste(state, clipboard!, registries),
		);
	});

	it("Duplicate", () => {
		const state = createEmbeddedCanvasState();

		expectCopyWithFreshEmbeddedIds(state, runCommand(state, "duplicate"));
	});

	it("Alt drag", () => {
		const state = createEmbeddedCanvasState();
		const reducer = createCanvasReducer(registries);

		const released = [
			altDrag("dragStart", "frame", { x: 10, y: 10 }),
			altDrag("drag", "frame", { x: 400, y: 0 }),
			altDrag("dragEnd", "frame", { x: 400, y: 0 }),
		].reduce(reducer, state);

		expectCopyWithFreshEmbeddedIds(state, released);
	});
});

import type { CanvasDoc } from "@jiscribe/doc";
import { createCanvasParser } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { rectDoc } from "./support/fixtures";
import {
	canvasToDoc,
	canvasToState,
} from "../../../states/canvas/CanvasMapper";
import type { CanvasControllerState } from "../../CanvasTypes";
import { readCachedSnapshotDoc } from "../../history/readCachedSnapshotDoc";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { createCanvasReducer } from "../canvasReducer";

const registries = createTestRegistries();
const canvasReducer = createCanvasReducer(registries);

/** A type no registry of this canvas carries, as a newer build would have written it. */
const hexagram = {
	id: "hexagram-1",
	type: "hexagram",
	x: 40,
	y: 40,
	spikes: 6,
};

/** rect-1, the unknown object, rect-2, and a connector from rect-1 to the unknown object. */
const docWithUnknownObject: CanvasDoc = {
	version: 1,
	root: [
		rectDoc("rect-1", 0, 0),
		hexagram,
		rectDoc("rect-2", 100, 100),
		{
			id: "connector-1",
			type: "connector",
			source: { owner: { id: "rect-1" }, anchor: { kind: "center" } },
			target: { owner: { id: "hexagram-1" }, anchor: { kind: "center" } },
		},
	],
} as unknown as CanvasDoc;

/** The document the canvas would hand the host on save. */
const savedDoc = (state: CanvasControllerState): CanvasDoc =>
	readCachedSnapshotDoc(state.history.present, registries.objectMapper, "file");

const rootIdsOf = (doc: CanvasDoc): string[] =>
	doc.root.map((object) => object.id);

/** Parses as a host reloading the saved file would, failing the test when it does not. */
const expectLoadable = (doc: CanvasDoc): void => {
	expect(createCanvasParser().parse(JSON.stringify(doc)).kind).toBe("ok");
};

const command = (
	state: CanvasControllerState,
	commandId: string,
): CanvasControllerState =>
	canvasReducer(state, { type: "COMMAND", commandId });

describe("canvasReducer: objects of a type the canvas does not carry", () => {
	it("are out of reach of select-all, and survive deleting everything else", () => {
		const selected = command(
			createTestState(docWithUnknownObject),
			"selectAll",
		);
		expect([...selected.selection.objectIds].sort()).toEqual([
			"rect-1",
			"rect-2",
		]);

		const after = command(selected, "delete");

		// The connector went with rect-1, the way a connector goes with its shape.
		expect(rootIdsOf(savedDoc(after))).toEqual(["hexagram-1"]);
		expect(savedDoc(after).root[0]).toEqual(hexagram);
		expectLoadable(savedDoc(after));
	});

	it("survive grouping what is around them, and undo brings the document back as it was", () => {
		const grouped = command(
			createTestState(docWithUnknownObject, {
				selection: selectionOf(["rect-1", "rect-2"]),
			}),
			"group",
		);

		const groupedDoc = savedDoc(grouped);
		expect(rootIdsOf(groupedDoc)).toContain("hexagram-1");
		expect(rootIdsOf(groupedDoc)).toContain("connector-1");
		expectLoadable(groupedDoc);

		const undone = command(grouped, "undo");
		expect(JSON.stringify(savedDoc(undone))).toBe(
			JSON.stringify(docWithUnknownObject),
		);
	});

	it("come in with a document synced from outside and go out with the next commit", () => {
		const synced = canvasReducer(createTestState(docWithUnknownObject), {
			type: "SYNC_EXTERNAL",
			payload: canvasToState(
				docWithUnknownObject,
				registries.objectMapper,
				registries.objectContentResizer,
			),
			doc: docWithUnknownObject,
		});
		// The entry answers the host's doc itself (openedDoc), so the state is
		// what has to hold the opaque objects
		expect(
			rootIdsOf(
				canvasToDoc(
					synced.history.present.source,
					registries.objectMapper,
					"file",
				),
			),
		).toEqual(rootIdsOf(docWithUnknownObject));

		const after = command(
			canvasReducer(synced, { type: "SET_SELECTION", ids: ["rect-2"] }),
			"delete",
		);
		expect(rootIdsOf(savedDoc(after))).toEqual([
			"rect-1",
			"hexagram-1",
			"connector-1",
		]);
		expectLoadable(savedDoc(after));
	});

	it("keep a page document whole, the canvas drawing neither of its types", () => {
		const pageDoc = {
			version: 1,
			background: "#fffef8",
			root: [
				{
					id: "body",
					type: "page",
					headingNumbers: true,
					children: [
						{ id: "p1", type: "paragraph", kind: "title", text: "Spec" },
						{ id: "p2", type: "paragraph", text: [{ text: "Intro" }] },
					],
				},
			],
		} as unknown as CanvasDoc;

		const { source } = createTestState(pageDoc).history.present;

		expect(source.objects).toEqual({});
		const writtenDoc = canvasToDoc(source, registries.objectMapper, "file");
		expect(writtenDoc).toEqual(pageDoc);
		expectLoadable(writtenDoc);
	});
});

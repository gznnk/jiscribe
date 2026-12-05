// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { canvasToDoc } from "../../../states/canvas/CanvasMapper";
import type { CanvasControllerState } from "../../CanvasTypes";
import type { CanvasAction } from "../../reducer/CanvasActions";
import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createInitialControllerState } from "../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../registries/createCanvasRegistries";
import { useSyncExternalDoc } from "../useSyncExternalDoc";
import { createSelfSaveNonceTracker } from "../utils/createSelfSaveNonceTracker";

/**
 * What the hook decides is *which* action an incoming doc becomes — an edit to
 * the document on screen (SYNC_EXTERNAL, history kept) or another document taking
 * its place (LOAD_DOCUMENT, history dropped). The reducer's side of that split is
 * covered by canvasReducer.externalSync.test.ts, so these only watch dispatch.
 */

// Without this React treats every `act` below as unsupported and warns, the
// flushes being correct all the same.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const registries = createTestRegistries();

/** One rect at the given x; two docs with the same x are content-identical. */
const docWithRectAt = (x: number): CanvasDoc =>
	({
		version: 1,
		root: [{ id: "rect-1", type: "rect", x, y: 0, width: 10, height: 10 }],
	}) as unknown as CanvasDoc;

const roots: { unmount: () => void }[] = [];

/**
 * Mounts the hook against a canvas state built from `initialDoc` (or the
 * `canvasState` given), and returns the
 * dispatch spy plus a way to re-render with whatever the host passes next. The
 * state stays put across re-renders, as it does in production until the reducer
 * has run — dispatch is a spy here, so nothing is ever applied.
 */
const mountWithDoc = (
	initialDoc: CanvasDoc,
	initialDocLoadId?: string,
	canvasState: CanvasControllerState = createInitialControllerState(
		initialDoc,
		registries,
	),
) => {
	const dispatch = vi.fn<(action: CanvasAction) => void>();
	const selfSaveNonceTracker = createSelfSaveNonceTracker();

	const Probe = ({
		doc,
		docLoadId,
	}: {
		doc: CanvasDoc;
		docLoadId: string | undefined;
	}) => {
		useSyncExternalDoc({
			canvasDoc: doc,
			syncNonce: undefined,
			docLoadId,
			canvasState,
			dispatch,
			resetGestureState: () => {},
			selfSaveNonceTracker,
			registries,
		});
		return null;
	};

	const host = document.createElement("div");
	const root = createRoot(host);
	roots.push(root);
	const syncFromHost = (doc: CanvasDoc, docLoadId?: string) => {
		act(() => {
			root.render(<Probe doc={doc} docLoadId={docLoadId} />);
		});
	};
	syncFromHost(initialDoc, initialDocLoadId);

	return { dispatch, syncFromHost };
};

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
});

describe("useSyncExternalDoc", () => {
	it("ignores the doc it was mounted with (the reducer already holds it)", () => {
		const { dispatch } = mountWithDoc(docWithRectAt(0), "file-a");
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("loads the document when the host reports another load", () => {
		const { dispatch, syncFromHost } = mountWithDoc(docWithRectAt(0), "file-a");

		syncFromHost(docWithRectAt(50), "file-b");

		expect(dispatch).toHaveBeenCalledTimes(1);
		expect(dispatch.mock.calls[0][0].type).toBe("LOAD_DOCUMENT");
	});

	it("syncs an edit to the same load as an external change", () => {
		const { dispatch, syncFromHost } = mountWithDoc(docWithRectAt(0), "file-a");

		syncFromHost(docWithRectAt(50), "file-a");

		expect(dispatch).toHaveBeenCalledTimes(1);
		expect(dispatch.mock.calls[0][0].type).toBe("SYNC_EXTERNAL");
	});

	it("loads a document that reads the same as the one on screen", () => {
		const { dispatch, syncFromHost } = mountWithDoc(docWithRectAt(0), "file-a");

		// Identical content is skipped outright while the load holds, so this is the
		// case that only the load id can tell apart.
		syncFromHost(docWithRectAt(0), "file-a");
		expect(dispatch).not.toHaveBeenCalled();

		syncFromHost(docWithRectAt(0), "file-b");
		expect(dispatch).toHaveBeenCalledTimes(1);
		expect(dispatch.mock.calls[0][0].type).toBe("LOAD_DOCUMENT");
	});

	it("treats every doc as an external change for a host that passes no load id", () => {
		const { dispatch, syncFromHost } = mountWithDoc(docWithRectAt(0));

		syncFromHost(docWithRectAt(50));
		syncFromHost(docWithRectAt(100));

		expect(dispatch).toHaveBeenCalledTimes(2);
		expect(dispatch.mock.calls.map((call) => call[0].type)).toEqual([
			"SYNC_EXTERNAL",
			"SYNC_EXTERNAL",
		]);
	});

	it("skips the host's own doc echoed back after an undo to the opened document", () => {
		// More decimals than a save writes and a default spelled out: what the
		// opened entry keeps verbatim, and a rebuild of it would not.
		const openedDoc = (): CanvasDoc =>
			({
				version: 1,
				root: [
					{
						id: "rect-1",
						type: "rect",
						x: 0.123456,
						y: 0,
						width: 10,
						height: 10,
						rotation: 0,
					},
				],
			}) as unknown as CanvasDoc;
		const reducer = createCanvasReducer(registries);
		const opened = createInitialControllerState(openedDoc(), registries);
		const moved = reducer(
			reducer(opened, { type: "SET_SELECTION", ids: ["rect-1"] }),
			{ type: "COMMAND", commandId: "move-right" },
		);
		const undone = reducer(moved, { type: "COMMAND", commandId: "undo" });
		expect(undone.history.past).toHaveLength(0);

		const { dispatch, syncFromHost } = mountWithDoc(
			openedDoc(),
			"file-a",
			undone,
		);
		syncFromHost(openedDoc(), "file-a");

		expect(dispatch).not.toHaveBeenCalled();
	});
	it("skips the document handed in again when it holds a group of one member, kept through an edit and its undo", () => {
		const singleGroupDoc = (): CanvasDoc =>
			({
				version: 1,
				root: [
					{
						id: "g1",
						type: "group",
						children: [
							{ id: "rect-1", type: "rect", x: 0, y: 0, width: 10, height: 10 },
						],
					},
				],
			}) as unknown as CanvasDoc;
		const reducer = createCanvasReducer(registries);
		const opened = createInitialControllerState(singleGroupDoc(), registries);
		const deleted = reducer(
			reducer(opened, { type: "SET_SELECTION", ids: ["rect-1"] }),
			{ type: "COMMAND", commandId: "delete" },
		);
		const undone = reducer(deleted, { type: "COMMAND", commandId: "undo" });
		expect(undone.objects.g1).toBeDefined();

		for (const canvasState of [opened, undone]) {
			const { dispatch, syncFromHost } = mountWithDoc(
				singleGroupDoc(),
				"file-a",
				canvasState,
			);
			syncFromHost(singleGroupDoc(), "file-a");

			expect(dispatch).not.toHaveBeenCalled();
		}
	});

	it("skips a doc that differs from the one on screen in key order only", () => {
		const { dispatch, syncFromHost } = mountWithDoc(docWithRectAt(0), "file-a");

		syncFromHost(
			{
				root: [
					{ height: 10, width: 10, y: 0, x: 0, type: "rect", id: "rect-1" },
				],
				version: 1,
			} as unknown as CanvasDoc,
			"file-a",
		);

		expect(dispatch).not.toHaveBeenCalled();
	});

	it("syncs an edit keeping the objects it leaves alone, along with the host's doc", () => {
		const twoRectsAt = (x: number): CanvasDoc =>
			({
				version: 1,
				root: [
					{ id: "rect-1", type: "rect", x, y: 0, width: 10, height: 10 },
					{ id: "rect-2", type: "rect", x: 100, y: 0, width: 10, height: 10 },
				],
			}) as unknown as CanvasDoc;
		const canvasState = createInitialControllerState(twoRectsAt(0), registries);
		const { dispatch, syncFromHost } = mountWithDoc(
			twoRectsAt(0),
			"file-a",
			canvasState,
		);

		const editedDoc = twoRectsAt(50);
		syncFromHost(editedDoc, "file-a");

		const action = dispatch.mock.calls[0][0];
		if (action.type !== "SYNC_EXTERNAL") {
			throw new Error(`expected SYNC_EXTERNAL, got ${action.type}`);
		}
		expect(action.doc).toBe(editedDoc);
		expect(action.payload.objects["rect-2"]).toBe(
			canvasState.objects["rect-2"],
		);
		expect(action.payload.objects["rect-1"]).not.toBe(
			canvasState.objects["rect-1"],
		);
	});

	it("loads another document without reusing any object of the one on screen", () => {
		const canvasState = createInitialControllerState(
			docWithRectAt(0),
			registries,
		);
		const { dispatch, syncFromHost } = mountWithDoc(
			docWithRectAt(0),
			"file-a",
			canvasState,
		);

		const loadedDoc = docWithRectAt(0);
		syncFromHost(loadedDoc, "file-b");

		const action = dispatch.mock.calls[0][0];
		if (action.type !== "LOAD_DOCUMENT") {
			throw new Error(`expected LOAD_DOCUMENT, got ${action.type}`);
		}
		expect(action.doc).toBe(loadedDoc);
		expect(action.payload.objects["rect-1"]).not.toBe(
			canvasState.objects["rect-1"],
		);
	});

	describe("with a flow", () => {
		/** A flow stacking the text `t` and the figure `r`, every y left at 0. */
		const flowDocWithText = (text: string): CanvasDoc =>
			({
				version: 1,
				root: [
					{
						id: "f",
						type: "flow",
						x: 0,
						y: 0,
						width: 200,
						children: [
							{ id: "t", type: "text", x: 0, y: 0, text },
							{
								id: "r",
								type: "figure",
								x: 24,
								y: 0,
								width: 152,
								height: 40,
								children: [],
							},
						],
					},
				],
			}) as unknown as CanvasDoc;
		const topOf = (objects: CanvasControllerState["objects"], id: string) => {
			const { cy, height } = objects[id] as unknown as {
				cy: number;
				height: number;
			};
			return cy - height / 2;
		};

		it("skips the host's doc handed in again, though it is not laid out", () => {
			const { dispatch, syncFromHost } = mountWithDoc(
				flowDocWithText("Heading"),
				"file-a",
			);
			syncFromHost(flowDocWithText("Heading"), "file-a");
			expect(dispatch).not.toHaveBeenCalled();
		});

		it("adopts the laid-out doc once, keeping every object, then skips it", () => {
			const reducer = createCanvasReducer(registries);
			const opened = createInitialControllerState(
				flowDocWithText("Heading"),
				registries,
			);
			const laidOutDoc = canvasToDoc(opened, registries.objectMapper);
			const first = mountWithDoc(flowDocWithText("Heading"), "file-a", opened);
			first.syncFromHost(laidOutDoc, "file-a");

			expect(first.dispatch).toHaveBeenCalledTimes(1);
			const action = first.dispatch.mock.calls[0][0];
			if (action.type !== "SYNC_EXTERNAL") {
				throw new Error(`expected SYNC_EXTERNAL, got ${action.type}`);
			}
			for (const id of ["f", "t", "r"]) {
				expect(action.payload.objects[id]).toBe(opened.objects[id]);
			}

			const adopted = reducer(opened, action);
			const second = mountWithDoc(laidOutDoc, "file-a", adopted);
			second.syncFromHost(
				JSON.parse(JSON.stringify(laidOutDoc)) as CanvasDoc,
				"file-a",
			);
			expect(second.dispatch).not.toHaveBeenCalled();
		});

		it("moves a child down when the text above it grows, not reusing its old place", () => {
			const canvasState = createInitialControllerState(
				flowDocWithText("Heading"),
				registries,
			);
			const { dispatch, syncFromHost } = mountWithDoc(
				flowDocWithText("Heading"),
				"file-a",
				canvasState,
			);
			syncFromHost(
				flowDocWithText(
					"A heading long enough to wrap onto more lines than the first one held.",
				),
				"file-a",
			);
			const action = dispatch.mock.calls[0][0];
			if (action.type !== "SYNC_EXTERNAL") {
				throw new Error(`expected SYNC_EXTERNAL, got ${action.type}`);
			}
			expect(topOf(action.payload.objects, "r")).toBeGreaterThan(
				topOf(canvasState.objects, "r"),
			);
		});

		it("stacks the children of a document the host loads", () => {
			const { dispatch, syncFromHost } = mountWithDoc(
				flowDocWithText("Heading"),
				"file-a",
			);
			syncFromHost(flowDocWithText("Another heading"), "file-b");

			const action = dispatch.mock.calls[0][0];
			if (action.type !== "LOAD_DOCUMENT") {
				throw new Error(`expected LOAD_DOCUMENT, got ${action.type}`);
			}
			const { objects } = action.payload;
			const text = objects.t as unknown as { height: number };
			expect(topOf(objects, "t")).toBeGreaterThan(0);
			expect(topOf(objects, "r")).toBeGreaterThan(
				topOf(objects, "t") + text.height,
			);
		});

		it("stacks the children around a text measured again, when the state was measured under an older generation", () => {
			const opened = createInitialControllerState(
				flowDocWithText("Heading"),
				registries,
			);
			// The text as an older measurement left it: far taller than it measures now,
			// with the rect stacked below that height.
			const staleText = {
				...opened.objects.t,
				cy: topOf(opened.objects, "t") + 100,
				height: 200,
			} as CanvasControllerState["objects"][string];
			const staleRect = {
				...opened.objects.r,
				cy: (opened.objects.r as unknown as { cy: number }).cy + 300,
			} as CanvasControllerState["objects"][string];
			const staleObjects = { ...opened.objects, t: staleText, r: staleRect };
			const stale: CanvasControllerState = {
				...opened,
				objects: staleObjects,
				history: {
					...opened.history,
					present: {
						...opened.history.present,
						source: { ...opened.history.present.source, objects: staleObjects },
						textMeasurementGeneration: -1,
					},
				},
			};
			const { dispatch, syncFromHost } = mountWithDoc(
				flowDocWithText("Heading"),
				"file-a",
				stale,
			);
			// Only the flow's fill changes, so both children are reused.
			const changedDoc = flowDocWithText("Heading");
			(changedDoc.root[0] as unknown as { fill: string }).fill = "#eeeeee";
			syncFromHost(changedDoc, "file-a");

			const action = dispatch.mock.calls[0][0];
			if (action.type !== "SYNC_EXTERNAL") {
				throw new Error(`expected SYNC_EXTERNAL, got ${action.type}`);
			}
			const { objects } = action.payload;
			const fresh = createInitialControllerState(
				flowDocWithText("Heading"),
				registries,
			).objects;
			expect(topOf(objects, "t")).toBe(topOf(fresh, "t"));
			expect((objects.t as unknown as { height: number }).height).toBe(
				(fresh.t as unknown as { height: number }).height,
			);
			expect(topOf(objects, "r")).toBe(topOf(fresh, "r"));
		});
	});
});

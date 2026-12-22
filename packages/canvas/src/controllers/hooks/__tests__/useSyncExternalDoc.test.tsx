// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { advanceTextMeasurementGeneration } from "@jiscribe/doc";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { CanvasControllerState } from "../../CanvasTypes";
import {
	dropDocCache,
	resolveDocSnapshot,
} from "../../history/resolveDocSnapshot";
import { applyActions } from "../../reducer/__tests__/support/dispatch";
import {
	LEAVE,
	TEST_VIEWPORT,
	cxOf,
	docObject,
	docOf,
	frameContentOf,
	frameDoc,
	innerDoc,
	insideFrame,
	nestedDocOf,
	nudge,
	outerDoc,
	savedDoc,
	toScreen,
} from "../../reducer/__tests__/support/nestedCanvas";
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

	describe("while inside a canvas object", () => {
		const reducer = createCanvasReducer(registries);

		/** The object with its x, and its box or its nested document changed. */
		const withObject = (
			doc: CanvasDoc,
			id: string,
			change: Record<string, unknown>,
		): CanvasDoc =>
			({
				...doc,
				root: doc.root.map((object) =>
					object.id === id ? { ...object, ...change } : object,
				),
			}) as unknown as CanvasDoc;

		/** inner-1 edited inside frame-1, so the present entry is the nested document's. */
		const editedInside = (): CanvasControllerState =>
			applyActions(insideFrame(), nudge("inner-1"));

		/** What the hook dispatches for `doc`, and the state it leaves. */
		const sync = (state: CanvasControllerState, doc: CanvasDoc) => {
			const { dispatch, syncFromHost } = mountWithDoc(
				savedDoc(state),
				"file-a",
				state,
			);
			syncFromHost(doc, "file-a");
			const actions = dispatch.mock.calls.map(([action]) => action);
			return { actions, synced: actions.reduce(reducer, state) };
		};

		it("skips the whole file handed back as it was committed", () => {
			const state = editedInside();
			const echoed = JSON.parse(JSON.stringify(savedDoc(state))) as CanvasDoc;
			expect(sync(state, echoed).actions).toEqual([]);
		});

		it.each([
			["the committed doc itself", (file: CanvasDoc) => file],
			[
				"a copy of the committed doc",
				(file: CanvasDoc) => JSON.parse(JSON.stringify(file)) as CanvasDoc,
			],
			[
				"a change elsewhere in the file",
				(file: CanvasDoc) => withObject(file, "outer-1", { x: 30 }),
			],
		])(
			"leaves nothing behind on the entry committed inside when handed %s",
			(_, answer) => {
				const state = editedInside();
				const { present } = state.history;
				const file = savedDoc(state);
				// Mounted on the file as it was before the edit: the host passes the
				// committed one as a new `doc`.
				const { dispatch, syncFromHost } = mountWithDoc(
					outerDoc(),
					"file-a",
					state,
				);

				syncFromHost(answer(file), "file-a");
				dispatch.mock.calls.map(([action]) => action).reduce(reducer, state);

				// Built anew: a nested document kept anywhere would come back as it was.
				const past = dropDocCache(present);
				const nestedDoc = nestedDocOf(
					resolveDocSnapshot(past, registries.objectMapper),
				);
				expect(nestedDoc).toEqual(nestedDocOf(file));
				expect(nestedDoc).not.toBe(nestedDocOf(file));
			},
		);

		it("compares nothing when handed the committed doc itself", () => {
			const state = editedInside();
			const file = savedDoc(state);
			const { dispatch, syncFromHost } = mountWithDoc(
				outerDoc(),
				"file-a",
				state,
			);
			const toDoc = vi.spyOn(registries.objectMapper, "toDoc");

			syncFromHost(file, "file-a");

			expect(dispatch).not.toHaveBeenCalled();
			expect(toDoc).not.toHaveBeenCalled();
			toDoc.mockRestore();
		});

		it("takes in a change to the nested document, keeping the objects it leaves alone", () => {
			const state = editedInside();
			const file = savedDoc(state);
			const nestedDoc = withObject(nestedDocOf(file), "inner-1", { x: 40 });
			const newFile = withObject(file, "frame-1", { doc: nestedDoc });

			const { synced } = sync(state, newFile);

			expect(synced.enteredCanvas?.frameId).toBe("frame-1");
			expect(cxOf(synced, "inner-1")).toBe(45);
			for (const id of ["inner-2", "inner-3", "inner-group"]) {
				expect(synced.objects[id]).toBe(state.objects[id]);
			}
			expect(synced.viewport).toBe(state.viewport);
			expect(synced.history.present.scope).toBeNull();
			expect(savedDoc(synced)).toBe(newFile);
			expect(synced.saveRequest).toBe(state.saveRequest);
			expect(synced.selection.objectIds).toEqual([]);
		});

		it("takes in a change elsewhere in the file behind the person", () => {
			const state = editedInside();
			const newFile = withObject(savedDoc(state), "outer-1", { x: 30 });

			const { actions, synced } = sync(state, newFile);

			const [action] = actions;
			if (action.type !== "SYNC_EXTERNAL") {
				throw new Error(`expected SYNC_EXTERNAL, got ${action.type}`);
			}
			// The outer document, told apart from the nested one on the canvas.
			expect(Object.keys(action.payload.objects).sort()).toEqual([
				"frame-1",
				"frame-2",
				"outer-1",
				"outer-2",
				"outer-group",
			]);
			for (const id of ["outer-2", "outer-group", "frame-2"]) {
				expect(action.payload.objects[id]).toBe(
					state.enteredCanvas?.outer.objects[id],
				);
			}
			for (const id of Object.keys(state.objects)) {
				expect(synced.objects[id]).toBe(state.objects[id]);
			}
			const left = applyActions(synced, [LEAVE]);
			expect(cxOf(left, "outer-1")).toBe(35);
			expect(docObject(frameContentOf(left), "inner-1").x).toBe(1);
		});

		it("drops a preview still pending rather than adopting it", () => {
			const state = applyActions(editedInside(), [
				{
					type: "STYLE_INTENT",
					intent: { kind: "fill", color: "#ff0000" },
					commit: false,
				},
			]);
			const { synced } = sync(
				state,
				withObject(savedDoc(state), "outer-1", { x: 30 }),
			);
			expect(synced.objects["inner-1"]).toEqual(
				state.history.present.source.objects["inner-1"],
			);
			expect(synced.objects["inner-1"]).not.toEqual(state.objects["inner-1"]);
		});

		it("puts the person outside when the new file lacks the canvas", () => {
			const state = editedInside();
			const file = savedDoc(state);
			const newFile = {
				...file,
				root: file.root.filter(({ id }) => id !== "frame-1"),
			} as CanvasDoc;

			const { synced } = sync(state, newFile);

			expect(synced.enteredCanvas).toBeNull();
			expect(synced.objects["outer-1"]).toBeDefined();
			expect(synced.objects["inner-1"]).toBeUndefined();
			expect(synced.commitVersion).toBe(state.commitVersion);
			expect(synced.saveRequest).toBe(state.saveRequest);
			expect(synced.viewport.zoom).toBeCloseTo(TEST_VIEWPORT.zoom, 8);
			expect(synced.viewport.minX).toBeCloseTo(TEST_VIEWPORT.minX, 8);
			expect(synced.viewport.minY).toBeCloseTo(TEST_VIEWPORT.minY, 8);
		});

		it("takes the fit again when the canvas object moved, moving nothing being edited", () => {
			const state = editedInside();
			const rect = { x: 500, y: 300, width: 200, height: 100 };

			const { synced } = sync(
				state,
				withObject(savedDoc(state), "frame-1", rect),
			);

			expect(synced.viewport).toBe(state.viewport);
			// The rect against the box captured on entering, the edit inside since
			// having left the frame's content where it was.
			const box = state.enteredCanvas?.contentBox;
			const fit = synced.enteredCanvas?.fit;
			if (!box || !fit) {
				throw new Error("expected to be inside a canvas with content");
			}
			expect(fit.scale).toBeCloseTo(
				Math.min(1, rect.width / box.width, rect.height / box.height),
				10,
			);
			const left = applyActions(synced, [LEAVE]);
			const centre = {
				x: box.x + box.width / 2,
				y: box.y + box.height / 2,
			};
			const beforeOnScreen = toScreen(state.viewport, centre);
			const afterOnScreen = toScreen(left.viewport, { x: 600, y: 350 });
			expect(afterOnScreen.x).toBeCloseTo(beforeOnScreen.x, 6);
			expect(afterOnScreen.y).toBeCloseTo(beforeOnScreen.y, 6);
		});

		it("measures the outer document again when a font landed during the stay", () => {
			const outerText = {
				id: "outer-text",
				type: "text",
				x: 0,
				y: 0,
				text: "Arrives late",
			};
			const rebuiltIds = (hasFontLanded: boolean): boolean => {
				const inside = insideFrame(
					docOf(outerText, frameDoc("frame-1", innerDoc())),
				);
				if (hasFontLanded) {
					advanceTextMeasurementGeneration();
				}
				// Recorded after the font: the nested document is measured under the
				// current generation, the outer one is not.
				const state = applyActions(inside, nudge("inner-1"));
				const resize = vi.spyOn(registries.objectContentResizer, "get");
				sync(state, withObject(savedDoc(state), "frame-1", { x: 210 }));
				const isTextMeasured = resize.mock.calls.some(
					([type]) => type === "text",
				);
				resize.mockRestore();
				return isTextMeasured;
			};
			expect(rebuiltIds(false)).toBe(false);
			expect(rebuiltIds(true)).toBe(true);
		});
	});
});

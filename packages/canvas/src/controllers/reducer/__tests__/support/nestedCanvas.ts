import type { CanvasDoc } from "@jiscribe/doc";
import { calcNestedCanvasFit } from "@jiscribe/doc";
import type { Point } from "@jiscribe/geometry";

import { createTestState } from "./createTestState";
import { applyActions, testReducerRegistries } from "./dispatch";
import { rectDoc } from "./fixtures";
import type { Viewport } from "../../../../rendering/Viewport";
import { canvasToStateReusing } from "../../../../states/canvas/CanvasMapper";
import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { projectSnapshotOutside } from "../../../history/projectSnapshotToScope";
import { resolveDocSnapshot } from "../../../history/resolveDocSnapshot";
import { createNestedCanvasContentReader } from "../../../hooks/utils/createNestedCanvasContentReader";
import type { CanvasAction } from "../../CanvasActions";

/** A document holding `root`, typed past the parser. */
export const docOf = (...root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

/** A group of one member, which settling dissolves once it takes the group for an edited one. */
export const singleMemberGroupDoc = (
	id: string,
	memberId: string,
	x: number,
	y: number,
): unknown => ({ id, type: "group", children: [rectDoc(memberId, x, y)] });

/** Two loose rects and a single-member group, 410 x 210 in all. */
export const innerDoc = (): CanvasDoc =>
	docOf(
		rectDoc("inner-1", 0, 0),
		rectDoc("inner-2", 400, 200),
		singleMemberGroupDoc("inner-group", "inner-3", 200, 100),
	);

/** A `canvas` object drawn well below full size. */
export const frameDoc = (
	id: string,
	doc: CanvasDoc,
	rect: { x: number; y: number; width: number; height: number } = {
		x: 200,
		y: 100,
		width: 100,
		height: 50,
	},
): unknown => ({ id, type: "canvas", ...rect, doc });

/** outer-1, a single-member group and the two canvases frame-1 and frame-2. */
export const outerDoc = (): CanvasDoc =>
	docOf(
		rectDoc("outer-1", 0, 0),
		singleMemberGroupDoc("outer-group", "outer-2", 50, 50),
		frameDoc("frame-1", innerDoc()),
		frameDoc("frame-2", docOf(rectDoc("other-1", 0, 0)), {
			x: 400,
			y: 100,
			width: 100,
			height: 50,
		}),
	);

/** A view the fixture's outer and nested objects are all in, panned and zoomed off the defaults. */
export const TEST_VIEWPORT: Viewport = {
	minX: -30,
	minY: -20,
	width: 1200,
	height: 800,
	zoom: 1.5,
};

/** The canvas opened on `doc`, outside every canvas object. */
export const openedOn = (
	doc: CanvasDoc,
	overrides: Partial<CanvasControllerState> = {},
): CanvasControllerState =>
	createTestState(doc, { viewport: TEST_VIEWPORT, ...overrides });

export const enter = (frameId = "frame-1"): CanvasAction => ({
	type: "ENTER_CANVAS",
	frameId,
});

export const LEAVE: CanvasAction = { type: "LEAVE_CANVAS" };

export const select = (...ids: string[]): CanvasAction => ({
	type: "SET_SELECTION",
	ids,
});

/** Opened on `doc` and inside frame-1. */
export const insideFrame = (
	doc: CanvasDoc = outerDoc(),
): CanvasControllerState => applyActions(openedOn(doc), [enter()]);

/** Selects the object and nudges it right by 1. */
export const nudge = (id: string): CanvasAction[] => [
	select(id),
	{ type: "COMMAND", commandId: "move-right" },
];

/** The file a host would be handed now. */
export const savedDoc = (state: CanvasControllerState): CanvasDoc =>
	resolveDocSnapshot(state.history.present, testReducerRegistries.objectMapper);

/** An object of a document by id, on its top level or in a group there. */
export const docObject = (
	doc: CanvasDoc,
	id: string,
): Record<string, unknown> => {
	const objects = doc.root.flatMap((object) => [
		object,
		...((object as { children?: typeof doc.root }).children ?? []),
	]);
	const object = objects.find((candidate) => candidate.id === id);
	if (object === undefined) {
		throw new Error(`no object ${id}`);
	}
	return object as unknown as Record<string, unknown>;
};

/** The nested document a frame of `doc` holds. */
export const nestedDocOf = (doc: CanvasDoc, frameId = "frame-1"): CanvasDoc =>
	docObject(doc, frameId).doc as CanvasDoc;

/** The nested document a live frame object holds. */
export const frameContentOf = (
	state: CanvasControllerState,
	frameId = "frame-1",
): CanvasDoc => (state.objects[frameId] as NestedCanvasState).doc;

export const cxOf = (state: CanvasControllerState, id: string): number =>
	(state.objects[id] as unknown as { cx: number }).cx;

/** Where a point of the document being edited is drawn, in px of the viewport. */
export const toScreen = (viewport: Viewport, point: Point): Point => ({
	x: (point.x - viewport.minX) * viewport.zoom,
	y: (point.y - viewport.minY) * viewport.zoom,
});

/**
 * Where the drawing puts a nested point in the outer document: read from what
 * the rendering layer is handed, not from what entering captured.
 */
export const nestedToOuter = (
	doc: CanvasDoc,
	frame: { x: number; y: number; width: number; height: number },
	point: Point,
): Point => {
	const { paddedContentBox } = createNestedCanvasContentReader(
		testReducerRegistries,
	)(doc);
	const fit = calcNestedCanvasFit(frame, paddedContentBox);
	return {
		x: point.x * fit.scale + fit.offsetX,
		y: point.y * fit.scale + fit.offsetY,
	};
};

/** The sync the hook dispatches for a document the host changed (useSyncExternalDoc). */
export const syncOf = (
	state: CanvasControllerState,
	doc: CanvasDoc,
): CanvasAction => {
	const { objectMapper, objectContentResizer } = testReducerRegistries;
	const { state: payload } = canvasToStateReusing(
		doc,
		objectMapper,
		objectContentResizer,
		{
			referenceDoc: savedDoc(state),
			committedObjects: projectSnapshotOutside(
				state.history.present,
				objectMapper,
			).source.objects,
			liveObjects: state.enteredCanvas?.outer.objects ?? state.objects,
			remeasure: false,
		},
	);
	return { type: "SYNC_EXTERNAL", payload, doc };
};

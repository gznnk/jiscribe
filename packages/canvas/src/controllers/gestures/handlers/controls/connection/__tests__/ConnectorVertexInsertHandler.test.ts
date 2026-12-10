import type { Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import { connectorLabelToState } from "../../../../../../states/objects/connector/ConnectorMapper";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { connectorLabelPartSelection } from "../../../../../selection/__tests__/support/connectorLabelPartSelection";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { vertexPartSelection } from "../../../../../selection/__tests__/support/vertexPartSelection";
import { readTextEditDraft } from "../../../../../utils/uiState/readTextEditDraft";
import type { HoveredElement } from "../../../../recognizer/GestureRecognizerTypes";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import { VertexControlHandler } from "../../vertex/VertexControlHandler";
import { VertexInsertHandler } from "../../vertex/VertexInsertHandler";
import { ConnectionAnchorEventHandler } from "../ConnectionAnchorEventHandler";
import { ConnectorVertexInsertHandler } from "../ConnectorVertexInsertHandler";

const insertHandler = new ConnectorVertexInsertHandler();
const registries = createTestRegistries();

/** A minimal event carrying only targetKind / targetId, for verifying supports(). */
const controlEvent = (
	targetId: string | undefined,
	targetAction: string | undefined,
	targetKind = "control",
): CanvasEvent =>
	({
		type: "dragStart",
		targetKind,
		targetId,
		targetAction,
		button: 0,
	}) as unknown as CanvasEvent;

const makeConnector = (id: string, points: Point[]) =>
	({
		id,
		type: "connector",
		points,
		source: { owner: { id: "a" }, anchor: { kind: "center" } },
		target: { owner: { id: "b" }, anchor: { kind: "center" } },
		...connectorLabelToState(undefined),
	}) as unknown;

const makeState = (points: Point[]): CanvasControllerState => {
	const connector = makeConnector("conn-1", points);
	return {
		objects: { "conn-1": connector },
		rootIds: ["conn-1"],
		selection: selectionOf(["conn-1"]),
		mode: { kind: "normal" },
		viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
		drag: {
			kind: "inert",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			startSnapshot: {
				objects: { "conn-1": connector },
				keyPoints: {},
				snapCandidates: null,
				selection: selectionOf([]),
				selectedIdsWithDescendants: new Set(),
				multiSelectGroup: null,
				viewport: { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 },
			},
		},
	} as unknown as CanvasControllerState;
};

const insertEvent = (
	type: "dragStart" | "drag" | "dragEnd",
	last: Point,
	segmentIndex: number,
	button = 0,
): CanvasEvent =>
	({
		type,
		targetKind: "control",
		targetId: "conn-1",
		targetAction: `waypoint-insert:${segmentIndex}`,
		button,
		last,
		mods: { shift: false, alt: false, ctrl: false, meta: false },
	}) as unknown as CanvasEvent;

const pointsOf = (state: CanvasControllerState, id = "conn-1") =>
	(state.objects[id] as unknown as { points: Point[] }).points;

describe("ConnectorVertexInsertHandler", () => {
	it("can drop the first bend point on the only segment of a straight connector (no waypoints)", () => {
		const state = makeState([]);
		const next = insertHandler.handle(
			state,
			insertEvent("dragStart", { x: 50, y: 50 }, 0),
			registries,
		);
		expect(pointsOf(next)).toEqual([{ x: 50, y: 50 }]);
		expect(next.drag?.kind).toBe("vertex");
		// the drag's start snapshot is also updated for the subsequent drag
		expect(pointsOf(next.drag?.startSnapshot as never)).toEqual([
			{ x: 50, y: 50 },
		]);
	});

	it("segment index is based on the endpoint-inclusive path; inserts into waypoints via splice(segmentIndex)", () => {
		// Insert into segment 1 (w0->w1) of the drawing path [source, w0, w1, target]
		const state = makeState([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		const next = insertHandler.handle(
			state,
			insertEvent("dragStart", { x: 50, y: 40 }, 1),
			registries,
		);
		expect(pointsOf(next)).toEqual([
			{ x: 0, y: 0 },
			{ x: 50, y: 40 },
			{ x: 100, y: 0 },
		]);
	});

	it("appends to the end for the last segment (segmentIndex = waypoints.length)", () => {
		const state = makeState([{ x: 0, y: 0 }]);
		const next = insertHandler.handle(
			state,
			insertEvent("dragStart", { x: 80, y: 80 }, 1),
			registries,
		);
		expect(pointsOf(next)).toEqual([
			{ x: 0, y: 0 },
			{ x: 80, y: 80 },
		]);
	});

	it("can move a point inserted on dragStart via drag", () => {
		const started = insertHandler.handle(
			makeState([]),
			insertEvent("dragStart", { x: 50, y: 50 }, 0),
			registries,
		);
		const dragged = insertHandler.handle(
			started,
			insertEvent("drag", { x: 70, y: 90 }, 0),
			registries,
		);
		expect(pointsOf(dragged)).toEqual([{ x: 70, y: 90 }]);
	});

	it("confirms on dragEnd", () => {
		const started = insertHandler.handle(
			makeState([]),
			insertEvent("dragStart", { x: 50, y: 50 }, 0),
			registries,
		);
		const ended = insertHandler.handle(
			started,
			insertEvent("dragEnd", { x: 60, y: 60 }, 0),
			registries,
		);
		expect(pointsOf(ended)).toEqual([{ x: 60, y: 60 }]);
	});

	it("commits the inserted waypoint once, at dragEnd only", () => {
		const started = insertHandler.handle(
			{ ...makeState([]), commitVersion: 3 },
			insertEvent("dragStart", { x: 50, y: 50 }, 0),
			registries,
		);
		expect(started.commitVersion).toBe(3);

		const ended = insertHandler.handle(
			started,
			insertEvent("dragEnd", { x: 60, y: 60 }, 0),
			registries,
		);
		expect(ended.commitVersion).toBe(4);
	});

	// Non-left buttons never reach the strategies: ControlEventHandler.supports
	// requires button === 0, pinned by the routing-exclusivity test (#110).

	it("has no effect on non-connector objects", () => {
		const state = makeState([]);
		state.objects["conn-1"] = { id: "conn-1", type: "rect" } as never;
		const next = insertHandler.handle(
			state,
			insertEvent("dragStart", { x: 50, y: 50 }, 0),
			registries,
		);
		expect(next).toBe(state);
	});

	it("ignores a segmentIndex beyond the number of segments (the path has waypoints.length + 1 segments)", () => {
		// 0 waypoints -> 1 segment (index 0 only). index 5 is out of range.
		const state = makeState([]);
		const next = insertHandler.handle(
			state,
			insertEvent("dragStart", { x: 50, y: 50 }, 5),
			registries,
		);
		expect(pointsOf(next)).toEqual([]);
	});
});

describe("ConnectorVertexInsertHandler.supports / routing conflicts", () => {
	const vertexInsert = new VertexInsertHandler();
	const connectionAnchor = new ConnectionAnchorEventHandler();

	it("supports only waypoint-insert: control events", () => {
		expect(insertHandler.supports(controlEvent("c", "waypoint-insert:0"))).toBe(
			true,
		);
		expect(insertHandler.supports(controlEvent("c", "vertex-insert:0"))).toBe(
			false,
		);
		expect(insertHandler.supports(controlEvent("c", "endpoint:source"))).toBe(
			false,
		);
		expect(insertHandler.supports(controlEvent("c", undefined))).toBe(false);
		expect(
			insertHandler.supports(controlEvent("c", "waypoint-insert:0", "object")),
		).toBe(false);
	});

	it("sibling handlers with confusing action subtypes do not steal waypoint-insert", () => {
		// ControlEventHandler routes to the first strategy whose supports() is true, so
		// pin down that VertexInsertHandler / ConnectionAnchorEventHandler
		// do not grab it by mistake.
		const event = controlEvent("c", "waypoint-insert:0");
		expect(vertexInsert.supports(event)).toBe(false);
		expect(connectionAnchor.supports(event)).toBe(false);
		// Reverse: this handler does not grab others' controls. A vertex handle
		// addresses a model part, so its string arrives on targetPart, not
		// targetAction.
		const vertexHandleEvent = {
			...controlEvent("c", undefined),
			targetPart: "vertex:0",
		} as CanvasEvent;
		expect(insertHandler.supports(vertexHandleEvent)).toBe(false);
	});
});

describe("moving a connector waypoint via VertexControlHandler (reuse check)", () => {
	const moveHandler = new VertexControlHandler();

	it('can move a waypoint via a drag on data-id=<connectorId> + data-part="vertex:<i>"', () => {
		const state = makeState([
			{ x: 0, y: 0 },
			{ x: 100, y: 0 },
		]);
		const event = {
			type: "drag",
			targetKind: "control",
			targetId: "conn-1",
			targetPart: "vertex:1",
			button: 0,
			last: { x: 120, y: 40 },
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		} as unknown as CanvasEvent;

		const next = moveHandler.handle(state, event, registries);
		expect(pointsOf(next)).toEqual([
			{ x: 0, y: 0 },
			{ x: 120, y: 40 },
		]);
	});
});

describe("ConnectorVertexInsertHandler - click over the label picks it", () => {
	/** State whose connector carries the label "Yes". */
	const makeLabeledState = (): CanvasControllerState => {
		const state = makeState([]);
		Object.assign(
			state.objects["conn-1"],
			connectorLabelToState({ text: "Yes" }),
		);
		return state;
	};

	/** click on the waypoint-insert handle, with a stubbed hover stack. */
	const clickEvent = (hovered: HoveredElement[]): CanvasEvent =>
		({
			type: "click",
			targetKind: "control",
			targetId: "conn-1",
			targetAction: "waypoint-insert:0",
			button: 0,
			last: { x: 50, y: 50 },
			getHovered: () => hovered,
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		}) as unknown as CanvasEvent;

	it("picks the label when its box lies under the handle", () => {
		const next = insertHandler.handle(
			makeLabeledState(),
			clickEvent([{ id: "conn-1", kind: "connector", part: "textSlot:label" }]),
			registries,
		);
		expect(next.selection).toEqual(
			selectionOf(["conn-1"], connectorLabelPartSelection()),
		);
		expect(pointsOf(next)).toEqual([]);
	});

	it("changes nothing when no label box lies under the handle", () => {
		const state = makeLabeledState();
		expect(
			insertHandler.handle(
				state,
				clickEvent([
					{ id: "conn-2", kind: "connector", part: "textSlot:label" },
				]),
				registries,
			),
		).toBe(state);
	});
});

describe("VertexControlHandler - a waypoint click while the label is picked", () => {
	it("moves the pick from the label to the waypoint", () => {
		const state = {
			...makeState([{ x: 50, y: 0 }]),
			selection: selectionOf(["conn-1"], connectorLabelPartSelection()),
		} as unknown as CanvasControllerState;
		Object.assign(
			state.objects["conn-1"],
			connectorLabelToState({ text: "Yes" }),
		);
		const next = new VertexControlHandler().handle(
			state,
			{
				type: "click",
				targetKind: "control",
				targetId: "conn-1",
				targetPart: "vertex:0",
				button: 0,
				last: { x: 50, y: 0 },
				mods: { shift: false, alt: false, ctrl: false, meta: false },
			} as unknown as CanvasEvent,
			registries,
		);
		expect(next.selection).toEqual(
			selectionOf(["conn-1"], vertexPartSelection(0)),
		);
	});
});

describe("ConnectorVertexInsertHandler - doubleClick starts label editing", () => {
	/** State whose connector carries a committed label. */
	const makeLabeledState = (labelText: string): CanvasControllerState => {
		const state = makeState([]);
		Object.assign(
			state.objects["conn-1"],
			connectorLabelToState({ text: labelText }),
		);
		return state;
	};

	/** doubleClick on the waypoint-insert handle, with a stubbed hover stack. */
	const doubleClickEvent = (hovered: HoveredElement[]): CanvasEvent =>
		({
			type: "doubleClick",
			targetKind: "control",
			targetId: "conn-1",
			targetAction: "waypoint-insert:0",
			button: 0,
			last: { x: 50, y: 50 },
			getHovered: () => hovered,
			mods: { shift: false, alt: false, ctrl: false, meta: false },
		}) as unknown as CanvasEvent;

	it("without a label, opens the editor empty (a double click aimed at the line landing on the handle)", () => {
		const next = insertHandler.handle(
			makeState([]),
			doubleClickEvent([]),
			registries,
		);
		expect(readTextEditDraft(next)).toEqual({
			text: "",
		});
		expect(next.selection).toEqual(
			selectionOf(["conn-1"], connectorLabelPartSelection()),
		);
		// No waypoint is inserted by the double click
		expect(pointsOf(next)).toEqual([]);
	});

	it("with a committed label whose box is in the hover stack, opens the editor prefilled (the handle covers the default midpoint placement)", () => {
		const next = insertHandler.handle(
			makeLabeledState("Yes"),
			doubleClickEvent([
				{ id: "conn-1", kind: "connector", part: "textSlot:label" },
			]),
			registries,
		);
		expect(readTextEditDraft(next)).toEqual({
			text: "Yes",
		});
		expect(next.selection).toEqual(
			selectionOf(["conn-1"], connectorLabelPartSelection()),
		);
	});

	it("with a committed label elsewhere (box not in the hover stack), selects without opening the editor", () => {
		const next = insertHandler.handle(
			makeLabeledState("Yes"),
			doubleClickEvent([]),
			registries,
		);
		expect(readTextEditDraft(next)).toBeNull();
		expect(next.selection).toEqual(selectionOf(["conn-1"]));
	});

	it("a hover stack entry of another connector's label does not count as a label hit", () => {
		const next = insertHandler.handle(
			makeLabeledState("Yes"),
			doubleClickEvent([
				{ id: "conn-2", kind: "connector", part: "textSlot:label" },
			]),
			registries,
		);
		expect(readTextEditDraft(next)).toBeNull();
	});
});

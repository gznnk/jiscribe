import type { CanvasDoc } from "@jiscribe/doc";
import {
	ConnectorFeatures,
	RectFeatures,
	isOrthogonalRouting,
} from "@jiscribe/doc";
import type { BoundingBox, Point } from "@jiscribe/geometry";
import { describe, expect, it } from "vitest";

import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import type { ConnectorState } from "../../../../../../states/objects/connector/ConnectorState";
import { deepFreezeState } from "../../../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createInitialControllerState } from "../../../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../../../registries/createCanvasRegistries";
import { selectionOf } from "../../../../../selection/__tests__/support/selectionOf";
import { applyStyleIntent } from "../../../../../style/walk/applyStyleIntent";
import { listObjectBBoxEntries } from "../../../../../utils/extent/listObjectBBoxEntries";
import type { CanvasEvent } from "../../../../registry/GestureHandlerTypes";
import { ConnectionAnchorEventHandler } from "../ConnectionAnchorEventHandler";

const registries = createTestRegistries();

/**
 * An empty document with no shapes.
 * The source only carries an owner reference and needs no actual shape (editing tests move only the target's free endpoint).
 */
const emptyDoc: CanvasDoc = {
	version: 1,
	root: [],
} as unknown as CanvasDoc;

/**
 * Build a one-free connector with an owned source (connected to a host shape) + a free target.
 * The source is owned so the connector invariant "at least one endpoint owned" holds.
 * Endpoint-editing tests target the target (the free endpoint).
 */
const oneFreeConnector = (id: string, target: Point): ConnectorState =>
	({
		id,
		type: "connector",
		points: [],
		source: { owner: { id: "host" }, anchor: { kind: "center" } },
		target: { anchor: { kind: "free", point: target } },
		stroke: "auto",
		strokeWidth: 2,
		endArrow: "ConcaveTriangle",
	}) as unknown as ConnectorState;

/**
 * A connector with an owned edge-midpoint (connectPoint) source + free target.
 * Used by re-anchor tests: the source keeps its direction, so routing is decided by
 * where the target lands (center → straight, edge → orthogonal). `routing` is optional
 * so a test can pin an explicit value and check it survives a re-anchor.
 */
const edgeSourceConnector = (
	id: string,
	target: Point,
	routing?: "straight" | "orthogonal",
): ConnectorState =>
	({
		id,
		type: "connector",
		points: [],
		source: {
			owner: { id: "host" },
			anchor: { kind: "connectPoint", id: "rightCenter" },
		},
		target: { anchor: { kind: "free", point: target } },
		...(routing ? { routing } : {}),
		stroke: "auto",
		strokeWidth: 2,
		endArrow: "ConcaveTriangle",
	}) as unknown as ConnectorState;

/**
 * A connectable shape wide enough that a drop on its middle sits deeper than
 * CENTER_ANCHOR_DEPTH_PX, so calcNearestAnchor resolves it to center rather than
 * to a position on an edge.
 */
const centerTarget = {
	id: "target",
	type: "rect",
	features: RectFeatures,
	cx: 80,
	cy: 80,
	width: 200,
	height: 200,
	rotation: 0,
	scaleX: 1,
	scaleY: 1,
} as unknown as ObjectState;

/** Its root-level box, which is what the drop resolution scans (findConnectableTargetAt). */
const centerTargetBox: BoundingBox = {
	left: -20,
	top: -20,
	right: 180,
	bottom: 180,
};

/**
 * Puts the center-resolving target on a state, in objects, rootIds and the drag's
 * start snapshot alike — the drop is resolved geometrically, so the box is what
 * makes it reachable.
 */
const withTarget = (state: CanvasControllerState): CanvasControllerState => {
	const { drag } = state;
	if (!drag) {
		throw new Error("withTarget expects a state with a drag in progress");
	}
	const bboxes = {
		...drag.startSnapshot.bboxes,
		[centerTarget.id]: centerTargetBox,
	};
	return {
		...state,
		objects: { ...state.objects, [centerTarget.id]: centerTarget },
		rootIds: [...state.rootIds, centerTarget.id],
		drag: {
			...drag,
			startSnapshot: {
				...drag.startSnapshot,
				bboxes,
				bboxEntries: listObjectBBoxEntries(bboxes),
			},
		},
	};
};

/**
 * Build a state that injects connectors into objects / rootIds and also prepares the
 * start snapshot that serves as the editing baseline (in the real app, handleGesture creates it on dragStart).
 * Connectors are managed intermixed in rootIds, so push them onto rootIds.
 */
const stateWithConnectors = (
	connectors: ConnectorState[],
): CanvasControllerState => {
	const base = createInitialControllerState(emptyDoc, registries);
	const objects = { ...base.objects };
	for (const c of connectors) {
		objects[c.id] = c;
	}
	return deepFreezeState({
		...base,
		objects,
		rootIds: [...base.rootIds, ...connectors.map((c) => c.id)],
		drag: {
			kind: "inert",
			snapFeedback: null,
			axisLockFeedback: null,
			edgeScrollEnabled: false,
			objectsBeforeDrag: objects,
			startSnapshot: {
				objects,
				keyPoints: {},
				bboxes: {},
				bboxEntries: [],
				snapCandidates: { x: [], y: [] },
				selectedIds: [],
				selectedIdsWithDescendants: new Set(),
				allowedSelectionTransforms: { turnAndFlip: true },
				multiSelectGroup: null,
				viewport: base.viewport,
			},
		},
	});
};

/** Build a drag-type CanvasEvent. Where `last` falls is what a drop resolves onto. */
const dragEvent = (
	type: "dragStart" | "dragEnd",
	targetId: string,
	targetAction: string,
	last: Point,
): CanvasEvent =>
	({
		type,
		target: null,
		targetId,
		targetAction,
		targetKind: "control",
		start: { x: 0, y: 0 },
		last,
		delta: { x: 0, y: 0 },
		clientStart: { x: 0, y: 0 },
		clientLast: { x: 0, y: 0 },
		clientDelta: { x: 0, y: 0 },
		mods: { shift: false, ctrl: false, alt: false, meta: false },
		getHovered: () => [],
		time: 0,
		button: 0,
	}) as unknown as CanvasEvent;

/** What a connector drag is working on; null during any other drag, or none. */
const connectorDraftOf = (state: CanvasControllerState) =>
	state.drag?.kind === "connector" ? state.drag.draft : null;

/** The connector held by a creation draft; null while re-anchoring or idle. */
const draftedConnectorOf = (
	state: CanvasControllerState,
): ConnectorState | null => {
	const draft = connectorDraftOf(state);
	return draft?.kind === "create" ? draft.connector : null;
};

describe("ConnectionAnchorEventHandler endpoint editing (direct entity editing)", () => {
	const handler = new ConnectionAnchorEventHandler();

	it("does not change the connector's stacking order (rootIds) when editing", () => {
		const state = stateWithConnectors([
			oneFreeConnector("c1", { x: 10, y: 10 }),
			oneFreeConnector("c2", { x: 20, y: 20 }),
			oneFreeConnector("c3", { x: 30, y: 30 }),
		]);

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "c1", "endpoint:target", {
				x: 10,
				y: 10,
			}),
			registries,
		);
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "c1", "endpoint:target", {
				x: 50,
				y: 50,
			}),
			registries,
		);

		expect(afterEnd.rootIds).toEqual(["c1", "c2", "c3"]);
	});

	it("updates the entity directly during editing without an overlay copy", () => {
		const state = stateWithConnectors([
			oneFreeConnector("c1", { x: 10, y: 10 }),
		]);

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "c1", "endpoint:target", {
				x: 10,
				y: 10,
			}),
			registries,
		);
		// On dragStart, no connector is drafted; only the edit target is recorded
		expect(connectorDraftOf(afterStart)).toEqual({
			kind: "edit",
			connectorId: "c1",
			endpoint: "target",
		});

		// On dragEnd, the entity's (objects["c1"]) target moves directly
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "c1", "endpoint:target", {
				x: 80,
				y: 80,
			}),
			registries,
		);
		const updated = afterEnd.objects["c1"] as ConnectorState;
		expect(updated.target.anchor).toEqual({
			kind: "free",
			point: { x: 80, y: 80 },
		});
	});

	it("keeps the objects reference for a no-op edit that returns the endpoint to its original position (no commit)", () => {
		const state = stateWithConnectors([
			oneFreeConnector("c1", { x: 10, y: 10 }),
		]);

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "c1", "endpoint:target", {
				x: 10,
				y: 10,
			}),
			registries,
		);
		// Confirm dragEnd at the original target position (10,10) -> the endpoint is unchanged
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "c1", "endpoint:target", {
				x: 10,
				y: 10,
			}),
			registries,
		);

		expect(afterEnd.objects).toBe(state.objects);
		expect(afterEnd.commitVersion).toBe(state.commitVersion);
	});

	it("commits an edit that moves the endpoint, once", () => {
		const state = stateWithConnectors([
			oneFreeConnector("c1", { x: 10, y: 10 }),
		]);

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "c1", "endpoint:target", {
				x: 10,
				y: 10,
			}),
			registries,
		);
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "c1", "endpoint:target", {
				x: 99,
				y: 99,
			}),
			registries,
		);

		expect(afterEnd.objects).not.toBe(state.objects);
		const updated = afterEnd.objects["c1"] as ConnectorState;
		expect(updated.target.anchor).toEqual({
			kind: "free",
			point: { x: 99, y: 99 },
		});
		expect(afterEnd.rootIds).toEqual(["c1"]);
		expect(afterEnd.commitVersion).toBe(state.commitVersion + 1);
	});

	it("inserts a newly created connector at the end of rootIds (frontmost)", () => {
		// Place one shape to serve as the source in rootIds (to verify front insertion).
		const base = stateWithConnectors([]);
		const state: CanvasControllerState = {
			...base,
			objects: {
				...base.objects,
				"rect-1": { id: "rect-1", type: "rect" } as unknown as ObjectState,
			},
			rootIds: ["rect-1"],
		};

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "rect-1", "anchor:rightCenter", {
				x: 10,
				y: 10,
			}),
			registries,
		);
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "rect-1", "anchor:rightCenter", {
				x: 80,
				y: 80,
			}),
			registries,
		);

		// The new connector goes to the end of rootIds (frontmost) and is drawn above rect-1
		expect(afterEnd.rootIds.length).toBe(2);
		expect(afterEnd.rootIds[0]).toBe("rect-1");
		const newId = afterEnd.rootIds[1];
		expect(afterEnd.objects[newId]?.type).toBe("connector");
		expect(afterEnd.commitVersion).toBe(state.commitVersion + 1);
	});

	/**
	 * Drives the create gesture (drag from a shape's connection anchor) end to end and
	 * returns the committed connector plus the state it landed in.
	 */
	const createConnectorFromRect = (): {
		state: CanvasControllerState;
		connectorId: string;
	} => {
		const base = stateWithConnectors([]);
		const state: CanvasControllerState = {
			...base,
			objects: {
				...base.objects,
				"rect-1": { id: "rect-1", type: "rect" } as unknown as ObjectState,
			},
			rootIds: ["rect-1"],
		};

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "rect-1", "anchor:rightCenter", { x: 10, y: 10 }),
			registries,
		);
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "rect-1", "anchor:rightCenter", { x: 80, y: 80 }),
			registries,
		);

		const connectorId = afterEnd.rootIds[afterEnd.rootIds.length - 1];
		return { state: afterEnd, connectorId };
	};

	// Regression guard for #167: a connector created via the gesture must carry the
	// features descriptor. The sides that read state.features directly gate on it
	// (which rows the style menus offer), so a freshly created connector without it
	// is offered no stroke control until a save/reload re-stamps features through
	// the registry.
	describe("a newly created connector is immediately style-editable (regression #167)", () => {
		it("stamps the shared ConnectorFeatures descriptor (same reference, for memo stability)", () => {
			const { state, connectorId } = createConnectorFromRect();
			const connector = state.objects[connectorId] as ConnectorState;
			expect(connector.features).toBe(ConnectorFeatures);
		});

		it("applies stroke-group updates dispatched by the style menu (dash / color / width)", () => {
			const { state, connectorId } = createConnectorFromRect();
			// The style menu targets the selected connector.
			const selected: CanvasControllerState = {
				...state,
				selection: selectionOf([connectorId]),
			};

			const dashed = applyStyleIntent(
				selected,
				{ kind: "strokeDashType", dash: "dashed" },
				registries,
			);
			expect(
				(dashed.objects[connectorId] as ConnectorState).strokeDashType,
			).toBe("dashed");

			const colored = applyStyleIntent(
				selected,
				{ kind: "stroke", color: "#ff0000" },
				registries,
			);
			expect((colored.objects[connectorId] as ConnectorState).stroke).toBe(
				"#ff0000",
			);

			const widened = applyStyleIntent(
				selected,
				{ kind: "strokeWidth", width: 7 },
				registries,
			);
			expect((widened.objects[connectorId] as ConnectorState).strokeWidth).toBe(
				7,
			);
		});
	});

	it("omits routing on a new connector (follows the default orthogonal when omitted)", () => {
		const base = stateWithConnectors([]);
		const state: CanvasControllerState = {
			...base,
			objects: {
				...base.objects,
				"rect-1": { id: "rect-1", type: "rect" } as unknown as ObjectState,
			},
			rootIds: ["rect-1"],
		};

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "rect-1", "anchor:rightCenter", {
				x: 10,
				y: 10,
			}),
			registries,
		);

		// No explicit field (omitted); the default interpretation makes it orthogonal.
		const draftedConnector = draftedConnectorOf(afterStart);
		expect(draftedConnector?.routing).toBeUndefined();
		expect(isOrthogonalRouting(draftedConnector?.routing)).toBe(true);
	});

	it("keeps orthogonal (routing omitted) when a new connector drops onto empty space (edge → free)", () => {
		const { state, connectorId } = createConnectorFromRect();
		const connector = state.objects[connectorId] as ConnectorState;
		expect(connector.target.anchor.kind).toBe("free");
		expect(connector.routing).toBeUndefined();
	});

	it("defaults to straight routing when a new connector lands on a center anchor", () => {
		const base = stateWithConnectors([]);
		const state = withTarget({
			...base,
			objects: {
				...base.objects,
				"rect-1": { id: "rect-1", type: "rect" } as unknown as ObjectState,
			},
			rootIds: ["rect-1"],
		});

		const afterStart = handler.handle(
			state,
			dragEvent("dragStart", "rect-1", "anchor:rightCenter", { x: 10, y: 10 }),
			registries,
		);
		const afterEnd = handler.handle(
			afterStart,
			dragEvent("dragEnd", "rect-1", "anchor:rightCenter", { x: 80, y: 80 }),
			registries,
		);

		const connectorId = afterEnd.rootIds[afterEnd.rootIds.length - 1];
		const connector = afterEnd.objects[connectorId] as ConnectorState;
		expect(connector.target.anchor).toEqual({ kind: "center" });
		expect(connector.routing).toBe("straight");
	});

	// Re-anchor parity (①): editing an existing connector's endpoint follows the same
	// anchor-derived routing rule as creation, but only when routing was never set and the
	// edited anchor actually changed.
	describe("re-anchoring an existing connector derives routing from the new anchors", () => {
		it("flips an unset-routing connector to straight when its endpoint is re-anchored onto a center", () => {
			const state = withTarget(
				stateWithConnectors([edgeSourceConnector("c1", { x: 10, y: 10 })]),
			);

			const afterStart = handler.handle(
				state,
				dragEvent("dragStart", "c1", "endpoint:target", { x: 10, y: 10 }),
				registries,
			);
			const afterEnd = handler.handle(
				afterStart,
				dragEvent("dragEnd", "c1", "endpoint:target", { x: 80, y: 80 }),
				registries,
			);

			const updated = afterEnd.objects["c1"] as ConnectorState;
			expect(updated.target.anchor).toEqual({ kind: "center" });
			expect(updated.routing).toBe("straight");
			// A real re-anchor commits (objects reference changed).
			expect(afterEnd.objects).not.toBe(state.objects);
		});

		it("leaves routing unset on a no-op grab (edited anchor unchanged)", () => {
			// source is center, so deriving would yield straight — the no-op guard must prevent it.
			const state = stateWithConnectors([
				oneFreeConnector("c1", { x: 10, y: 10 }),
			]);

			const afterStart = handler.handle(
				state,
				dragEvent("dragStart", "c1", "endpoint:target", { x: 10, y: 10 }),
				registries,
			);
			const afterEnd = handler.handle(
				afterStart,
				dragEvent("dragEnd", "c1", "endpoint:target", { x: 10, y: 10 }),
				registries,
			);

			expect(
				(afterEnd.objects["c1"] as ConnectorState).routing,
			).toBeUndefined();
			// No-op edit does not commit.
			expect(afterEnd.objects).toBe(state.objects);
		});

		it("preserves an explicit routing choice when re-anchored onto a center", () => {
			const state = withTarget(
				stateWithConnectors([
					edgeSourceConnector("c1", { x: 10, y: 10 }, "orthogonal"),
				]),
			);

			const afterStart = handler.handle(
				state,
				dragEvent("dragStart", "c1", "endpoint:target", { x: 10, y: 10 }),
				registries,
			);
			const afterEnd = handler.handle(
				afterStart,
				dragEvent("dragEnd", "c1", "endpoint:target", { x: 80, y: 80 }),
				registries,
			);

			const updated = afterEnd.objects["c1"] as ConnectorState;
			expect(updated.target.anchor).toEqual({ kind: "center" });
			// Explicit orthogonal is kept even though the target is now a center anchor.
			expect(updated.routing).toBe("orthogonal");
		});
	});

	describe("a type's hidden connection anchors", () => {
		// Just inside the target's top edge, 3px from its topCenter (80, -20).
		const nearTopCenter = { x: 80, y: -17 };

		const dropNearTopCenter = (
			dropRegistries: ReturnType<typeof createTestRegistries>,
		): ConnectorState => {
			const state = withTarget(
				stateWithConnectors([edgeSourceConnector("c1", { x: 10, y: 10 })]),
			);
			const afterStart = handler.handle(
				state,
				dragEvent("dragStart", "c1", "endpoint:target", { x: 10, y: 10 }),
				dropRegistries,
			);
			const afterEnd = handler.handle(
				afterStart,
				dragEvent("dragEnd", "c1", "endpoint:target", nearTopCenter),
				dropRegistries,
			);
			return afterEnd.objects["c1"] as ConnectorState;
		};

		it("snaps onto the edge midpoint the type offers", () => {
			expect(dropNearTopCenter(registries).target.anchor).toEqual({
				kind: "connectPoint",
				id: "topCenter",
			});
		});

		it("lands on the edge position instead of an edge midpoint the type hides", () => {
			const hidingRegistries = createTestRegistries();
			hidingRegistries.objectConnectionAnchors.register("rect", {
				topCenter: { hidden: true },
			});

			expect(dropNearTopCenter(hidingRegistries).target.anchor).toEqual({
				kind: "edge",
				side: "top",
				t: 0.5,
			});
		});
	});
});

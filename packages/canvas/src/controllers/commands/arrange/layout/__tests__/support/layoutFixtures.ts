import { createFrameObjectFactory, createDocOps } from "@jiscribe/doc";
import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import type { TransformedFrame } from "@jiscribe/geometry";

import type { CanvasPlugin } from "../../../../../../plugin/CanvasPlugin";
import { defineObject } from "../../../../../../plugin/ObjectTypeDefinition";
import { createFrameMapper } from "../../../../../../states/objects/base/FrameMapper";
import type { ObjectState } from "../../../../../../states/objects/base/ObjectState";
import { deepFreezeState } from "../../../../../__tests__/support/deepFreezeState";
import { createFrameBehavior } from "../../../../../behaviors/base/FrameController";
import type { CanvasControllerState } from "../../../../../CanvasTypes";
import { createCanvasReducer } from "../../../../../reducer/canvasReducer";
import { createCanvasRegistries } from "../../../../../registries/createCanvasRegistries";
import { ROUTE_CONNECTORS_COMMAND_ID } from "../../RouteConnectorsCommand";

type RegionState = ObjectState & TransformedFrame;

const regionFeatures = {
	type: "region",
	geometry: "rect",
	transform: true,
	connectable: true,
} as const;

/** Height of the title band every region keeps clear along its top edge. */
export const REGION_TITLE_HEIGHT = 24;

/**
 * A rect-based container type (a VPC, a subsystem boundary), registered on both the
 * canvas and the doc side so the two layouts can be compared on it.
 */
export const regionPlugin: CanvasPlugin = {
	id: "region-plugin",
	objects: {
		region: defineObject({
			features: regionFeatures,
			validateDoc: () => [],
			layoutContainer: () => ({ titleHeight: REGION_TITLE_HEIGHT }),
			factory: createFrameObjectFactory({
				type: "region",
				width: 400,
				height: 300,
			}),
			mapper: createFrameMapper<ObjectDoc, RegionState>(regionFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
	},
};

const portedFeatures = {
	type: "ported",
	geometry: "rect",
	transform: true,
	connectable: true,
} as const;

const ovalRegionFeatures = {
	type: "oval-region",
	geometry: "ellipse",
	transform: true,
	connectable: true,
} as const;

const fixedRegionFeatures = {
	type: "fixed-region",
	geometry: "rect",
	connectable: true,
} as const;

/**
 * Three more test types: `ported`, a rect declaring one connect point of its own
 * (`east`, the middle of its right edge) in no place, the way a brace declares its
 * tip, `oval-region`, a container whose geometry is an ellipse's, which the
 * layout moves whole instead of resizing, and `fixed-region`, a rect container
 * declaring no `transform`, which it resizes as any rect container.
 */
export const portedPlugin: CanvasPlugin = {
	id: "ported-plugin",
	objects: {
		ported: defineObject({
			features: portedFeatures,
			validateDoc: () => [],
			extraConnectPointIds: () => ["east"],
			extraConnectPoints: ({ width }) => [
				{
					id: "east",
					point: { x: width / 2, y: 0 },
					direction: { x: 1, y: 0 },
				},
			],
			factory: createFrameObjectFactory({
				type: "ported",
				width: 100,
				height: 100,
			}),
			mapper: createFrameMapper<ObjectDoc, RegionState>(portedFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
		"oval-region": defineObject({
			features: ovalRegionFeatures,
			validateDoc: () => [],
			layoutContainer: () => ({ titleHeight: 0 }),
			mapper: createFrameMapper<ObjectDoc, RegionState>(ovalRegionFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
		"fixed-region": defineObject({
			features: fixedRegionFeatures,
			validateDoc: () => [],
			layoutContainer: () => ({ titleHeight: 0 }),
			mapper: createFrameMapper<ObjectDoc, RegionState>(
				fixedRegionFeatures as never,
			),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
	},
};

const slantedFeatures = {
	type: "slanted",
	geometry: "rect",
	transform: true,
	connectable: true,
} as const;

const cutTopFeatures = {
	type: "cut-top",
	geometry: "rect",
	transform: true,
	connectable: true,
} as const;

/**
 * Two types whose outline is not their box: `slanted`, a parallelogram whose top edge
 * is shifted right by 22% of the width (its top and bottom reach along 0.11 .. 0.89 of
 * the box's side on the center line), and `cut-top`, with its top corners cut off by a
 * fifth of the shorter side and its edge anchors centered on the body below the cut,
 * the way the flowchart plugin's parallelogram and loop limit are.
 */
export const outlinedPlugin: CanvasPlugin = {
	id: "outlined-plugin",
	objects: {
		slanted: defineObject({
			features: slantedFeatures,
			validateDoc: () => [],
			outline: ({ width, height }) => {
				const skew = width * 0.22;
				return [
					{ x: -width / 2 + skew, y: -height / 2 },
					{ x: width / 2, y: -height / 2 },
					{ x: width / 2 - skew, y: height / 2 },
					{ x: -width / 2, y: height / 2 },
				];
			},
			factory: createFrameObjectFactory({
				type: "slanted",
				width: 160,
				height: 80,
			}),
			mapper: createFrameMapper<ObjectDoc, RegionState>(slantedFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
		"cut-top": defineObject({
			features: cutTopFeatures,
			validateDoc: () => [],
			outline: ({ width, height }) => {
				const cut = Math.min(width, height) * 0.2;
				return [
					{ x: -width / 2 + cut, y: -height / 2 },
					{ x: width / 2 - cut, y: -height / 2 },
					{ x: width / 2, y: -height / 2 + cut },
					{ x: width / 2, y: height / 2 },
					{ x: -width / 2, y: height / 2 },
					{ x: -width / 2, y: -height / 2 + cut },
				];
			},
			anchorRegion: ({ width, height }) => {
				const cut = Math.min(width, height) * 0.2;
				return {
					x: -width / 2,
					y: -height / 2 + cut,
					width,
					height: height - cut,
				};
			},
			factory: createFrameObjectFactory({
				type: "cut-top",
				width: 160,
				height: 100,
			}),
			mapper: createFrameMapper<ObjectDoc, RegionState>(cutTopFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
	},
};

const captionedFeatures = {
	type: "captioned",
	geometry: "rect",
	transform: true,
	connectable: true,
	text: "label",
} as const;

/**
 * A `text: "label"` type, its caption hung below a 64px box the way the icon sets and
 * pictograms hang theirs, drawn 14px by default so the type's own defaults are what
 * the caption is measured in on both sides.
 */
export const captionedPlugin: CanvasPlugin = {
	id: "captioned-plugin",
	objects: {
		captioned: defineObject({
			features: captionedFeatures,
			validateDoc: () => [],
			defaults: { type: "captioned", fontSize: 14 },
			factory: createFrameObjectFactory({
				type: "captioned",
				width: 64,
				height: 64,
				text: "",
			}),
			mapper: createFrameMapper<ObjectDoc, RegionState>(captionedFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
	},
};

const rowCardFeatures = {
	type: "row-card",
	geometry: "rect",
	transform: true,
	connectable: true,
} as const;

/** How far down a row card each of its rows is, 1 being its bottom, which the last is past. */
const ROW_CARD_RATIOS = [0.2, 0.4, 0.6, 0.8, 1.2];

/**
 * A type met at its rows from the left (`row:<i>:left`) and the right (`row:<i>:right`),
 * declaring which two points are one row's (`layoutConnectPlaces`) the way an ER entity
 * does its columns, and at a `tip` in no place. Created 100 by 100 with five rows, the
 * last sticking out below it.
 */
export const rowCardPlugin: CanvasPlugin = {
	id: "row-card-plugin",
	objects: {
		"row-card": defineObject({
			features: rowCardFeatures,
			validateDoc: () => [],
			extraConnectPointIds: () => [
				...ROW_CARD_RATIOS.flatMap((_, index) => [
					`row:${index}:left`,
					`row:${index}:right`,
				]),
				"tip",
			],
			layoutConnectPlaces: () =>
				ROW_CARD_RATIOS.map((t, index) => ({
					left: { id: `row:${index}:left`, t },
					right: { id: `row:${index}:right`, t },
				})),
			extraConnectPoints: ({ width, height }) => [
				...ROW_CARD_RATIOS.flatMap((t, index) => [
					{
						id: `row:${index}:left`,
						point: { x: -width / 2, y: (t - 0.5) * height },
						direction: { x: -1, y: 0 },
					},
					{
						id: `row:${index}:right`,
						point: { x: width / 2, y: (t - 0.5) * height },
						direction: { x: 1, y: 0 },
					},
				]),
				{
					id: "tip",
					point: { x: width / 2, y: -height / 2 },
					direction: { x: 1, y: 0 },
				},
			],
			factory: createFrameObjectFactory({
				type: "row-card",
				width: 100,
				height: 100,
			}),
			mapper: createFrameMapper<ObjectDoc, RegionState>(rowCardFeatures),
			stateValidator: () => true,
			component: () => null,
			behavior: createFrameBehavior<RegionState>(),
		}),
	},
};

const layoutPlugins = [
	regionPlugin,
	portedPlugin,
	outlinedPlugin,
	captionedPlugin,
	rowCardPlugin,
];

export const layoutRegistries = createCanvasRegistries({
	plugins: layoutPlugins,
});

export const layoutDocOps = createDocOps({ plugins: layoutPlugins });

const layoutReducer = createCanvasReducer(layoutRegistries);

/**
 * Runs a command declaring a `busyLabel` through the reducer the way a press does:
 * COMMAND, which leaves it pending, then the RUN_PENDING_COMMAND useRunPendingCommand
 * dispatches once the indicator is painted.
 *
 * @param state - Built on layoutRegistries; frozen before the first dispatch
 */
export const runBusyCommand = (
	state: CanvasControllerState,
	commandId: string,
): CanvasControllerState =>
	layoutReducer(
		layoutReducer(deepFreezeState(state), { type: "COMMAND", commandId }),
		{ type: "RUN_PENDING_COMMAND" },
	);

/** Redraws the lines through the reducer the way a press does ({@link runBusyCommand}). */
export const runRouteConnectors = (
	state: CanvasControllerState,
): CanvasControllerState => runBusyCommand(state, ROUTE_CONNECTORS_COMMAND_ID);

const emptyDoc = (): CanvasDoc => ({ version: 1, root: [] });

/**
 * Three rects scattered out of order and joined rect-1 → rect-2 → rect-3, the
 * second connector carrying a label, plus rect-4 and rect-5 with no line between
 * them (a part without an edge).
 */
export const buildChainDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "rect", {
		x: 500,
		y: 300,
		width: 160,
		height: 80,
	});
	layoutDocOps.addObject(doc, "rect", { x: 40, y: 20, width: 160, height: 80 });
	layoutDocOps.addObject(doc, "rect", {
		x: 300,
		y: 500,
		width: 160,
		height: 80,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 900,
		y: 40,
		width: 100,
		height: 60,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 1100,
		y: 400,
		width: 100,
		height: 60,
	});
	layoutDocOps.connect(doc, {
		sourceId: "rect-1",
		targetId: "rect-2",
		sourceAnchor: "leftCenter",
		targetAnchor: "rightCenter",
		points: [{ x: 1, y: 1 }],
	});
	layoutDocOps.connect(doc, {
		sourceId: "rect-2",
		targetId: "rect-3",
		label: "yes",
	});
	return doc;
};

/**
 * rect-1 and rect-2 side by side with rect-3 between them, connector-1 labelled and
 * running straight through rect-3, and connector-2 joining rect-1 to rect-3 with
 * corners of its own.
 */
export const buildCrossingDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 100, width: 100, height: 60 });
	layoutDocOps.addObject(doc, "rect", {
		x: 500,
		y: 100,
		width: 100,
		height: 60,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 250,
		y: 100,
		width: 100,
		height: 60,
	});
	layoutDocOps.connect(doc, {
		sourceId: "rect-1",
		targetId: "rect-2",
		sourceAnchor: "rightCenter",
		targetAnchor: "leftCenter",
		label: "yes",
	});
	layoutDocOps.connect(doc, {
		sourceId: "rect-1",
		targetId: "rect-3",
		sourceAnchor: "bottomCenter",
		targetAnchor: "bottomCenter",
		points: [
			{ x: 50, y: 300 },
			{ x: 300, y: 300 },
		],
	});
	return doc;
};

/**
 * A rect feeding three more below it, each further right: a redrawn route's corner
 * falls on a coordinate the doc op leaves with floating-point noise and the reducer's
 * vertex pass rounds.
 */
export const buildUnroundedCornerDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "rect", {
		x: 0,
		y: 0,
		width: 100.3,
		height: 60.7,
	});
	for (const [left, top] of [
		[3.3, 300.7],
		[173.3, 317.7],
		[343.3, 334.7],
	]) {
		layoutDocOps.addObject(doc, "rect", {
			x: left,
			y: top,
			width: 91.3,
			height: 57.9,
		});
	}
	for (const targetId of ["rect-2", "rect-3", "rect-4"]) {
		layoutDocOps.connect(doc, { sourceId: "rect-1", targetId });
	}
	return doc;
};

/**
 * rect-1 and rect-2 side by side in group-1 at the top-left (0, 0), with rect-3 below
 * them and a line rect-1 → rect-3: in the layout's own coordinates, a group's members
 * start at its padding.
 */
export const buildGroupedDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 0, width: 100, height: 60 });
	layoutDocOps.addObject(doc, "rect", { x: 300, y: 0, width: 100, height: 60 });
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 300, width: 100, height: 60 });
	layoutDocOps.groupObjects(doc, ["rect-1", "rect-2"]);
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-3" });
	return doc;
};

/**
 * A rect fanning out to two ellipses and a rect, one ellipse of odd size (its
 * drawn ends land on half pixels, which the reducer's vertex pass then writes into
 * the corners), plus a 3-corner polygon with no line (a polygon is not
 * connectable), so nodes of every geometry are moved.
 */
export const buildMixedDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 0, width: 160, height: 80 });
	layoutDocOps.addObject(doc, "ellipse", {
		x: 400,
		y: 300,
		width: 91,
		height: 57,
	});
	layoutDocOps.addObject(doc, "ellipse", {
		x: 100,
		y: 500,
		width: 90,
		height: 50,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 700,
		y: 300,
		width: 90,
		height: 50,
	});
	// x / y are ignored once the vertices are given.
	layoutDocOps.addObject(doc, "polygon", {
		x: 0,
		y: 0,
		points: [
			{ x: 900, y: 20 },
			{ x: 980, y: 20 },
			{ x: 940, y: 95 },
		],
	});
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "ellipse-1" });
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "ellipse-2" });
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
	layoutDocOps.connect(doc, { sourceId: "ellipse-1", targetId: "rect-2" });
	return doc;
};

/**
 * A region holding rect-1 and rect-2 (joined), with rect-3 outside it joined to the
 * region itself: the line to the region is no edge, and is redrawn afterwards. The
 * contents are of odd height, so the region is resized to an odd height.
 */
export const buildRegionDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "region", {
		x: 0,
		y: 0,
		width: 600,
		height: 500,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 380,
		y: 300,
		width: 120,
		height: 60,
	});
	layoutDocOps.addObject(doc, "rect", { x: 40, y: 60, width: 120, height: 61 });
	layoutDocOps.addObject(doc, "rect", {
		x: 800,
		y: 100,
		width: 120,
		height: 60,
	});
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
	layoutDocOps.connect(doc, { sourceId: "region-1", targetId: "rect-3" });
	return doc;
};

/**
 * A `ported` shape whose `east` point leads to rect-1 and is reached from rect-2 (the
 * ends on `east` stay put), rect-1 joined to rect-2, and a self loop on rect-2
 * (connector-3) carrying corners and a routing of its own.
 */
export const buildKeptEndsDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "ported", { x: 400, y: 400 });
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 300, width: 120, height: 60 });
	layoutDocOps.addObject(doc, "rect", { x: 600, y: 0, width: 120, height: 60 });
	layoutDocOps.connect(doc, {
		sourceId: "ported-1",
		targetId: "rect-1",
		sourceAnchor: "east",
		points: [{ x: 700, y: 700 }],
	});
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
	layoutDocOps.connect(doc, {
		sourceId: "rect-2",
		targetId: "rect-2",
		sourceAnchor: "topCenter",
		targetAnchor: "rightCenter",
		routing: "orthogonal",
		points: [
			{ x: 660, y: -40 },
			{ x: 760, y: -40 },
			{ x: 760, y: 30 },
		],
	});
	layoutDocOps.connect(doc, {
		sourceId: "rect-2",
		targetId: "ported-1",
		targetAnchor: "east",
	});
	return doc;
};

/**
 * A flow rect-1 → rect-2 → ported-1 → rect-4 with a dead end, rect-3, off rect-2: the
 * line into ported-1 ends on its `east` point, the one end in the drawing that stays put.
 */
export const buildKeptTargetDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	for (const type of ["rect", "rect", "rect", "ported", "rect"]) {
		layoutDocOps.addObject(doc, type, { x: 0, y: 0 });
	}
	for (const [sourceId, targetId, targetAnchor] of [
		["rect-1", "rect-2"],
		["rect-2", "rect-3"],
		["rect-2", "ported-1", "east"],
		["ported-1", "rect-4"],
	]) {
		layoutDocOps.connect(doc, { sourceId, targetId, targetAnchor });
	}
	return doc;
};

/**
 * Three row cards joined at their rows, each line drawn out of the sides that will not
 * face each other: row-card-1 → row-card-2 labelled, with arrowheads larger than a line's
 * are by default, row-card-2 → row-card-3 curved, row-card-3 → rect-1, and row-card-1 →
 * rect-1 out of its `tip`. connector-5 joins two rows of row-card-1 to each other, an
 * arrowhead at one of them.
 */
export const buildRowCardsDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	for (const [x, y] of [
		[0, 0],
		[-300, 40],
		[200, -200],
	]) {
		layoutDocOps.addObject(doc, "row-card", { x, y });
	}
	layoutDocOps.addObject(doc, "rect", {
		x: -500,
		y: 0,
		width: 120,
		height: 60,
	});
	layoutDocOps.connect(doc, {
		sourceId: "row-card-1",
		targetId: "row-card-2",
		sourceAnchor: "row:0:left",
		targetAnchor: "row:3:right",
		endArrow: "CrowFootZeroMany",
		label: "yes",
		points: [{ x: 5, y: 5 }],
	});
	Object.assign(doc.root.at(-1) as ObjectDoc, {
		strokeWidth: 3,
		arrowScale: 1.5,
	});
	layoutDocOps.connect(doc, {
		sourceId: "row-card-2",
		targetId: "row-card-3",
		sourceAnchor: "row:1:left",
		targetAnchor: "row:2:right",
		routing: "curved",
	});
	layoutDocOps.connect(doc, {
		sourceId: "row-card-3",
		targetId: "rect-1",
		sourceAnchor: "row:0:left",
	});
	layoutDocOps.connect(doc, {
		sourceId: "row-card-1",
		targetId: "rect-1",
		sourceAnchor: "tip",
	});
	layoutDocOps.connect(doc, {
		sourceId: "row-card-1",
		targetId: "row-card-1",
		sourceAnchor: "row:1:right",
		targetAnchor: "row:2:right",
		startArrow: "CrowFootZeroMany",
		points: [{ x: 160, y: 50 }],
	});
	return doc;
};

/**
 * Three row cards on one spot, row-card-1 → row-card-2 → row-card-3 joined from the top
 * row to the bottom one, the first two in group-1.
 */
export const buildGroupedRowCardsDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	for (let index = 0; index < 3; index += 1) {
		layoutDocOps.addObject(doc, "row-card", { x: 0, y: 0 });
	}
	for (const [sourceId, targetId] of [
		["row-card-1", "row-card-2"],
		["row-card-2", "row-card-3"],
	]) {
		layoutDocOps.connect(doc, {
			sourceId,
			targetId,
			sourceAnchor: "row:0:left",
			targetAnchor: "row:3:right",
		});
	}
	layoutDocOps.groupObjects(doc, ["row-card-1", "row-card-2"]);
	return doc;
};

/**
 * {@link buildRegionDoc} with row-card-1 to the right of the region and a line from its
 * right side to the region itself.
 */
export const buildRegionRowCardDoc = (): CanvasDoc => {
	const doc = buildRegionDoc();
	layoutDocOps.addObject(doc, "row-card", { x: 900, y: 0 });
	layoutDocOps.connect(doc, {
		sourceId: "row-card-1",
		targetId: "region-1",
		sourceAnchor: "row:2:right",
	});
	return doc;
};

/**
 * An `oval-region` (an ellipse 600 by 500 from the origin) holding rect-1 and rect-2,
 * joined, and rect-3 up and left of it, so arranged together the region moves off
 * the top-left the drawing keeps. Written by hand, as the test type has no factory.
 */
export const buildOvalRegionDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	doc.root.push({
		id: "oval-1",
		type: "oval-region",
		cx: 300,
		cy: 250,
		rx: 300,
		ry: 250,
	} as ObjectDoc);
	layoutDocOps.addObject(doc, "rect", {
		x: 150,
		y: 150,
		width: 80,
		height: 40,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 330,
		y: 100,
		width: 80,
		height: 40,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: -400,
		y: -400,
		width: 60,
		height: 40,
	});
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "rect-2" });
	return doc;
};

/**
 * {@link buildOvalRegionDoc} with a `fixed-region` (a rect 600 by 500 from the origin,
 * declaring no `transform`) in place of the oval.
 */
export const buildFixedRegionDoc = (): CanvasDoc => {
	const doc = buildOvalRegionDoc();
	doc.root[0] = {
		id: "fixed-1",
		type: "fixed-region",
		x: 0,
		y: 0,
		width: 600,
		height: 500,
	} as ObjectDoc;
	return doc;
};

/**
 * A parallelogram feeding a narrow and a wide rect, whose columns fall past where its
 * slanted sides cross the bottom; and, for left to right, a region holding rect-3,
 * which feeds the cut-top shape, with a line from the region itself to it as well, so
 * the redrawn line lands beside an end stored as a ratio of the anchor region.
 */
export const buildOutlinedDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "slanted", { x: 0, y: 0 });
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 200, width: 60, height: 40 });
	layoutDocOps.addObject(doc, "rect", {
		x: 100,
		y: 200,
		width: 160,
		height: 80,
	});
	layoutDocOps.connect(doc, { sourceId: "slanted-1", targetId: "rect-1" });
	layoutDocOps.connect(doc, { sourceId: "slanted-1", targetId: "rect-2" });
	layoutDocOps.addObject(doc, "region", {
		x: 0,
		y: 600,
		width: 400,
		height: 300,
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 20,
		y: 660,
		width: 100,
		height: 50,
	});
	layoutDocOps.addObject(doc, "cut-top", { x: 600, y: 600 });
	layoutDocOps.connect(doc, { sourceId: "rect-3", targetId: "cut-top-1" });
	layoutDocOps.connect(doc, { sourceId: "region-1", targetId: "cut-top-1" });
	return doc;
};

/**
 * A rect feeding the cut-top shape turned upside down: the layout places it by its
 * box, but still stores its end as a ratio of the anchor region.
 */
export const buildRotatedCutTopDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "rect", { x: 0, y: 0, width: 160, height: 100 });
	layoutDocOps.addObject(doc, "cut-top", { x: 400, y: 300 });
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "cut-top-1" });
	layoutDocOps.setRotation(doc, ["cut-top-1"], 180);
	return doc;
};

/** {@link buildOutlinedDoc} with the parallelogram turned upside down, which the layout places by its box. */
export const buildRotatedOutlinedDoc = (): CanvasDoc => {
	const doc = buildOutlinedDoc();
	layoutDocOps.setRotation(doc, ["slanted-1"], 180);
	return doc;
};

/**
 * A region holding three captioned shapes, a load balancer feeding two servers, the
 * second server feeding rect-1 outside the region, which feeds a captioned shape in a
 * group with a rect. Every line leaving a captioned shape downward runs under its
 * caption, so in TB the layout restacks them, the one into the group beneath the group.
 */
export const buildCaptionedDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "region", {
		x: 0,
		y: 0,
		width: 700,
		height: 400,
	});
	layoutDocOps.addObject(doc, "captioned", {
		x: 40,
		y: 60,
		text: "Application Load Balancer",
	});
	layoutDocOps.addObject(doc, "captioned", {
		x: 250,
		y: 60,
		text: "Web server",
	});
	layoutDocOps.addObject(doc, "captioned", {
		x: 450,
		y: 60,
		text: "Web server (standby)",
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 900,
		y: 100,
		width: 120,
		height: 60,
	});
	layoutDocOps.addObject(doc, "captioned", {
		x: 900,
		y: 500,
		text: "Database",
	});
	layoutDocOps.addObject(doc, "rect", {
		x: 1100,
		y: 500,
		width: 120,
		height: 60,
	});
	layoutDocOps.groupObjects(doc, ["captioned-4", "rect-2"]);
	layoutDocOps.connect(doc, {
		sourceId: "captioned-1",
		targetId: "captioned-2",
	});
	layoutDocOps.connect(doc, {
		sourceId: "captioned-1",
		targetId: "captioned-3",
	});
	layoutDocOps.connect(doc, { sourceId: "captioned-3", targetId: "rect-1" });
	layoutDocOps.connect(doc, { sourceId: "rect-1", targetId: "captioned-4" });
	layoutDocOps.connect(doc, { sourceId: "captioned-4", targetId: "rect-2" });
	return doc;
};

/**
 * Six captioned shapes joined in an order restacking changes: every connector goes
 * just beneath its source, which takes connector-1, from the fifth shape, behind the
 * other six. Read in the connectors' own order, a second run would read another.
 */
export const buildCaptionedFanDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	for (let index = 1; index <= 6; index += 1) {
		layoutDocOps.addObject(doc, "captioned", {
			x: 0,
			y: 0,
			text: `Node number ${index}`,
		});
	}
	for (const [source, target] of [
		[5, 6],
		[1, 2],
		[2, 3],
		[2, 4],
		[1, 5],
		[1, 4],
		[1, 2],
	]) {
		layoutDocOps.connect(doc, {
			sourceId: `captioned-${source}`,
			targetId: `captioned-${target}`,
		});
	}
	return doc;
};

/**
 * A captioned shape feeding a second one and, through its caption as well, the `east`
 * point of a `ported` shape: the line kept on the connect point has its route left to
 * the engine, so only the other is restacked.
 */
export const buildCaptionedKeptEndDoc = (): CanvasDoc => {
	const doc = emptyDoc();
	layoutDocOps.addObject(doc, "captioned", { x: 0, y: 0, text: "Queue" });
	layoutDocOps.addObject(doc, "captioned", { x: 300, y: 0, text: "Worker" });
	layoutDocOps.addObject(doc, "ported", { x: 600, y: 300 });
	layoutDocOps.connect(doc, {
		sourceId: "captioned-1",
		targetId: "ported-1",
		targetAnchor: "east",
	});
	layoutDocOps.connect(doc, {
		sourceId: "captioned-1",
		targetId: "captioned-2",
	});
	return doc;
};

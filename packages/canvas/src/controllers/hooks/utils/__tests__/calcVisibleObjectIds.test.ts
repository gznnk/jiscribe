import type { Point } from "@jiscribe/geometry";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MovePreview } from "../../../../rendering/layers/content/MovePreview";
import { resolveConnectorPointsCached } from "../../../../rendering/objects/connector/geometry/endpoints";
import type * as RouteOrthogonalConnectorModule from "../../../../rendering/objects/connector/geometry/routing/routeOrthogonalConnector";
import type { Viewport } from "../../../../rendering/Viewport";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import type { ConnectorState } from "../../../../states/objects/connector/ConnectorState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import {
	calcVisibleObjectIds,
	VIEWPORT_CULL_MARGIN,
} from "../calcVisibleObjectIds";
import { createVisibilityIndex, readVisibilityEntry } from "../visibilityIndex";

// Counts the orthogonal router's runs, passing every call through.
const routerCalls = vi.hoisted(() => ({ count: 0 }));
vi.mock(
	"../../../../rendering/objects/connector/geometry/routing/routeOrthogonalConnector",
	async (importOriginal) => {
		const original =
			await importOriginal<typeof RouteOrthogonalConnectorModule>();
		return {
			routeOrthogonalConnector: (
				...args: Parameters<typeof original.routeOrthogonalConnector>
			) => {
				routerCalls.count++;
				return original.routeOrthogonalConnector(...args);
			},
		};
	},
);

const rect = (
	id: string,
	cx: number,
	cy: number,
	width: number,
	height: number,
): ObjectState =>
	({
		id,
		type: "rect",
		cx,
		cy,
		width,
		height,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as ObjectState;

const group = (id: string, childIds: string[]): GroupState =>
	({ id, type: "group", childIds }) as unknown as GroupState;

const poly = (
	id: string,
	points: Array<{ x: number; y: number }>,
): ObjectState => ({ id, type: "polyline", points }) as unknown as ObjectState;

const freeConnector = (
	id: string,
	sourcePoint: { x: number; y: number },
	targetPoint: { x: number; y: number },
): ObjectState =>
	({
		id,
		type: "connector",
		...connectorLabelToState(undefined),
		points: [],
		routing: "straight",
		source: { anchor: { kind: "free", point: sourcePoint } },
		target: { anchor: { kind: "free", point: targetPoint } },
	}) as unknown as ObjectState;

const registries = createTestRegistries();

// Visible world rect: x/y 0..1000 x 0..800 (zoom 1), plus VIEWPORT_CULL_MARGIN
const viewport: Viewport = {
	minX: 0,
	minY: 0,
	width: 1000,
	height: 800,
	zoom: 1,
};

describe("calcVisibleObjectIds", () => {
	it("includes intersecting objects and excludes fully offscreen ones", () => {
		const inside = rect("inside", 500, 400, 100, 100);
		const offscreen = rect("offscreen", 5000, 400, 100, 100);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { inside, offscreen },
			rootIds: ["inside", "offscreen"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["inside"]));
	});

	it("keeps objects within the cull margin outside the viewport edge", () => {
		// right edge of the rect at x = -60: outside the viewport but within the margin
		const withinMargin = rect("withinMargin", -60 - 50, 400, 100, 100);
		// right edge at -(VIEWPORT_CULL_MARGIN + 10): beyond the margin
		const beyondMargin = rect(
			"beyondMargin",
			-(VIEWPORT_CULL_MARGIN + 10) - 50,
			400,
			100,
			100,
		);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { withinMargin, beyondMargin },
			rootIds: ["withinMargin", "beyondMargin"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["withinMargin"]));
	});

	it("shrinks the visible world rect when zoomed in", () => {
		// zoom 2 → visible world width is 500; x=700 is visible at zoom 1 only
		const obj = rect("r", 700, 200, 40, 40);
		const zoomedIn = { ...viewport, zoom: 2 };
		expect(
			calcVisibleObjectIds({
				index: createVisibilityIndex(),
				registries,
				objects: { r: obj },
				rootIds: ["r"],
				viewport,
			}),
		).toEqual(new Set(["r"]));
		expect(
			calcVisibleObjectIds({
				index: createVisibilityIndex(),
				registries,
				objects: { r: obj },
				rootIds: ["r"],
				viewport: zoomedIn,
			}),
		).toEqual(new Set());
	});

	it("judges group children individually and includes the group when any child is visible", () => {
		const visibleChild = rect("visibleChild", 100, 100, 50, 50);
		const offscreenChild = rect("offscreenChild", 5000, 5000, 50, 50);
		const g = group("g", ["visibleChild", "offscreenChild"]);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { g, visibleChild, offscreenChild },
			rootIds: ["g"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["g", "visibleChild"]));
	});

	it("excludes a group whose descendants are all offscreen, through nesting", () => {
		const leaf = rect("leaf", 5000, 5000, 50, 50);
		const inner = group("inner", ["leaf"]);
		const outer = group("outer", ["inner"]);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { outer, inner, leaf },
			rootIds: ["outer"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set());
	});

	it("judges a connector by its own bbox even when both endpoints are offscreen", () => {
		// The line crosses the viewport horizontally; both endpoints are far outside
		const crossing = freeConnector(
			"crossing",
			{ x: -2000, y: 400 },
			{ x: 3000, y: 400 },
		);
		const offscreenLine = freeConnector(
			"offscreenLine",
			{ x: -2000, y: 5000 },
			{ x: 3000, y: 5000 },
		);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { crossing, offscreenLine },
			rootIds: ["crossing", "offscreenLine"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["crossing"]));
	});

	it("keeps a line whose arrowhead alone reaches the screen", () => {
		// The lines end at x = -200, 100 short of the culled rect's left edge
		// (-VIEWPORT_CULL_MARGIN); a head 9 × 5 × 4 long reaches past it, one at
		// scale 1 does not.
		const headed = {
			endArrow: "FilledTriangle",
			strokeWidth: 5,
			features: { type: "polyline", geometry: "poly", arrow: true },
		};
		const objects = {
			bigConnector: {
				...freeConnector(
					"bigConnector",
					{ x: -400, y: 400 },
					{ x: -200, y: 400 },
				),
				...headed,
				arrowScale: 4,
			},
			smallConnector: {
				...freeConnector(
					"smallConnector",
					{ x: -400, y: 500 },
					{ x: -200, y: 500 },
				),
				...headed,
			},
			bigPolyline: {
				...poly("bigPolyline", [
					{ x: -400, y: 600 },
					{ x: -200, y: 600 },
				]),
				...headed,
				arrowScale: 4,
			},
			smallPolyline: {
				...poly("smallPolyline", [
					{ x: -400, y: 700 },
					{ x: -200, y: 700 },
				]),
				...headed,
			},
		} as unknown as Record<string, ObjectState>;
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects,
			rootIds: Object.keys(objects),
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["bigConnector", "bigPolyline"]));
	});

	it("conservatively includes objects without a computable bbox", () => {
		const emptyPoly = poly("emptyPoly", []);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { emptyPoly },
			rootIds: ["emptyPoly"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["emptyPoly"]));
	});

	it("always includes the text-edit target even when offscreen", () => {
		const editing = rect("editing", 5000, 5000, 100, 100);
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: { editing },
			rootIds: ["editing"],
			viewport,
			textEditObjectId: "editing",
		});
		expect(visibleIds).toEqual(new Set(["editing"]));
	});

	it("ignores rootIds entries missing from the objects map", () => {
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: {},
			rootIds: ["missing"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set());
	});

	describe("bbox cache", () => {
		it("reuses the cache entry while the object identity is unchanged", () => {
			const r = rect("r", 500, 400, 100, 100);
			const objects = { r };
			const index = createVisibilityIndex();
			calcVisibleObjectIds({
				index,
				registries,
				objects,
				rootIds: ["r"],
				viewport,
			});
			const firstEntry = readVisibilityEntry(index, "r");
			calcVisibleObjectIds({
				index,
				registries,
				objects,
				rootIds: ["r"],
				viewport,
			});
			expect(readVisibilityEntry(index, "r")).toBe(firstEntry);
		});

		it("recomputes when the object identity changed", () => {
			const index = createVisibilityIndex();
			calcVisibleObjectIds({
				index,
				registries,
				objects: { r: rect("r", 500, 400, 100, 100) },
				rootIds: ["r"],
				viewport,
			});
			const firstEntry = readVisibilityEntry(index, "r");
			const moved = rect("r", 5000, 400, 100, 100);
			const visibleIds = calcVisibleObjectIds({
				index,
				registries,
				objects: { r: moved },
				rootIds: ["r"],
				viewport,
			});
			expect(readVisibilityEntry(index, "r")).not.toBe(firstEntry);
			expect(visibleIds).toEqual(new Set());
		});

		it("recomputes a connector when an endpoint owner moved, even if the connector itself is unchanged", () => {
			const connector = {
				id: "c",
				type: "connector",
				...connectorLabelToState(undefined),
				points: [],
				routing: "straight",
				source: { owner: { id: "r" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 900, y: 400 } } },
			} as unknown as ObjectState;
			const index = createVisibilityIndex();
			calcVisibleObjectIds({
				index,
				registries,
				objects: { c: connector, r: rect("r", 100, 400, 100, 100) },
				rootIds: ["r", "c"],
				viewport,
			});
			const firstEntry = readVisibilityEntry(index, "c");
			calcVisibleObjectIds({
				index,
				registries,
				objects: { c: connector, r: rect("r", 200, 400, 100, 100) },
				rootIds: ["r", "c"],
				viewport,
			});
			expect(readVisibilityEntry(index, "c")).not.toBe(firstEntry);
		});

		it("reuses a connector's entry when an endpoint owner changed only in style", () => {
			const connector = {
				id: "c",
				type: "connector",
				...connectorLabelToState(undefined),
				points: [],
				routing: "straight",
				source: { owner: { id: "r" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 900, y: 400 } } },
			} as unknown as ObjectState;
			const owner = rect("r", 100, 400, 100, 100);
			const index = createVisibilityIndex();
			calcVisibleObjectIds({
				index,
				registries,
				objects: { c: connector, r: owner },
				rootIds: ["r", "c"],
				viewport,
			});
			const firstEntry = readVisibilityEntry(index, "c");
			const firstOwnerEntry = readVisibilityEntry(index, "r");
			const restyled = { ...owner, fill: "#ff0000" } as ObjectState;
			calcVisibleObjectIds({
				index,
				registries,
				objects: { c: connector, r: restyled },
				rootIds: ["r", "c"],
				viewport,
			});
			// The box and the path it came from are carried over; the entry itself is
			// renewed so the next frame's identity check sees the restyled owner.
			expect(readVisibilityEntry(index, "c")?.bbox).toBe(firstEntry?.bbox);
			expect(readVisibilityEntry(index, "c")?.resolved).toBe(
				firstEntry?.resolved,
			);
			expect(readVisibilityEntry(index, "c")?.sourceOwner).toBe(restyled);
			expect(readVisibilityEntry(index, "r")).not.toBe(firstOwnerEntry);
		});

		it("reuses a connector's entry as is while it and its owners are unchanged", () => {
			const connector = {
				id: "c",
				type: "connector",
				...connectorLabelToState(undefined),
				points: [],
				routing: "straight",
				source: { owner: { id: "r" }, anchor: { kind: "center" } },
				target: { anchor: { kind: "free", point: { x: 900, y: 400 } } },
			} as unknown as ObjectState;
			const objects = { c: connector, r: rect("r", 100, 400, 100, 100) };
			const index = createVisibilityIndex();
			calcVisibleObjectIds({
				index,
				registries,
				objects,
				rootIds: ["r", "c"],
				viewport,
			});
			const firstEntry = readVisibilityEntry(index, "c");
			calcVisibleObjectIds({
				index,
				registries,
				objects: { ...objects },
				rootIds: ["r", "c"],
				viewport: { ...viewport, minX: viewport.minX + 10 },
			});
			expect(readVisibilityEntry(index, "c")).toBe(firstEntry);
		});
	});

	it("keeps a curve whose bulge alone reaches the screen", () => {
		// Two shapes just above the cull margin, joined bottom to bottom: the curve dips
		// 0.75 × 150 below the bottoms, onto the screen, while its ends stay off it.
		const left = rect("left", 300, -180, 60, 60);
		const right = rect("right", 700, -180, 60, 60);
		const joined = (routing: string) =>
			({
				id: routing,
				type: "connector",
				...connectorLabelToState(undefined),
				points: [],
				routing,
				source: {
					owner: { id: "left" },
					anchor: { kind: "connectPoint", id: "bottomCenter" },
				},
				target: {
					owner: { id: "right" },
					anchor: { kind: "connectPoint", id: "bottomCenter" },
				},
			}) as unknown as ConnectorState;
		const visibleIds = calcVisibleObjectIds({
			index: createVisibilityIndex(),
			registries,
			objects: {
				left,
				right,
				curved: joined("curved"),
				straight: joined("straight"),
			},
			rootIds: ["curved", "straight"],
			viewport,
		});
		expect(visibleIds).toEqual(new Set(["curved"]));
	});

	describe("connectors hanging off shapes", () => {
		const a = rect("a", 100, 100, 50, 50);
		const b = rect("b", 400, 100, 50, 50);
		const connector = {
			id: "c",
			type: "connector",
			...connectorLabelToState(undefined),
			points: [],
			routing: "orthogonal",
			source: { owner: { id: "a" }, anchor: { kind: "center" } },
			target: { owner: { id: "b" }, anchor: { kind: "center" } },
		} as unknown as ConnectorState;

		it("leaves the path it resolved for the connector renderer to reuse", () => {
			const countingRegistries = createTestRegistries();
			let outlineCalls = 0;
			countingRegistries.objectOutline.register("rect", (object) => {
				outlineCalls++;
				const { width, height } = object as unknown as {
					width: number;
					height: number;
				};
				return [
					{ x: -width / 2, y: -height / 2 },
					{ x: width / 2, y: -height / 2 },
					{ x: width / 2, y: height / 2 },
					{ x: -width / 2, y: height / 2 },
				];
			});
			calcVisibleObjectIds({
				index: createVisibilityIndex(),
				registries: countingRegistries,
				objects: { a, b, c: connector },
				rootIds: ["a", "b", "c"],
				viewport,
			});
			const callsByCulling = outlineCalls;

			resolveConnectorPointsCached(
				connector,
				a,
				b,
				countingRegistries.objectOutline,
				countingRegistries.objectAnchorRegion,
				countingRegistries.objectExtraConnectPoints,
				countingRegistries.objectGeometryKey,
			);

			expect(callsByCulling).toBeGreaterThan(0);
			expect(outlineCalls).toBe(callsByCulling);
		});

		it("culls a connector by the path it resolved", () => {
			const offscreen = {
				...connector,
				id: "far",
				source: { owner: { id: "x" }, anchor: { kind: "center" } },
				target: { owner: { id: "y" }, anchor: { kind: "center" } },
			} as unknown as ConnectorState;
			const visibleIds = calcVisibleObjectIds({
				index: createVisibilityIndex(),
				registries,
				objects: {
					a,
					b,
					c: connector,
					x: rect("x", 5000, 100, 50, 50),
					y: rect("y", 5400, 100, 50, 50),
					far: offscreen,
				},
				rootIds: ["a", "b", "c", "x", "y", "far"],
				viewport,
			});

			expect(visibleIds).toEqual(new Set(["a", "b", "c"]));
		});
	});

	describe("bounding a connector before routing it", () => {
		const orthogonalConnector = (
			id: string,
			sourceId: string,
			targetId: string,
		): ConnectorState =>
			({
				id,
				type: "connector",
				...connectorLabelToState(undefined),
				points: [],
				routing: "orthogonal",
				source: {
					owner: { id: sourceId },
					anchor: { kind: "connectPoint", id: "rightCenter" },
				},
				target: {
					owner: { id: targetId },
					anchor: { kind: "connectPoint", id: "leftCenter" },
				},
			}) as unknown as ConnectorState;

		beforeEach(() => {
			routerCalls.count = 0;
		});

		it("culls an offscreen connector without routing it", () => {
			const objects = {
				x: rect("x", 5000, 100, 50, 50),
				y: rect("y", 5400, 300, 50, 50),
				far: orthogonalConnector("far", "x", "y"),
			};
			const index = createVisibilityIndex();
			const visibleIds = calcVisibleObjectIds({
				index,
				registries: createTestRegistries(),
				objects,
				rootIds: ["x", "y", "far"],
				viewport,
			});

			expect(visibleIds).toEqual(new Set());
			expect(routerCalls.count).toBe(0);
			expect(readVisibilityEntry(index, "far")?.isBound).toBe(true);
		});

		it("still routes and shows an onscreen connector", () => {
			const objects = {
				a: rect("a", 100, 100, 50, 50),
				b: rect("b", 400, 300, 50, 50),
				c: orthogonalConnector("c", "a", "b"),
			};
			const index = createVisibilityIndex();
			const visibleIds = calcVisibleObjectIds({
				index,
				registries: createTestRegistries(),
				objects,
				rootIds: ["a", "b", "c"],
				viewport,
			});

			expect(visibleIds).toEqual(new Set(["a", "b", "c"]));
			expect(routerCalls.count).toBe(1);
			expect(readVisibilityEntry(index, "c")?.isBound).toBe(false);
		});

		it("routes a bounded connector once a pan brings its bound on screen, and judges it by the route", () => {
			const localRegistries = createTestRegistries();
			// Owners side by side on y = 400: the route ends on b's left edge
			// (x = 1475), its bound 31 past b's right edge (x = 1556).
			const objects = {
				a: rect("a", 1300, 400, 50, 50),
				b: rect("b", 1500, 400, 50, 50),
				c: orthogonalConnector("c", "a", "b"),
			};
			const rootIds = ["a", "b", "c"];
			const index = createVisibilityIndex();
			const firstVisibleIds = calcVisibleObjectIds({
				index,
				registries: localRegistries,
				objects,
				rootIds,
				viewport: { ...viewport, minX: 1560 + VIEWPORT_CULL_MARGIN },
			});
			expect(firstVisibleIds).toEqual(new Set());
			expect(routerCalls.count).toBe(0);

			// The cull rect now starts at x = 1500: the bound reaches it, the route
			// does not (b itself does).
			const secondVisibleIds = calcVisibleObjectIds({
				index,
				registries: localRegistries,
				objects,
				rootIds,
				viewport: { ...viewport, minX: 1500 + VIEWPORT_CULL_MARGIN },
			});
			expect(secondVisibleIds).toEqual(new Set(["b"]));
			expect(routerCalls.count).toBe(1);
			expect(readVisibilityEntry(index, "c")?.isBound).toBe(false);
			expect(readVisibilityEntry(index, "c")?.bbox?.right).toBe(1475);
		});

		describe("during a move drag", () => {
			const startObjects = {
				a: rect("a", 5000, 100, 50, 50),
				b: rect("b", 5400, 300, 50, 50),
				c: orthogonalConnector("c", "a", "b"),
			};
			const rootIds = ["a", "b", "c"];
			const movedObjects = (delta: Point) => ({
				a: rect("a", 5000 + delta.x, 100 + delta.y, 50, 50),
				b: rect("b", 5400 + delta.x, 300 + delta.y, 50, 50),
				c: startObjects.c,
			});
			const preview = (delta: Point): MovePreview => ({
				delta,
				translatedIds: new Set(["a", "b"]),
				startObjects,
			});

			it("boxes a shifted connector by its start path moved by the delta, routing it once", () => {
				const localRegistries = createTestRegistries();
				const index = createVisibilityIndex();
				const firstVisibleIds = calcVisibleObjectIds({
					index,
					registries: localRegistries,
					objects: movedObjects({ x: -4800, y: 0 }),
					rootIds,
					viewport,
					movePreview: preview({ x: -4800, y: 0 }),
				});
				expect(firstVisibleIds).toEqual(new Set(["a", "b", "c"]));
				expect(routerCalls.count).toBe(1);
				const entry = readVisibilityEntry(index, "c");
				// The start path's box, unshifted, kept against the start owners.
				expect(entry?.sourceOwner).toBe(startObjects.a);
				expect(entry?.bbox?.left).toBe(5025);

				const secondVisibleIds = calcVisibleObjectIds({
					index,
					registries: localRegistries,
					objects: movedObjects({ x: -4790, y: 5 }),
					rootIds,
					viewport,
					movePreview: preview({ x: -4790, y: 5 }),
				});
				expect(secondVisibleIds).toEqual(new Set(["a", "b", "c"]));
				expect(readVisibilityEntry(index, "c")).toBe(entry);
				expect(routerCalls.count).toBe(1);
			});

			it("takes the delta rather than where the owners now are", () => {
				// The live owners stay off screen; only the declared delta brings
				// the drawn (shifted) connector into view.
				const visibleIds = calcVisibleObjectIds({
					index: createVisibilityIndex(),
					registries: createTestRegistries(),
					objects: movedObjects({ x: 0, y: 1000 }),
					rootIds,
					viewport,
					movePreview: preview({ x: -4800, y: 0 }),
				});
				expect(visibleIds).toEqual(new Set(["c"]));
			});

			it("judges a connector with only one owner moved by its live path", () => {
				const visibleIds = calcVisibleObjectIds({
					index: createVisibilityIndex(),
					registries: createTestRegistries(),
					objects: {
						...startObjects,
						a: rect("a", 200, 100, 50, 50),
					},
					rootIds,
					viewport,
					movePreview: {
						delta: { x: -4800, y: 0 },
						translatedIds: new Set(["a"]),
						startObjects,
					},
				});
				expect(visibleIds).toEqual(new Set(["a", "c"]));
			});
		});
	});
});

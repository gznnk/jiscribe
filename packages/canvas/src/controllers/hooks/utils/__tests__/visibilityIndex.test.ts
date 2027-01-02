import type { Point } from "@jiscribe/geometry";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { MovePreview } from "../../../../rendering/layers/content/MovePreview";
import type * as RouteOrthogonalConnectorModule from "../../../../rendering/objects/connector/geometry/routing/routeOrthogonalConnector";
import type { Viewport } from "../../../../rendering/Viewport";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { connectorLabelToState } from "../../../../states/objects/connector/ConnectorMapper";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { createCowObjects } from "../../../utils/cowObjects";
import type * as CalcObjectBoundingBoxModule from "../../../utils/extent/calcObjectBoundingBox";
import type { VisualExtentRegistries } from "../../../utils/extent/VisualExtentRegistries";
import { calcVisibleObjectIds } from "../calcVisibleObjectIds";
import { createVisibilityIndex, readVisibilityEntry } from "../visibilityIndex";

/**
 * The index calcVisibleObjectIds keeps between calls: what a call reuses from
 * the one before it, what it recomputes, and when it walks the document anew.
 */

/** How often the orthogonal router and the box calculation ran, every call passed through. */
const calls = vi.hoisted(() => ({ router: 0, boxedIds: [] as string[] }));
vi.mock(
	"../../../../rendering/objects/connector/geometry/routing/routeOrthogonalConnector",
	async (importOriginal) => {
		const original =
			await importOriginal<typeof RouteOrthogonalConnectorModule>();
		return {
			routeOrthogonalConnector: (
				...args: Parameters<typeof original.routeOrthogonalConnector>
			) => {
				calls.router++;
				return original.routeOrthogonalConnector(...args);
			},
		};
	},
);
vi.mock(
	"../../../utils/extent/calcObjectBoundingBox",
	async (importOriginal) => {
		const original = await importOriginal<typeof CalcObjectBoundingBoxModule>();
		return {
			...original,
			calcObjectBoundingBox: (
				...args: Parameters<typeof original.calcObjectBoundingBox>
			) => {
				calls.boxedIds.push(args[0].id);
				return original.calcObjectBoundingBox(...args);
			},
		};
	},
);

type ObjectRecord = Record<string, ObjectState>;

const SIZE = 50;

const rect = (id: string, cx: number, cy: number): ObjectState =>
	({
		id,
		type: "rect",
		cx,
		cy,
		width: SIZE,
		height: SIZE,
		rotation: 0,
		scaleX: 1,
		scaleY: 1,
	}) as unknown as ObjectState;

const group = (id: string, childIds: string[]): ObjectState =>
	({ id, type: "group", childIds }) as unknown as ObjectState;

/** An orthogonal connector from the right side of one shape to the left side of another. */
const connector = (
	id: string,
	sourceId: string,
	targetId: string,
): ObjectState =>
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
	}) as unknown as ObjectState;

/** Culls to x -100..1100, y -100..900, the cull margin included. */
const homeViewport: Viewport = {
	minX: 0,
	minY: 0,
	width: 1000,
	height: 800,
	zoom: 1,
};

/** A copy-on-write view of `base` holding `changed` in its overlay, as a drag frame hands on. */
const viewOf = (base: ObjectRecord, changed: ObjectRecord = {}) =>
	Object.assign(createCowObjects(base), changed);

/** A canvas's index and registries, with a call that takes only what the canvas varies. */
const createCuller = (
	rootIds: string[],
	registries: VisualExtentRegistries = createTestRegistries(),
) => {
	const index = createVisibilityIndex();
	return {
		cull: (
			objects: ObjectRecord,
			options: {
				viewport?: Viewport;
				movePreview?: MovePreview;
				rootIds?: string[];
				registries?: VisualExtentRegistries;
			} = {},
		) =>
			calcVisibleObjectIds({
				index,
				rootIds,
				registries,
				viewport: homeViewport,
				...options,
				objects,
			}),
		entryOf: (id: string) => readVisibilityEntry(index, id),
		/** The index's own record of an object, which only walking the document anew replaces. */
		leafOf: (id: string) => index.leafById.get(id),
	};
};

/** The same objects behind a Proxy that notes every id read: once each in `readIds`, every time and in order in `reads`. */
const recordReads = (objects: ObjectRecord) => {
	const readIds = new Set<string>();
	const reads: string[] = [];
	return {
		readIds,
		reads,
		objects: new Proxy(objects, {
			get(target, key) {
				if (typeof key === "string") {
					readIds.add(key);
					reads.push(key);
				}
				return Reflect.get(target, key);
			},
		}),
	};
};

beforeEach(() => {
	calls.router = 0;
	calls.boxedIds = [];
});

describe("a connector shifted with both its owners, over copy-on-write frames", () => {
	const rootIds = ["a", "b", "c"];
	const base: ObjectRecord = {
		a: rect("a", 5000, 100),
		b: rect("b", 5400, 300),
		c: connector("c", "a", "b"),
	};
	const movedView = ({ x, y }: Point) =>
		viewOf(base, {
			a: rect("a", 5000 + x, 100 + y),
			b: rect("b", 5400 + x, 300 + y),
		});
	const previewOf = (delta: Point, translatedIds = ["a", "b"]) => ({
		delta,
		translatedIds: new Set(translatedIds),
		startObjects: base,
	});

	/** Drags a and b on screen over three frames, and hands back the last frame's inputs. */
	const dragOnScreen = () => {
		const culler = createCuller(rootIds);
		expect(culler.cull(base)).toEqual(new Set());

		const entries = [-4800, -4790, -4780].map((x) => {
			const delta = { x, y: 0 };
			expect(
				culler.cull(movedView(delta), { movePreview: previewOf(delta) }),
			).toEqual(new Set(rootIds));
			return culler.entryOf("c");
		});
		const lastDelta = { x: -4780, y: 0 };
		return { culler, entries, lastDelta };
	};

	it("routes once and keeps one entry through the whole move", () => {
		const { entries } = dragOnScreen();

		expect(calls.router).toBe(1);
		expect(entries[0]?.sourceOwner).toBe(base.a);
		expect(entries[1]).toBe(entries[0]);
		expect(entries[2]).toBe(entries[0]);
	});

	it("is boxed from its live owners once the preview goes away, over the same objects", () => {
		const culler = createCuller(rootIds);
		const delta = { x: -4800, y: 0 };
		const frame = movedView(delta);
		culler.cull(frame, { movePreview: previewOf(delta) });
		expect(culler.entryOf("c")?.sourceOwner).toBe(base.a);

		expect(culler.cull(frame)).toEqual(new Set(rootIds));
		expect(culler.entryOf("c")?.sourceOwner).toBe(frame.a);
		expect(culler.entryOf("c")?.bbox?.left).toBe(200 + SIZE / 2);
	});

	it("is boxed from its start path once a preview comes, over the same objects", () => {
		const culler = createCuller(rootIds);
		const delta = { x: -4800, y: 0 };
		const frame = movedView(delta);
		culler.cull(frame);
		expect(culler.entryOf("c")?.sourceOwner).toBe(frame.a);

		expect(culler.cull(frame, { movePreview: previewOf(delta) })).toEqual(
			new Set(rootIds),
		);
		expect(culler.entryOf("c")?.sourceOwner).toBe(base.a);
	});

	it("goes back off screen with a move that is taken back", () => {
		const { culler } = dragOnScreen();

		expect(culler.cull(viewOf(base))).toEqual(new Set());
		expect(culler.entryOf("c")?.sourceOwner).toBe(base.a);
	});

	it("is boxed live once one owner is no longer translated, over the same objects", () => {
		const culler = createCuller(rootIds);
		const delta = { x: -4800, y: 0 };
		const frame = movedView(delta);
		culler.cull(frame, { movePreview: previewOf(delta) });

		expect(
			culler.cull(frame, { movePreview: previewOf(delta, ["a"]) }),
		).toEqual(new Set(rootIds));
		expect(culler.entryOf("c")?.sourceOwner).toBe(frame.a);
		expect(culler.entryOf("c")?.targetOwner).toBe(frame.b);
		expect(culler.entryOf("c")?.bbox?.left).toBe(200 + SIZE / 2);
	});
});

describe("a connector re-anchored by a frame", () => {
	it("follows the owner it is back on, when the index was built while it was on another", () => {
		const base: ObjectRecord = {
			a: rect("a", 5000, 100),
			b: rect("b", 5000, 500),
			d: rect("d", 5400, 300),
			c: connector("c", "a", "d"),
		};
		const culler = createCuller(["a", "b", "d", "c"]);

		culler.cull(viewOf(base, { c: connector("c", "b", "d") }));
		expect(culler.entryOf("c")?.sourceOwner).toBe(base.b);
		expect(culler.cull(viewOf(base))).toEqual(new Set());

		const movedA = rect("a", 200, 100);
		expect(culler.cull(viewOf(base, { a: movedA }))).toEqual(
			new Set(["a", "c"]),
		);
		expect(culler.entryOf("c")?.sourceOwner).toBe(movedA);
		expect(culler.entryOf("c")?.bbox?.left).toBe(200 + SIZE / 2);
	});
});

describe("a connector re-anchored along with a change to the tree", () => {
	it("follows its new owner in the drag after it", () => {
		const base: ObjectRecord = {
			a: rect("a", 100, 100),
			b: rect("b", 100, 500),
			d: rect("d", 600, 300),
			c: connector("c", "a", "d"),
		};
		const culler = createCuller(["a", "b", "d", "c", "late"]);
		culler.cull(base);
		const leaf = culler.leafOf("a");
		culler.cull(viewOf(base, { a: rect("a", 120, 100) }));
		const committed = {
			...base,
			c: connector("c", "b", "d"),
			late: rect("late", 300, 300),
		};
		culler.cull(committed);
		expect(culler.leafOf("a")).not.toBe(leaf);

		const movedB = rect("b", 150, 500);
		culler.cull(viewOf(committed, { b: movedB }));
		expect(culler.entryOf("c")?.sourceOwner).toBe(movedB);
	});
});

describe("what a call leaves alone", () => {
	const rootIds = ["a", "b", "near", "far", "loose", "g"];
	const base: ObjectRecord = {
		a: rect("a", 100, 100),
		b: rect("b", 400, 300),
		near: connector("near", "a", "b"),
		far: rect("far", 5000, 5000),
		loose: connector("loose", "b", "child"),
		g: group("g", ["child"]),
		child: rect("child", 700, 300),
	};

	it("reads no object when only the viewport changed", () => {
		const { objects, readIds } = recordReads(base);
		const culler = createCuller(rootIds);
		culler.cull(objects);
		readIds.clear();

		const panned = { ...homeViewport, minX: 300, zoom: 2 };
		expect(culler.cull(objects, { viewport: panned })).toEqual(
			new Set(["b", "near", "loose", "g", "child"]),
		);
		expect([...readIds]).toEqual([]);
	});

	it("reads only the owners of a bounded connector a pan brings on screen", () => {
		const { objects, readIds } = recordReads(base);
		const culler = createCuller(rootIds);
		const farViewport = { ...homeViewport, minX: 4500, minY: 4500 };
		expect(culler.cull(objects, { viewport: farViewport })).toEqual(
			new Set(["far"]),
		);
		expect(culler.entryOf("near")?.isBound).toBe(true);
		readIds.clear();

		// Its right edge stops short of b (375 at its left), and so of `loose`.
		const narrow = { ...homeViewport, minX: -100, width: 150 };
		expect(culler.cull(objects, { viewport: narrow })).toEqual(
			new Set(["a", "near"]),
		);
		expect([...readIds].sort()).toEqual(["a", "b"]);
		expect(culler.entryOf("near")?.isBound).toBe(false);
	});

	it("boxes only the shape a move frame moved, and reads nothing it did not touch", () => {
		const plain: ObjectRecord = Object.fromEntries(
			Array.from({ length: 20 }, (_, i) => [
				`s${i}`,
				rect(`s${i}`, i * 100, 100),
			]),
		);
		const { objects, readIds } = recordReads(plain);
		const culler = createCuller(Object.keys(plain));
		culler.cull(objects);
		expect(calls.boxedIds).toHaveLength(20);
		calls.boxedIds = [];
		readIds.clear();

		const delta = { x: 7, y: 0 };
		culler.cull(viewOf(objects, { s3: rect("s3", 307, 100) }), {
			movePreview: {
				delta,
				translatedIds: new Set(["s3"]),
				startObjects: objects,
			},
		});
		expect(calls.boxedIds).toEqual(["s3"]);
		expect([...readIds]).toEqual([]);
	});

	it("re-boxes the connector of a moved shape and keeps the entry of any other", () => {
		const culler = createCuller(rootIds);
		culler.cull(base);
		const nearEntry = culler.entryOf("near");
		const looseEntry = culler.entryOf("loose");

		const movedA = rect("a", 150, 100);
		culler.cull(viewOf(base, { a: movedA }));
		expect(culler.entryOf("near")).not.toBe(nearEntry);
		expect(culler.entryOf("near")?.sourceOwner).toBe(movedA);
		expect(culler.entryOf("near")?.bbox?.left).toBe(150 + SIZE / 2);
		expect(culler.entryOf("loose")).toBe(looseEntry);
	});

	it("keeps a connector's box, renewing its entry, when a frame restyles an owner", () => {
		const culler = createCuller(rootIds);
		culler.cull(base);
		const nearEntry = culler.entryOf("near");

		const restyledA = { ...base.a, fill: "#ff0000" } as ObjectState;
		culler.cull(viewOf(base, { a: restyledA }));
		expect(culler.entryOf("near")?.bbox).toBe(nearEntry?.bbox);
		expect(culler.entryOf("near")?.sourceOwner).toBe(restyledA);
	});

	it("does not walk the document for a group refitted with the same children", () => {
		const { objects, readIds } = recordReads(base);
		const culler = createCuller(rootIds);
		culler.cull(objects);
		readIds.clear();

		culler.cull(viewOf(objects, { g: group("g", ["child"]) }));
		expect(readIds.has("far")).toBe(false);
	});
});

describe("a commit, which hands over a plain record", () => {
	const rootIds = ["a", "b", "d", "c", "g", "late"];
	const base: ObjectRecord = {
		a: rect("a", 100, 100),
		b: rect("b", 100, 500),
		d: rect("d", 600, 300),
		c: connector("c", "a", "d"),
		g: group("g", ["child"]),
		child: rect("child", 900, 700),
		spare: rect("spare", 900, 100),
	};
	const allIds = ["a", "b", "d", "c", "g", "child"];

	/** A culler that has taken in `base`, and a check that it has not walked the document since. */
	const startCuller = () => {
		const culler = createCuller(rootIds);
		expect(culler.cull(base)).toEqual(new Set(allIds));
		calls.boxedIds = [];
		const leaves = ["a", "b", "d", "c", "child"].map(culler.leafOf);
		const isWalkedAnew = () =>
			leaves.some((leaf) => leaf !== culler.leafOf(leaf?.id ?? ""));
		return { culler, isWalkedAnew };
	};

	it("re-boxes the one shape it replaced and its connector, keeping every other entry", () => {
		const { culler, isWalkedAnew } = startCuller();
		const keptEntries = ["b", "d", "child"].map(culler.entryOf);

		const movedA = rect("a", 5000, 100);
		expect(culler.cull({ ...base, a: movedA })).toEqual(
			new Set(["b", "d", "c", "g", "child"]),
		);
		expect(calls.boxedIds).toEqual(["a"]);
		expect(culler.entryOf("c")?.sourceOwner).toBe(movedA);
		["b", "d", "child"].forEach((id, i) => {
			expect(culler.entryOf(id)).toBe(keptEntries[i]);
		});
		expect(isWalkedAnew()).toBe(false);
	});

	it("re-anchoring a connector leaves it to follow its new owner in the next drag", () => {
		const { culler, isWalkedAnew } = startCuller();
		// A frame first, so the commit finds the owner lists already built.
		culler.cull(viewOf(base, { a: rect("a", 120, 100) }));
		const committed = { ...base, c: connector("c", "b", "d") };
		culler.cull(committed);
		expect(culler.entryOf("c")?.sourceOwner).toBe(base.b);

		const movedB = rect("b", 150, 500);
		culler.cull(viewOf(committed, { b: movedB }));
		expect(culler.entryOf("c")?.sourceOwner).toBe(movedB);
		expect(isWalkedAnew()).toBe(false);
	});

	it("moving a group's frame re-boxes the connector attached to the group", () => {
		const frame = { cx: 900, cy: 700, width: 50, height: 50 };
		const framedGroup = (cx: number) =>
			({
				...group("g", ["child"]),
				...frame,
				cx,
				rotation: 0,
				scaleX: 1,
				scaleY: 1,
			}) as ObjectState;
		const objects = {
			...base,
			g: framedGroup(900),
			c: connector("c", "a", "g"),
		};
		const culler = createCuller(rootIds);
		culler.cull(objects);
		const leaf = culler.leafOf("a");

		const g = framedGroup(800);
		culler.cull({ ...objects, g });
		expect(culler.entryOf("c")?.targetOwner).toBe(g);
		expect(culler.leafOf("a")).toBe(leaf);
	});

	it("moving an owner outside the tree re-boxes its connector", () => {
		const objects = { ...base, c: connector("c", "a", "spare") };
		const culler = createCuller(rootIds);
		culler.cull(objects);

		const spare = rect("spare", 700, 100);
		culler.cull({ ...objects, spare });
		expect(culler.entryOf("c")?.targetOwner).toBe(spare);
	});

	it("undoing to an earlier record brings back everything that differed at once", () => {
		const { culler, isWalkedAnew } = startCuller();
		const edited = {
			...base,
			a: rect("a", 5000, 100),
			d: rect("d", 5000, 300),
			child: rect("child", 5000, 700),
		};
		expect(culler.cull(edited)).toEqual(new Set(["b"]));

		expect(culler.cull(base)).toEqual(new Set(allIds));
		expect(culler.entryOf("c")?.sourceOwner).toBe(base.a);
		expect(isWalkedAnew()).toBe(false);
	});

	it("is taken the same way when it comes as a view of another base", () => {
		const { culler, isWalkedAnew } = startCuller();
		expect(culler.cull(viewOf({ ...base, b: rect("b", 5000, 500) }))).toEqual(
			new Set(allIds.filter((id) => id !== "b")),
		);
		expect(calls.boxedIds).toEqual(["b"]);
		expect(isWalkedAnew()).toBe(false);
	});

	it("deleting an object leaves it out, with entries kept for the rest", () => {
		const { culler } = startCuller();
		const childEntry = culler.entryOf("child");
		const { b: _b, ...withoutB } = base;
		expect(culler.cull(withoutB)).toEqual(
			new Set(allIds.filter((id) => id !== "b")),
		);
		expect(culler.entryOf("child")).toBe(childEntry);
	});

	it("adding a child to a group shows it", () => {
		const { culler } = startCuller();
		expect(culler.cull({ ...base, g: group("g", ["child", "spare"]) })).toEqual(
			new Set([...allIds, "spare"]),
		);
	});

	it("a state for a listed id that had none shows it", () => {
		const { culler } = startCuller();
		expect(culler.cull({ ...base, late: rect("late", 300, 300) })).toEqual(
			new Set([...allIds, "late"]),
		);
	});
});

describe("what makes a call walk the document anew", () => {
	const base: ObjectRecord = {
		r: rect("r", 100, 100),
		spare: rect("spare", 300, 100),
		child: rect("child", 500, 100),
		g: group("g", ["child"]),
	};
	const rootIds = ["r", "g"];

	/** A culler that has taken in `base`, or `objects` in its place. */
	const cullerAfter = (objects: ObjectRecord = base, ids = rootIds) => {
		const culler = createCuller(ids);
		culler.cull(objects);
		return culler;
	};

	it("other rootIds over the same objects", () => {
		expect(cullerAfter().cull(base, { rootIds: ["r", "spare", "g"] })).toEqual(
			new Set(["r", "spare", "g", "child"]),
		);
	});

	it("a group with other children in a plain record, read once rather than compared and then walked", () => {
		const culler = cullerAfter();
		const regrouped = recordReads({
			...base,
			g: group("g", ["child", "spare"]),
		});

		expect(culler.cull(regrouped.objects)).toEqual(
			new Set(["r", "g", "child", "spare"]),
		);
		expect(regrouped.reads.filter((id) => id === "r")).toEqual(["r"]);
	});

	it("a listed id getting a state in a plain record, read once rather than compared and then walked", () => {
		const culler = cullerAfter(base, ["r", "g", "late"]);
		const completed = recordReads({ ...base, late: rect("late", 300, 300) });

		expect(culler.cull(completed.objects)).toEqual(
			new Set(["r", "g", "child", "late"]),
		);
		expect(completed.reads.filter((id) => id === "r")).toEqual(["r"]);
	});

	it("other registries, which no entry survives", () => {
		const objects = { ...base, c: connector("c", "r", "child") };
		const culler = createCuller(["r", "g", "c"]);
		culler.cull(objects);
		const prevEntries = ["r", "child", "c"].map(culler.entryOf);

		culler.cull(objects, { registries: createTestRegistries() });
		["r", "child", "c"].forEach((id, i) => {
			expect(culler.entryOf(id)).toBeDefined();
			expect(culler.entryOf(id)).not.toBe(prevEntries[i]);
		});
	});

	it("an object gone from a plain record, and back in the next", () => {
		const culler = cullerAfter();
		const childEntry = culler.entryOf("child");

		const { r: _r, ...withoutR } = base;
		expect(culler.cull(withoutR)).toEqual(new Set(["g", "child"]));
		expect(culler.entryOf("child")).toBe(childEntry);
		expect(culler.cull({ ...base, r: rect("r", 5000, 100) })).toEqual(
			new Set(["g", "child"]),
		);
	});

	it("a group that gains or loses a child within a frame", () => {
		const culler = cullerAfter();
		expect(
			culler.cull(viewOf(base, { g: group("g", ["child", "spare"]) })),
		).toEqual(new Set(["r", "g", "child", "spare"]));
		expect(culler.cull(viewOf(base, { g: group("g", ["spare"]) }))).toEqual(
			new Set(["r", "g", "spare"]),
		);
	});

	it("a listed id without a state getting one within a frame, and losing it again", () => {
		const culler = cullerAfter(base, ["r", "late"]);
		expect(culler.cull(viewOf(base, { late: rect("late", 200, 200) }))).toEqual(
			new Set(["r", "late"]),
		);
		expect(culler.cull(viewOf(base))).toEqual(new Set(["r"]));
	});

	it("an object of another kind under the same id within a frame", () => {
		const culler = cullerAfter();
		expect(culler.cull(viewOf(base, { r: group("r", ["spare"]) }))).toEqual(
			new Set(["r", "spare", "g", "child"]),
		);
		// Back to a shape, and the other group to one.
		expect(culler.cull(viewOf(base, { g: rect("g", 700, 100) }))).toEqual(
			new Set(["r", "g"]),
		);
	});

	it("a shape turning into a connector within a frame, which then follows its owners", () => {
		const withConnector = { ...base, c: connector("c", "r", "spare") };
		const culler = createCuller(["r", "spare", "c"]);
		culler.cull(viewOf(withConnector, { c: rect("c", 200, 200) }));
		culler.cull(viewOf(withConnector));

		const movedR = rect("r", 150, 100);
		culler.cull(viewOf(withConnector, { r: movedR }));
		expect(culler.entryOf("c")?.sourceOwner).toBe(movedR);
	});
});

it("shows every group a shape is listed in", () => {
	const objects: ObjectRecord = {
		shared: rect("shared", 100, 100),
		first: group("first", ["shared"]),
		second: group("second", ["shared"]),
	};
	expect(createCuller(["first", "second"]).cull(objects)).toEqual(
		new Set(["shared", "first", "second"]),
	);
});

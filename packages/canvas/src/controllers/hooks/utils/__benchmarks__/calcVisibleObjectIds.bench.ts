import type { CanvasDoc } from "@jiscribe/doc";
import { bench, describe } from "vitest";

import type { MovePreview } from "../../../../rendering/layers/content/MovePreview";
import type { Viewport } from "../../../../rendering/Viewport";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { createCowObjects } from "../../../utils/cowObjects";
import { calcVisibleObjectIds } from "../calcVisibleObjectIds";
import { createVisibilityIndex } from "../visibilityIndex";

// --- test data builders ---

const registries = createTestRegistries();

type MovableState = ObjectState & { cx: number };

/**
 * About `objectCount` objects: rects on a grid, three in ten of them in groups
 * of ten, and connectors between neighbours, every other one orthogonal with
 * stored vertices. `movedId` is a rect at the root, held by connectors.
 */
function buildDiagram(objectCount: number): {
	objects: Record<string, ObjectState>;
	rootIds: string[];
	movedId: string;
} {
	const shapeCount = Math.round(objectCount * 0.62);
	const groupCount = Math.floor((shapeCount * 0.3) / 10);
	const groupedCount = groupCount * 10;
	const columns = Math.ceil(Math.sqrt(shapeCount));
	const shape = (i: number) => ({
		id: `shape${i}`,
		type: "rect",
		x: (i % columns) * 160,
		y: Math.floor(i / columns) * 120,
		width: 100,
		height: 60,
	});

	const root: unknown[] = [];
	for (let i = 0; i < groupCount; i++) {
		root.push({
			id: `group${i}`,
			type: "group",
			children: Array.from({ length: 10 }, (_, k) => shape(i * 10 + k)),
		});
	}
	for (let i = groupedCount; i < shapeCount; i++) {
		root.push(shape(i));
	}
	for (let i = 0; i < objectCount - shapeCount - groupCount; i++) {
		const source = shape((i * 2) % (shapeCount - 1));
		const target = shape(((i * 2) % (shapeCount - 1)) + 1);
		const isBent = i % 2 === 0;
		root.push({
			id: `connector${i}`,
			type: "connector",
			routing: isBent ? "orthogonal" : "straight",
			points: isBent
				? [
						{ x: source.x + 130, y: source.y + 30 },
						{ x: source.x + 130, y: target.y + 30 },
					]
				: [],
			source: { owner: { id: source.id }, anchor: { kind: "center" } },
			target: { owner: { id: target.id }, anchor: { kind: "center" } },
		});
	}
	const { objects, rootIds } = createInitialControllerState(
		{ version: 1, root } as unknown as CanvasDoc,
		registries,
	);
	return { objects, rootIds, movedId: `shape${groupedCount + 5}` };
}

const viewport: Viewport = {
	minX: 0,
	minY: 0,
	width: 1600,
	height: 900,
	zoom: 1,
};

/** How many frames each benchmark goes round, prepared outside the clock. */
const FRAME_COUNT = 60;
const FRAMES = Array.from({ length: FRAME_COUNT }, (_, i) => i + 1);

// --- benchmarks ---

describe("calcVisibleObjectIds, about 5000 objects", () => {
	const { objects, rootIds, movedId } = buildDiagram(5000);
	const movedBy = (dx: number): MovableState => {
		const start = objects[movedId] as MovableState;
		return { ...start, cx: start.cx + dx };
	};
	/** An index that has taken in the document, as a canvas's has after its first render. */
	const createWarmIndex = () => {
		const index = createVisibilityIndex();
		calcVisibleObjectIds({ index, registries, objects, rootIds, viewport });
		return index;
	};

	const panIndex = createWarmIndex();
	const pans = FRAMES.map((i) => ({ ...viewport, minX: i * 3 }));
	let panCount = 0;
	bench("pan frame: only the viewport changed", () => {
		calcVisibleObjectIds({
			index: panIndex,
			registries,
			objects,
			rootIds,
			viewport: pans[panCount++ % FRAME_COUNT],
		});
	});

	const dragIndex = createWarmIndex();
	const dragFrames = FRAMES.map((dx) => {
		const frameObjects = createCowObjects(objects);
		frameObjects[movedId] = movedBy(dx);
		const movePreview: MovePreview = {
			delta: { x: dx, y: 0 },
			translatedIds: new Set([movedId]),
			startObjects: objects,
		};
		return { objects: frameObjects, movePreview };
	});
	let dragCount = 0;
	bench("move-drag frame: a copy-on-write view moving one shape", () => {
		calcVisibleObjectIds({
			index: dragIndex,
			registries,
			rootIds,
			viewport,
			...dragFrames[dragCount++ % FRAME_COUNT],
		});
	});

	const commitIndex = createWarmIndex();
	const commits = FRAMES.map((dx) => ({ ...objects, [movedId]: movedBy(dx) }));
	let commitCount = 0;
	bench("commit: a plain record with one shape replaced", () => {
		calcVisibleObjectIds({
			index: commitIndex,
			registries,
			objects: commits[commitCount++ % FRAME_COUNT],
			rootIds,
			viewport,
		});
	});
});

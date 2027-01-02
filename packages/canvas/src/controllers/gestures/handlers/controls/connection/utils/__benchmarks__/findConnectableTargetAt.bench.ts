import { RectFeatures } from "@jiscribe/doc";
import type { ObjectType } from "@jiscribe/doc";
import type { BoundingBox } from "@jiscribe/geometry";
import { bench, describe } from "vitest";

import type { ObjectState } from "../../../../../../../states/objects/base/ObjectState";
import { listObjectBBoxEntries } from "../../../../../../utils/extent/listObjectBBoxEntries";
import { findConnectableTargetAt } from "../findConnectableTargetAt";

const SIZES = [1000, 5000, 20000];
const SHAPE_SIZE = 100;
const GRID_PITCH = 150;

const registries = {
	objectOutline: { get: () => undefined },
	objectAnchorRegion: { get: () => undefined },
	objectExtraConnectPoints: { get: () => undefined },
	objectGeometryKey: { get: () => undefined },
	objectMapper: {
		getFeatures: (type: ObjectType) =>
			type === "rect" ? RectFeatures : undefined,
	},
};

/** A square grid of `count` rects that do not touch, all at the root. */
function buildGrid(count: number) {
	const columnCount = Math.ceil(Math.sqrt(count));
	const objects: Record<string, ObjectState> = {};
	const bboxes: Record<string, BoundingBox> = {};
	const rootIds: string[] = [];
	for (let index = 0; index < count; index++) {
		const id = `obj${index}`;
		const left = (index % columnCount) * GRID_PITCH;
		const top = Math.floor(index / columnCount) * GRID_PITCH;
		objects[id] = {
			id,
			type: "rect",
			features: RectFeatures,
			cx: left + SHAPE_SIZE / 2,
			cy: top + SHAPE_SIZE / 2,
			width: SHAPE_SIZE,
			height: SHAPE_SIZE,
			rotation: 0,
			scaleX: 1,
			scaleY: 1,
		} as unknown as ObjectState;
		bboxes[id] = {
			left,
			top,
			right: left + SHAPE_SIZE,
			bottom: top + SHAPE_SIZE,
		};
		rootIds.push(id);
	}
	return { objects, bboxes, rootIds };
}

describe("findConnectableTargetAt: grid of rects, the pointer over one", () => {
	for (const size of SIZES) {
		const { objects, bboxes, rootIds } = buildGrid(size);
		const targetId = rootIds[Math.floor(size / 2)];
		const { left, top } = bboxes[targetId];
		const args = {
			point: { x: left + 10, y: top + 10 },
			bboxEntries: listObjectBBoxEntries(bboxes),
			objects,
			rootIds,
			registries,
		};
		if (findConnectableTargetAt(args)?.id !== targetId) {
			throw new Error(`expected the pointer to hit ${targetId}`);
		}
		bench(`${size} rects`, () => {
			findConnectableTargetAt(args);
		});
	}
});

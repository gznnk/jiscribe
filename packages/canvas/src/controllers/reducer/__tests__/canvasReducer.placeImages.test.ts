import type { CanvasDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { createTestState } from "./support/createTestState";
import { applyActions, command } from "./support/dispatch";
import { rectDoc } from "./support/fixtures";
import type { ImageState } from "../../../states/objects/primitives/image/ImageState";
import type { CanvasControllerState } from "../../CanvasTypes";
import { selectionOf } from "../../selection/__tests__/support/selectionOf";
import { textSlotPartSelection } from "../../selection/__tests__/support/textSlotPartSelection";
import type { Stencil } from "../../ui/objects/Stencil";
import type { PlaceImagesAction } from "../CanvasActions";

const oneRectDoc = {
	version: 1,
	root: [rectDoc("rect-1", 0, 0)],
} as unknown as CanvasDoc;

/** World x 0..1000, y 0..800. */
const viewport = { minX: 0, minY: 0, width: 1000, height: 800, zoom: 1 };

const placeImages = (
	images: PlaceImagesAction["images"],
	center = { x: 500, y: 400 },
): PlaceImagesAction => ({ type: "PLACE_IMAGES", images, center });

const smallImage = {
	src: "images/a.png",
	naturalSize: { width: 200, height: 100 },
};

/** The images on the canvas, bottom first. */
const readImages = (state: CanvasControllerState): ImageState[] =>
	state.rootIds
		.map((id) => state.objects[id])
		.filter((object): object is ImageState => object.type === "image");

const placeOne = (
	naturalSize: { width: number; height: number },
	overrides?: Partial<CanvasControllerState>,
): ImageState => {
	const placed = applyActions(
		createTestState(oneRectDoc, { viewport, ...overrides }),
		[placeImages([{ src: "a.png", naturalSize }])],
	);
	return readImages(placed)[0];
};

describe("PLACE_IMAGES", () => {
	it("puts the image on top, centered on the point, at its own size, and selects it", () => {
		const placed = applyActions(createTestState(oneRectDoc, { viewport }), [
			placeImages([smallImage]),
		]);

		const [image] = readImages(placed);
		expect(placed.rootIds).toEqual(["rect-1", image.id]);
		expect(image).toMatchObject({
			src: "images/a.png",
			cx: 500,
			cy: 400,
			width: 200,
			height: 100,
			lockAspectRatio: true,
		});
		expect(placed.selection.objectIds).toEqual([image.id]);
		expect(placed.multiSelectGroup).toBeNull();
	});

	it("scales one too large for the view down to 80% of it, proportions kept", () => {
		expect(placeOne({ width: 4000, height: 1000 })).toMatchObject({
			width: 800,
			height: 200,
		});
		expect(placeOne({ width: 1000, height: 6400 })).toMatchObject({
			width: 100,
			height: 640,
		});
	});

	it("measures the view in world units, zoom included", () => {
		expect(
			placeOne(
				{ width: 4000, height: 1000 },
				{ viewport: { ...viewport, zoom: 2 } },
			),
		).toMatchObject({ width: 400, height: 100 });
	});

	it("keeps an image's own size while the container is unmeasured", () => {
		expect(
			placeOne(
				{ width: 4000, height: 1000 },
				{ viewport: { ...viewport, width: 0, height: 0 } },
			),
		).toMatchObject({ width: 4000, height: 1000 });
	});

	it("gives an image without a size of its own a 200 square", () => {
		expect(placeOne({ width: 0, height: 0 })).toMatchObject({
			width: 200,
			height: 200,
		});
	});

	it("staggers several, in order, and selects them all as a group", () => {
		const placed = applyActions(createTestState(oneRectDoc, { viewport }), [
			placeImages([smallImage, { ...smallImage, src: "b.png" }]),
		]);

		const images = readImages(placed);
		expect(images.map(({ src, cx, cy }) => ({ src, cx, cy }))).toEqual([
			{ src: "images/a.png", cx: 500, cy: 400 },
			{ src: "b.png", cx: 520, cy: 420 },
		]);
		expect(placed.selection.objectIds).toEqual(images.map(({ id }) => id));
		expect(placed.multiSelectGroup).not.toBeNull();
	});

	it("is one undo entry, however many images it places", () => {
		const undone = applyActions(createTestState(oneRectDoc, { viewport }), [
			placeImages([smallImage, smallImage]),
			command("undo"),
		]);

		expect(undone.rootIds).toEqual(["rect-1"]);
		expect(undone.history.past).toHaveLength(0);
	});

	it("keeps what was typed in a text edit under way, and ends the edit", () => {
		const editing = createTestState(oneRectDoc, {
			viewport,
			selection: selectionOf(["rect-1"], textSlotPartSelection("body")),
			mode: { kind: "textEdit", draft: { text: "typed" } },
		});

		const placed = applyActions(editing, [placeImages([smallImage])]);

		expect(placed.objects["rect-1"]).toMatchObject({
			text: { body: { text: "typed" } },
		});
		expect(readImages(placed)).toHaveLength(1);
		expect(placed.mode.kind).toBe("normal");
	});

	it("places the path being drawn, under the image", () => {
		const drawing = createTestState(oneRectDoc, {
			viewport,
			mode: {
				kind: "draw",
				preset: { id: "polyline", objectType: "polyline" } as Stencil,
				path: {
					points: [
						{ x: 0, y: 0 },
						{ x: 100, y: 0 },
					],
					snapCandidates: { x: [], y: [] },
				},
			},
		});

		const placed = applyActions(drawing, [placeImages([smallImage])]);

		expect(placed.rootIds.map((id) => placed.objects[id].type)).toEqual([
			"rect",
			"polyline",
			"image",
		]);
		expect(placed.mode.kind).toBe("normal");
	});

	it("does nothing in preview", () => {
		const previewing = createTestState(oneRectDoc, {
			viewport,
			previewOwner: "host",
		});

		expect(applyActions(previewing, [placeImages([smallImage])])).toBe(
			previewing,
		);
	});
});

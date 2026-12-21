import type { CanvasDoc } from "../../canvas/CanvasDoc";
import type { ObjectDoc } from "../base/ObjectDoc";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";

/**
 * A frame holding a whole document of its own (the type `"canvas"`). No
 * `transform`: the frame is never turned or flipped (isUnturnableFrame).
 */
export const NestedCanvasFeatures = {
	type: "canvas",
	geometry: "rect",
	connectable: true,
	nestedDoc: true,
} as const satisfies ObjectFeatures;

/** Fields specific to a nested canvas. */
export type NestedCanvasExtraDoc = {
	/**
	 * The nested document, with everything a file's own document holds. Its
	 * objects' coordinates are in its own space, and its connectors attach only to
	 * its own objects. It may hold no `canvas` object at any depth.
	 */
	doc: CanvasDoc;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const NestedCanvasDocBrand: unique symbol;

export type NestedCanvasDoc = CreateObjectType<
	typeof NestedCanvasFeatures,
	typeof NestedCanvasDocBrand,
	NestedCanvasExtraDoc
>;

/** Doc fields a nested canvas carries beyond the ones its features imply (see ObjectDocDefinition.extraKeys). */
export const NESTED_CANVAS_EXTRA_KEYS = [
	"doc",
] as const satisfies readonly (keyof NestedCanvasDoc)[];

/**
 * Creation defaults: an empty nested document in a 320 × 200 frame. The factory
 * copies it per object, so the nested `root` is never shared.
 */
export const NESTED_CANVAS_DOC_DEFAULTS: Omit<NestedCanvasDoc, "id"> = {
	type: "canvas",
	x: 0,
	y: 0,
	width: 320,
	height: 200,
	doc: { version: 1, root: [] as ObjectDoc[] },
} as NestedCanvasDoc;

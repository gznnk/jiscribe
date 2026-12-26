import type { CanvasDoc } from "../../canvas/CanvasDoc";
import type { ObjectDoc } from "../base/ObjectDoc";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";

/**
 * A frame holding a whole document of its own (the type `"canvas"`). No
 * `transform`: the frame is never turned or flipped (isUnturnableFrame).
 */
export const EmbeddedCanvasFeatures = {
	type: "canvas",
	geometry: "rect",
	connectable: true,
	embeddedDoc: true,
} as const satisfies ObjectFeatures;

/** Fields specific to an embedded canvas. */
export type EmbeddedCanvasExtraDoc = {
	/**
	 * The embedded document, with everything a file's own document holds. Its
	 * objects' coordinates are in its own space, and its connectors attach only to
	 * its own objects. It may hold no `canvas` object at any depth.
	 */
	doc: CanvasDoc;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const EmbeddedCanvasDocBrand: unique symbol;

export type EmbeddedCanvasDoc = CreateObjectType<
	typeof EmbeddedCanvasFeatures,
	typeof EmbeddedCanvasDocBrand,
	EmbeddedCanvasExtraDoc
>;

/** Doc fields an embedded canvas carries beyond the ones its features imply (see ObjectDocDefinition.extraKeys). */
export const EMBEDDED_CANVAS_EXTRA_KEYS = [
	"doc",
] as const satisfies readonly (keyof EmbeddedCanvasDoc)[];

/**
 * Creation defaults: an empty embedded document in a 320 × 200 frame. The factory
 * copies it per object, so the embedded `root` is never shared.
 */
export const EMBEDDED_CANVAS_DOC_DEFAULTS: Omit<EmbeddedCanvasDoc, "id"> = {
	type: "canvas",
	x: 0,
	y: 0,
	width: 320,
	height: 200,
	doc: { version: 1, root: [] as ObjectDoc[] },
} as EmbeddedCanvasDoc;

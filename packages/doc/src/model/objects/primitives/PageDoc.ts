import type { ObjectDoc } from "../base/ObjectDoc";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";

/**
 * A page of text: a file whose `root` is this one object and nothing else is a
 * page document rather than a drawing, and no page may sit anywhere else
 * (checkStructure). It has no geometry, its blocks being stacked in the order
 * `children` lists them.
 */
export const PageFeatures = {
	type: "page",
	geometry: "none",
	connectable: false,
	children: true,
} as const satisfies ObjectFeatures;

/** Fields specific to a page. */
export type PageExtraDoc = {
	/** Whether the page's headings are drawn numbered (calcParagraphMarkers); omitted = false. */
	headingNumbers?: boolean;
	/**
	 * The page's blocks, top to bottom: paragraphs, and objects of types the
	 * definitions do not know, which are kept unread. Empty for a page nothing has
	 * been written on yet.
	 */
	children: ObjectDoc[];
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const PageDocBrand: unique symbol;

export type PageDoc = CreateObjectType<
	typeof PageFeatures,
	typeof PageDocBrand,
	PageExtraDoc
>;

/**
 * Doc fields page carries beyond the ones its features imply (see
 * ObjectDocDefinition.extraKeys), in the order a page is written in: after the
 * fields every object has (`OBJECT_COMMON_KEYS`), the blocks last.
 */
export const PAGE_EXTRA_KEYS = [
	"headingNumbers",
	"children",
] as const satisfies readonly (keyof PageDoc)[];

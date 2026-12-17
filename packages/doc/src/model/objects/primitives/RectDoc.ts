import { DEFAULT_FILL } from "../base/FillStyleDoc";
import { DEFAULT_STROKE_WIDTH } from "../base/StrokeStyleDoc";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { ObjectFeatures } from "../types/ObjectFeatures";
import { DEFAULT_FONT_FAMILY } from "../types/text/CanvasFontFamily";
import type { WithRequiredHeight } from "../types/WithRequiredHeight";
import { AUTO_COLOR } from "../utils/autoColor";

export const RectFeatures = {
	type: "rect",
	geometry: "rect",
	transform: true,
	stroke: true,
	fill: true,
	radius: true,
	text: "body",
	connectable: true,
} as const satisfies ObjectFeatures;

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const RectDocBrand: unique symbol;

export type RectDoc = CreateObjectType<
	typeof RectFeatures,
	typeof RectDocBrand
>;

export const RECT_DOC_DEFAULTS: WithRequiredHeight<Omit<RectDoc, "id">> = {
	type: "rect",
	x: 0,
	y: 0,
	width: 100,
	height: 100,
	fill: DEFAULT_FILL,
	stroke: AUTO_COLOR,
	strokeWidth: DEFAULT_STROKE_WIDTH,
	rx: 0,
	text: "",
	textAlign: "center",
	verticalAlign: "middle",
	fontColor: AUTO_COLOR,
	fontSize: 16,
	fontFamily: DEFAULT_FONT_FAMILY,
	fontWeight: "normal",
} as const as WithRequiredHeight<RectDoc>;

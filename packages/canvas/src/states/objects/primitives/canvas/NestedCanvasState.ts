import type { NestedCanvasExtraDoc, NestedCanvasFeatures } from "@jiscribe/doc";

import type { CreateObjectState } from "../../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const NestedCanvasStateBrand: unique symbol;

/** A nested canvas's frame, its document carried as the doc writes it. */
export type NestedCanvasState = CreateObjectState<
	typeof NestedCanvasFeatures,
	typeof NestedCanvasStateBrand,
	NestedCanvasExtraDoc
>;

import { FigureFeatures } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import type { Prettify } from "@jiscribe/utility-types";

import type { CreateObjectState } from "../../types/CreateObjectState";

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const FigureStateBrand: unique symbol;

/**
 * A region of a flow holding shapes placed freely inside it (FigureDoc). Its left,
 * top and width are the flow's to lay out (flowPlacementSettleStep), its height the
 * document's; what it holds is not laid out.
 *
 * The type declares `resize` only, so the state carries no turn: the canvas reads
 * it as unturned (readTransformedFrame). `minHeight` is the floor a resize holds
 * its height to (FIGURE_MIN_HEIGHT).
 */
export type FigureState = Prettify<
	CreateObjectState<
		typeof FigureFeatures,
		typeof FigureStateBrand,
		{
			/** Ids of the shapes placed in it; also their drawing order. May be empty. */
			childIds: string[];
		}
	>
>;

/**
 * Whether a state is a figure's. The one place the canvas tells a figure by its
 * type, as `isFigureDoc` is in the document layer.
 *
 * @param value - Any value; only `type` and a `childIds` array are read
 */
export const isFigureState = (value: unknown): value is FigureState =>
	typeof value === "object" &&
	value !== null &&
	"type" in value &&
	value.type === FigureFeatures.type &&
	"childIds" in value &&
	Array.isArray(value.childIds);

import { calcFigureDocBounds } from "@jiscribe/doc/definitions/builtin/figure/calcFigureDocBounds";
import type { FigureDoc } from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import {
	FIGURE_MIN_HEIGHT,
	FigureFeatures,
} from "@jiscribe/doc/model/objects/primitives/FigureDoc";
import { roundDocRect } from "@jiscribe/doc/rules/rounding/roundDocNumbers";
import { collectStyleKeys } from "@jiscribe/doc/rules/style/collectStyleKeys";
import { convertFrameToRect, convertRectToFrame } from "@jiscribe/geometry";

import type { FigureState } from "./FigureState";
import type {
	DocToStateMapper,
	StateToDocMapper,
} from "../../base/MapperTypes";
import { ObjectMapper } from "../../base/ObjectMapper";
import {
	mapTransformDocToState,
	mapTransformStateToDoc,
} from "../../base/TransformMapper";
import { rebrand } from "../../utils/rebrand";
import { pick } from "../../utils/stylePassthrough";

/** The style fields a figure holds, passed between doc and state as they are. */
const FIGURE_STYLE_KEYS = collectStyleKeys(FigureFeatures);

/** Converts FigureDoc to FigureState. The children are CanvasMapper's to map. */
export const figureToState: DocToStateMapper<FigureDoc, FigureState> = (
	doc,
) => {
	const record: Record<string, unknown> = doc;
	return rebrand<FigureState>({
		...ObjectMapper.toState(doc),
		...pick(record, FIGURE_STYLE_KEYS),
		...mapTransformDocToState(doc, FigureFeatures),
		...convertRectToFrame(calcFigureDocBounds(record)),
		type: FigureFeatures.type,
		minHeight: FIGURE_MIN_HEIGHT,
		childIds: [],
	});
};

/** Converts FigureState to FigureDoc. The children are CanvasMapper's to fill in. */
export const figureToDoc: StateToDocMapper<FigureState, FigureDoc> = (
	state,
) => {
	const record: Record<string, unknown> = state;
	return rebrand<FigureDoc>({
		...ObjectMapper.toDoc(state),
		...pick(record, FIGURE_STYLE_KEYS),
		...mapTransformStateToDoc(state, FigureFeatures),
		...roundDocRect(convertFrameToRect(state)),
		type: FigureFeatures.type,
		children: [],
	});
};

import type { ObjectDoc, TransformDoc, ObjectFeatures } from "@jiscribe/doc";
import {
	isOwnTopEdgeMovedOffBoxTop,
	readTransformFeatures,
	roundDocCoordinate,
	roundDocEllipse,
	roundDocRect,
	collectStyleKeys,
} from "@jiscribe/doc";
import type { Ellipse, Frame, Rect, Transform } from "@jiscribe/geometry";
import {
	calcFrameKeyPoint,
	convertEllipseToFrame,
	convertFrameToEllipse,
	convertFrameToRect,
	convertRectToFrame,
} from "@jiscribe/geometry";

import type { ObjectMapperType } from "./MapperTypes";
import { ObjectMapper } from "./ObjectMapper";
import type { ObjectState } from "./ObjectState";
import type { TextDocFields } from "./TextSlotsMapper";
import { mapTextDocToState, mapTextStateToDoc } from "./TextSlotsMapper";
import type { TextStyleState } from "./TextStyleState";
import {
	mapTransformDocToState,
	mapTransformStateToDoc,
} from "./TransformMapper";
import type { TransformState } from "./TransformState";
import { pick } from "../utils/stylePassthrough";

/**
 * Generates a Doc↔State mapper from `features` for Frame-family objects: the ones
 * whose State is a box with a transform that their Doc spells out as well, as a
 * rect or as an ellipse (geometry: "rect" | "ellipse").
 *
 * A `geometry: "point"` type is deliberately not one of them, and passing one
 * fails to compile. Its doc holds no box for a mapper to convert, so going
 * through here would mean handing out a placeholder frame and re-deriving it
 * immediately; such a type measures its content in its own `toState` instead
 * (`TextMapper`), which is also what keeps a state that never reaches the
 * derivation pass from reading as a shape with no extent.
 *
 * The transform is mapped by TransformMapper per flag of `features.transform`,
 * so a type without `turnAndFlip` gets no `rotation` / `scaleX` / `scaleY` in its
 * state and writes none back.
 *
 * The differences between Doc and State are the geometry, the transform, and the text
 * group (whose styling sits flat on a root-form Doc but inside each slot in the State).
 * Everything else (stroke / fill / radius / svgText …) shares the same names and types, so
 * this mapper converts only those three and passes the rest through by **explicitly picking
 * them via an allow-list**.
 *
 * The picked keys are the style groups enabled in `features` (`collectStyleKeys`) plus
 * shape-specific `extraKeys` (such as svg's svgText). Because it is an allow-list,
 * runtime-only fields like id/parentId/minWidth cannot structurally leak into the Doc.
 * Each key array is bound to its corresponding type via `AssertExhaustiveKeys`, so
 * missing a field when one is added becomes a compile error.
 *
 * `features` is tied to `TDoc` through the `type` discriminator, so a call whose Doc, State,
 * and descriptor do not all name the same object type fails to compile. It is a discriminator
 * check, not a structural one: the style groups are not compared, which holds in practice
 * because each object type has exactly one feature descriptor.
 *
 * The body is one of the two places exempt from the double-cast ban (see eslint.config.js).
 * TypeScript cannot check it: `TDoc` / `TState` are unresolved inside a generic body, so the
 * conditional types the real Doc / State are built from never reduce, and the assembled object —
 * part `pick()` result typed as `Record<string, unknown>` — cannot be proven to cover them.
 * The round-trip test over every registered type covers this from the runtime side instead.
 *
 * @param features - Feature descriptor of the type being mapped. Its `type` must match
 *   `TDoc["type"]`, and its `geometry` must be a Frame family one — "rect" or "ellipse"
 *   (see `createPolyMapper` for poly shapes, and `TextMapper` for a point one).
 * @param extraKeys - Shape-specific field names to pass through (non-style groups).
 */
export const createFrameMapper = <
	TDoc extends ObjectDoc,
	TState extends ObjectState & { type: TDoc["type"] },
>(
	features: ObjectFeatures & {
		type: TDoc["type"];
		geometry: "rect" | "ellipse";
	},
	extraKeys: readonly string[] = [],
): ObjectMapperType<TDoc, TState> => {
	const isEllipse = features.geometry === "ellipse";
	const passthroughKeys = [...collectStyleKeys(features), ...extraKeys];

	return {
		toState: (doc) => {
			// A rect doc stating no height is one whose height follows its text.
			//
			// `supportsAutoHeight` is the actual verdict, and it reads the type's
			// `autoHeight: false` denial, which a mapper cannot see. So
			// `geometry === "rect"` stands in for the whole test. It holds because the parser has already applied the real
			// verdict: `height` is required for every type it refuses
			// (validateGeometryFields), so an absent height cannot reach this line
			// unless the type genuinely derives one.
			//
			// The frame is built at height 0, centred on the shape's own top edge
			// where the doc's `x` / `y` anchor it (see getObjectBounds in
			// @jiscribe/doc), and the derivation pass grows it from there
			// (resizeAutoHeightStateToContent).
			const rect = doc as unknown as Rect;
			const autoHeight =
				features.geometry === "rect" && rect.height === undefined;
			const frame: Frame = isEllipse
				? convertEllipseToFrame(doc as unknown as Ellipse)
				: convertRectToFrame(autoHeight ? { ...rect, height: 0 } : rect);
			const transform = mapTransformDocToState(
				doc as unknown as TransformDoc,
				features,
			);
			return {
				...ObjectMapper.toState(doc),
				...pick(doc as unknown as Record<string, unknown>, passthroughKeys),
				...mapTextDocToState(features.text, doc as TextDocFields),
				...frame,
				...transform,
				...(autoHeight ? { autoHeight: true } : {}),
			} as unknown as TState;
		},

		toDoc: (state) => {
			// Rounded here, not at the State's cx / cy / width / height: the Doc's
			// geometry is derived from those, and both the halving and the transform
			// re-introduce a float tail even when the operands are already round
			// (roundDocNumbers).
			const frame = state as unknown as Frame;
			let geometry: Rect | Ellipse = isEllipse
				? roundDocEllipse(convertFrameToEllipse(frame))
				: roundDocRect(convertFrameToRect(frame));
			const turnState = readTransformFeatures(features).turnAndFlip
				? (state as unknown as Transform)
				: null;
			// The derived height is the text's answer, not the document's, so it goes
			// back out the way it came in: absent, with `x` / `y` anchoring the shape's
			// own top edge (see getObjectBounds in @jiscribe/doc). Unturned and not
			// flipped vertically, that is the box's top-left already written.
			if (features.geometry === "rect" && state.autoHeight === true) {
				delete (geometry as Partial<Rect>).height;
				if (turnState !== null && isOwnTopEdgeMovedOffBoxTop(turnState)) {
					const { rotation, scaleX, scaleY } = turnState;
					const topCenter = calcFrameKeyPoint(
						{ ...frame, rotation, scaleX, scaleY },
						"topCenter",
					);
					geometry = {
						...geometry,
						x: roundDocCoordinate(topCenter.x - frame.width / 2),
						y: roundDocCoordinate(topCenter.y),
					};
				}
			}
			const transform = mapTransformStateToDoc(
				state as unknown as Partial<TransformState>,
				features,
			);
			return {
				...ObjectMapper.toDoc(state),
				...pick(state as unknown as Record<string, unknown>, passthroughKeys),
				...mapTextStateToDoc(features.text, state as TextStyleState),
				...geometry,
				...transform,
			} as unknown as TDoc;
		},
	};
};

import { calcFlowLayout } from "@jiscribe/doc/rules/flow/calcFlowLayout";
import { isFittedToFlowWidth } from "@jiscribe/doc/rules/flow/flowPlacement";
import {
	isSameDocCoordinate,
	roundDocCoordinate,
	roundDocSize,
} from "@jiscribe/doc/rules/rounding/roundDocNumbers";
import {
	calcFrameCenterFromTopLeft,
	calcFrameKeyPoint,
	isTransformedFrame,
} from "@jiscribe/geometry";

import {
	copyObjectsRecord,
	createCowObjects,
	isCowObjects,
} from "./cowObjects";
import { moveObjectTree } from "./moveObjectTree";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isParentState } from "../../states/objects/base/ParentState";
import {
	type FigureState,
	isFigureState,
} from "../../states/objects/primitives/figure/FigureState";
import {
	calcWordFigureView,
	readWordFigureCanvas,
} from "../../states/objects/primitives/figure/wordFigurePack";
import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import {
	isFlowState,
	readFlowChildBox,
	readFlowStateFrame,
} from "../../states/objects/primitives/flow/FlowState";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import {
	calcWordDecorations,
	calcWordMarginTop,
	isSameWordDecoration,
	isWordMode,
	type WordDecoration,
} from "../word/wordLayout";

/** The registries laying a flow out reads: the moves and the text measurement. */
export type FlowLayoutRegistries = Pick<
	ICanvasRegistries,
	"objectBehavior" | "objectContentResizer"
>;

/**
 * A text child put into the shape a flow lays it out in — the block layout at the
 * inner width, unturned, its drawn top-left corner kept — and measured again; the
 * very state when it is in that shape already.
 */
const fitTextChild = (
	text: ObjectState,
	innerWidth: number,
	registries: FlowLayoutRegistries,
	decoration: WordDecoration | null = null,
): ObjectState => {
	// PROTOTYPE (word mode): an indented paragraph wraps in what the indent leaves.
	if (decoration !== null) {
		innerWidth -= decoration.wordIndent;
		if (!isSameWordDecoration(text, decoration)) {
			text = {
				...text,
				wordLabel: decoration.wordLabel,
				wordLabelX: decoration.wordLabelX,
				wordIndent: decoration.wordIndent,
				wordKind: decoration.wordKind,
			} as ObjectState;
			if (
				isTransformedFrame(text) &&
				"textLayout" in text &&
				text.textLayout === "block" &&
				text.width === innerWidth &&
				text.rotation === 0
			) {
				return text;
			}
		}
	}
	if (
		!isTransformedFrame(text) ||
		("textLayout" in text &&
			text.textLayout === "block" &&
			text.width === innerWidth &&
			text.rotation === 0)
	) {
		return text;
	}
	const topLeft = calcFrameKeyPoint(text, "topLeft");
	const unturned = { ...text, rotation: 0 };
	const fitted = {
		...unturned,
		textLayout: "block",
		width: innerWidth,
		...((center) => ({ cx: center.x, cy: center.y }))(
			calcFrameCenterFromTopLeft(
				topLeft,
				{ width: innerWidth, height: text.height },
				unturned,
			),
		),
	} as ObjectState;
	const resizeToContent = registries.objectContentResizer.get(fitted.type);
	return resizeToContent ? resizeToContent(fitted, {}) : fitted;
};

/**
 * A figure child given the flow's inner width, its left edge kept (a figure being
 * never turned) and what it holds left where it is; the very state when it has that
 * width already.
 */
const fitFigureChild = (
	figure: FigureState,
	innerWidth: number,
): FigureState =>
	figure.width === innerWidth
		? figure
		: {
				...figure,
				width: innerWidth,
				cx: figure.cx - figure.width / 2 + innerWidth / 2,
			};

/**
 * PROTOTYPE (word mode): a figure as tall as its drawing comes to on the page
 * (calcWordFigureView), its top kept; one still holding its shapes as children
 * keeps its own height until it is packed (packWordFigures).
 */
const fitWordFigureHeight = (figure: FigureState): FigureState => {
	if (figure.childIds.length > 0) {
		return figure;
	}
	const top = figure.cy - figure.height / 2;
	const { height } = calcWordFigureView(
		figure.cx - figure.width / 2,
		top,
		figure.width,
		readWordFigureCanvas(figure),
	);
	return figure.height === height
		? figure
		: { ...figure, height, cy: top + height / 2 };
};

/**
 * PROTOTYPE (word mode): the flow's stack with each child's own room above it
 * (calcWordMarginTop) and each paragraph pushed right by its indent.
 */
const calcWordFlowLayout = (
	frame: ReturnType<typeof readFlowStateFrame>,
	boxes: readonly ReturnType<typeof readFlowChildBox>[],
	children: readonly (ObjectState | undefined)[],
	decorations: readonly (WordDecoration | null)[],
): ReturnType<typeof calcFlowLayout> => {
	const innerLeft = frame.x + frame.padding;
	let stacked = 0;
	let previous: ObjectState | undefined;
	const childPositions = boxes.map((box, index) => {
		if (box === null) {
			return null;
		}
		stacked += calcWordMarginTop(children[index], previous);
		previous = children[index];
		const position = {
			x: innerLeft + (decorations[index]?.wordIndent ?? 0),
			y: frame.y + frame.padding + stacked,
		};
		stacked += box.height;
		return position;
	});
	return {
		childPositions,
		height: 2 * frame.padding + Math.max(stacked, 24),
	};
};

/**
 * Lays out one flow (see {@link layoutStateFlows}), putting into `writes` every
 * object that moves and the flow itself when its height does.
 */
const layoutFlow = (
	flow: FlowState,
	childSourceObjects: Readonly<Record<string, ObjectState>>,
	writes: Record<string, ObjectState>,
	registries: FlowLayoutRegistries,
): void => {
	const frame = readFlowStateFrame(flow);
	const innerWidth = frame.width - 2 * frame.padding;

	const wordMode = isWordMode();
	const decorations = wordMode
		? calcWordDecorations(
				flow.childIds.map((childId) => childSourceObjects[childId]),
			)
		: null;
	const children = flow.childIds.map((childId, childIndex) => {
		const source = childSourceObjects[childId];
		let child = source;
		if (source !== undefined && isFittedToFlowWidth(source)) {
			child = fitTextChild(
				source,
				innerWidth,
				registries,
				decorations?.[childIndex] ?? null,
			);
		} else if (isFigureState(source)) {
			child = fitFigureChild(source, innerWidth);
			if (wordMode) {
				child = fitWordFigureHeight(child as FigureState);
			}
		}
		if (child !== source) {
			writes[childId] = child;
		}
		return child;
	});
	const boxes = children.map(readFlowChildBox);
	const layout = wordMode
		? calcWordFlowLayout(frame, boxes, children, decorations ?? [])
		: calcFlowLayout(frame, boxes);

	children.forEach((child, index) => {
		const box = boxes[index];
		const target = layout.childPositions[index];
		if (
			child === undefined ||
			box === null ||
			target === null ||
			(isSameDocCoordinate(box.x, target.x) &&
				isSameDocCoordinate(box.y, target.y))
		) {
			return;
		}
		// By a distance on the grid, as layoutFlows moves a child, so the canvas
		// and the document layer land on the same numbers.
		const delta = {
			x: roundDocCoordinate(target.x - box.x),
			y: roundDocCoordinate(target.y - box.y),
		};
		if (writes[child.id] === child) {
			// A text or a figure just fitted, moved from the fitted state; what a
			// figure holds moves by the same delta, read from where it lies.
			const moveByDelta = registries.objectBehavior.getMoveByDelta(child.type);
			if (moveByDelta) {
				writes[child.id] = moveByDelta(child, delta);
			}
			if (isParentState(child)) {
				for (const memberId of child.childIds) {
					moveObjectTree(
						memberId,
						childSourceObjects,
						writes,
						delta,
						registries.objectBehavior,
					);
				}
			}
			return;
		}
		moveObjectTree(
			child.id,
			childSourceObjects,
			writes,
			delta,
			registries.objectBehavior,
		);
	});

	const height = roundDocSize(layout.height);
	if (flow.height !== height) {
		const stackedFlow: FlowState = {
			...flow,
			cy: frame.y + height / 2,
			height,
		};
		writes[flow.id] = stackedFlow;
	}
};

/**
 * Puts back from `childSourceObjects` whatever of the children's subtrees the
 * layout left unwritten but `objects` holds otherwise: laid out from where a drag
 * started, a child that needs no move this frame stands where the drag found it,
 * not where an earlier frame put it.
 */
const restoreUnwrittenSubtrees = (
	childIds: readonly string[],
	childSourceObjects: Readonly<Record<string, ObjectState>>,
	objects: Readonly<Record<string, ObjectState>>,
	writes: Record<string, ObjectState>,
): void => {
	for (const childId of childIds) {
		const source = childSourceObjects[childId];
		if (source === undefined) {
			continue;
		}
		if (!(childId in writes) && objects[childId] !== source) {
			writes[childId] = source;
		}
		if (isParentState(source)) {
			restoreUnwrittenSubtrees(
				source.childIds,
				childSourceObjects,
				objects,
				writes,
			);
		}
	}
};

/**
 * Lays out the named flows on the canvas's state, the counterpart of the document
 * layer's `layoutFlows` and by the same rule (calcFlowLayout): each text a flow
 * holds goes into the block layout at the inner width, unturned; each figure it
 * holds takes that width, keeping its height and what it holds where it lies; each
 * child is moved to the inner left edge, a figure with what it holds
 * (moveObjectTree), so the flow stacks them top to bottom; and the flow's height
 * becomes what the stack comes to. A child is measured by its frame. A child within
 * one coordinate step of its place stays, and each move is a distance on the grid a
 * document stores, so laying out a laid-out flow writes nothing.
 *
 * @param objects - The map holding the flows, which hold texts and figures alone; mutated only with `writeInPlace`
 * @param flowIds - The flows to lay out; an id naming no flow is skipped
 * @param childSourceObjects - Where each child, and what it holds, is read from: `objects` itself, or the objects a drag started from while a flow is being resized (flowPlacementSettleStep)
 * @param registries - The moves and the text measurement
 * @param options.writeInPlace - True when `objects` is a map the caller has just made and no one else holds, so the moves are written into it rather than into a copy (the draft placement, createFlowDraftPlacement); default false
 * @returns `objects` itself when nothing moved, or with `writeInPlace`; otherwise a new map holding the moved children and the new heights — a copy-on-write view when `objects` is one (createCowObjects), a plain copy otherwise
 */
export const layoutStateFlows = (
	objects: Record<string, ObjectState>,
	flowIds: Iterable<string>,
	childSourceObjects: Readonly<Record<string, ObjectState>>,
	registries: FlowLayoutRegistries,
	{ writeInPlace = false }: { writeInPlace?: boolean } = {},
): Record<string, ObjectState> => {
	let dstObjects: Record<string, ObjectState> | null = writeInPlace
		? objects
		: null;
	for (const flowId of flowIds) {
		const flow = objects[flowId];
		if (!isFlowState(flow)) {
			continue;
		}
		const writes: Record<string, ObjectState> = {};
		layoutFlow(flow, childSourceObjects, writes, registries);
		if (childSourceObjects !== objects) {
			restoreUnwrittenSubtrees(
				flow.childIds,
				childSourceObjects,
				objects,
				writes,
			);
		}
		for (const [id, written] of Object.entries(writes)) {
			if (written === objects[id]) {
				continue;
			}
			dstObjects ??= isCowObjects(objects)
				? createCowObjects(objects)
				: copyObjectsRecord(objects);
			dstObjects[id] = written;
		}
	}
	return dstObjects ?? objects;
};

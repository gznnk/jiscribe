import { calcFlowLayout } from "./calcFlowLayout";
import { isFigureDoc, isFittedToFlowWidth, isFlowDoc } from "./flowPlacement";
import { readFlowFrame } from "./readFlowFrame";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../../plugin/DocDefinitions";
import { calcObjectRotatedBounds } from "../geometry/calcObjectRotatedBounds";
import {
	isObjectPlaceOffGrid,
	roundObjectPlace,
	translateObject,
} from "../geometry/translateObject";
import {
	isSameDocCoordinate,
	roundDocCoordinate,
	roundDocSize,
} from "../rounding/roundDocNumbers";
import { holdsChildren } from "../tree/holdsChildren";
import { readChildren } from "../tree/readChildren";

/**
 * One child of a flow as it is being laid out: the document's own object until
 * something has to be written, then a copy the writes go to, so the document handed
 * in is never touched.
 */
type ChildDraft = { object: ObjectRecord; isCopy: boolean };

/** The draft's object, copied first if it is still the document's own. */
const ownDraft = (draft: ChildDraft): ObjectRecord => {
	if (!draft.isCopy) {
		draft.object = structuredClone(draft.object);
		draft.isCopy = true;
	}
	return draft.object;
};

/**
 * Put a text child into the shape a flow lays it out in: the block layout at the
 * inner width, unturned. A field already holding its value is left unwritten.
 */
const fitTextChild = (draft: ChildDraft, innerWidth: number): void => {
	const { object } = draft;
	if (
		object.textLayout === "block" &&
		object.width === innerWidth &&
		object.rotation === undefined
	) {
		return;
	}
	const text = ownDraft(draft);
	text.textLayout = "block";
	text.width = innerWidth;
	delete text.rotation;
};

/**
 * Give a figure child the flow's inner width, its top-left and what it holds left
 * where they are. A width already that one is left unwritten.
 */
const fitFigureChild = (draft: ChildDraft, innerWidth: number): void => {
	if (draft.object.width !== innerWidth) {
		ownDraft(draft).width = innerWidth;
	}
};

/**
 * Lay out one flow (see {@link layoutFlows}), returning the flow itself when nothing
 * changes and a copy holding the new children and height otherwise.
 */
const layoutFlow = (
	flow: ObjectRecord,
	definitions: DocDefinitions,
): ObjectRecord => {
	const frame = readFlowFrame(flow);
	const innerWidth = frame.width - 2 * frame.padding;
	const children = readChildren(flow, definitions);
	const drafts = children.map((object): ChildDraft => ({
		object,
		isCopy: false,
	}));
	const boxes = drafts.map((draft) => {
		if (definitions.has(draft.object.type)) {
			if (isFittedToFlowWidth(draft.object)) {
				fitTextChild(draft, innerWidth);
			} else if (isFigureDoc(draft.object)) {
				fitFigureChild(draft, innerWidth);
			}
		}
		if (isObjectPlaceOffGrid(draft.object, definitions)) {
			roundObjectPlace(ownDraft(draft), definitions);
		}
		return calcObjectRotatedBounds(draft.object, definitions);
	});
	const layout = calcFlowLayout(frame, boxes);
	drafts.forEach((draft, index) => {
		const box = boxes[index];
		const target = layout.childPositions[index];
		if (
			box === null ||
			target === null ||
			(isSameDocCoordinate(box.x, target.x) &&
				isSameDocCoordinate(box.y, target.y))
		) {
			return;
		}
		// By a distance on the grid, so what the child holds keeps its shape and
		// stays on the grid; the sum of two numbers on it can still carry a float's tail.
		const child = ownDraft(draft);
		translateObject(
			child,
			roundDocCoordinate(target.x - box.x),
			roundDocCoordinate(target.y - box.y),
			definitions,
		);
		roundObjectPlace(child, definitions);
	});

	const height = roundDocSize(layout.height);
	const isAnyChildWritten = drafts.some(({ isCopy }) => isCopy);
	if (!isAnyChildWritten && flow.height === height) {
		return flow;
	}
	return {
		...flow,
		children: isAnyChildWritten
			? drafts.map(({ object }) => object)
			: flow.children,
		height,
	};
};

/**
 * Lay out every flow in the document: each text a flow holds goes into the block
 * layout at the flow's inner width, unturned; each figure it holds takes that width,
 * keeping its height, what the figure holds staying where it is; each child is moved,
 * with what it holds,
 * so the flow stacks them top to bottom and keeps each one's x within its sides
 * (calcFlowLayout); and each flow's `height` becomes what that stack comes to. What
 * the document holds for those fields is read as where a child lies now and nothing
 * more, so a document whose children all sit at 0 lays out the same as one already laid
 * out. Places and the height are put on the grid a document stores, and a child within
 * one step of its place stays, so laying out a laid-out document changes nothing.
 *
 * Copy-on-write: the document handed in is never mutated. What changes is copied —
 * the root array, the flow, its `children` array and each child written to — and
 * everything else is shared with the input. Measures text, so the host must have
 * offered a text measurement first (in `@jiscribe/doc-tools`,
 * `offerNodeTextMeasurement()`) where a flow holds anything measured by its text, or
 * this throws.
 *
 * @param doc - A document the parser has accepted; read, never mutated. Only flows at the root are laid out, the one place a flow may sit
 * @param definitions - Type table the boxes, `features.children` and the text type are read from; a flow is laid out only where the table registers its type, and a child of a type the table does not know keeps its place and takes no room
 * @returns `doc` itself when every flow is laid out already or there is none; otherwise a new document sharing everything that did not change. The same input gives the same output, field order included
 */
export const layoutFlows = (
	doc: CanvasDoc,
	definitions: DocDefinitions,
): CanvasDoc => {
	let root: ObjectDoc[] | undefined;
	for (const [index, object] of doc.root.entries()) {
		const record = object as ObjectRecord;
		if (
			!isFlowDoc(record) ||
			!holdsChildren(definitions.get(record.type)?.features)
		) {
			continue;
		}
		const laidOut = layoutFlow(record, definitions);
		if (laidOut !== record) {
			root ??= [...doc.root];
			root[index] = laidOut;
		}
	}
	return root === undefined ? doc : { ...doc, root };
};

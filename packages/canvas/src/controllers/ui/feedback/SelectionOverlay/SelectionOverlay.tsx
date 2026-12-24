import { memo, useMemo } from "react";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { readTransformedFrame } from "../../../../states/objects/utils/readTransformedFrame";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { collectDescendantIds } from "../../../utils/tree/collectDescendantIds";
import {
	collectOutlinedPartRegions,
	readPartOwner,
} from "../../utils/collectOutlinedPartRegions";
import { ObjectPartOutline } from "../ObjectPartOutline";
import { Outline } from "../Outline";
import { SELECTION_OUTLINE_WIDTH } from "../utils/selectionOutline";

type SelectionOutlinesProps = {
	/**
	 * What the canvas is pointed at, `state.selection` as it stands: the reducer
	 * has already dropped a part that would draw a box around one no longer
	 * selected (reconcileSelection). A part with no box (collectOutlinedPartRegions)
	 * is not drawn here; a vertex has handles of its own (VertexControlsLayer)
	 */
	selection: CanvasSelection;
	objects: Record<string, ObjectState>;
	multiSelectGroup?: GroupState | null;
	/** Whether a text edit is open; a picked part's box is then outlined only, not tinted (ObjectPartOutline). */
	isTextEditing: boolean;
};

type SelectionOverlayProps = SelectionOutlinesProps & {
	/** The view's zoom (1 = 100%), which the outlines' stroke width is divided by. */
	zoom: number;
};

/**
 * One selected object's outline. Memoised on `obj`, so the frame a type the
 * reader copies gets is read again only when the object changes.
 */
const SelectedObjectOutlineComponent: React.FC<{ obj: ObjectState }> = ({
	obj,
}) => {
	const frame = readTransformedFrame(obj);
	return frame ? <Outline frame={frame} /> : null;
};

const SelectedObjectOutline = memo(SelectedObjectOutlineComponent);

/**
 * Renders selection outlines for all selected objects and their descendants.
 * For multiple selection, also renders an outline for the multiSelectGroup bounding box.
 * Groups now have cached bounding frames, so no calculation is needed.
 * While parts of an object are selected, their boxes are drawn alone: the object's
 * outline just outside them would double a box that fills the object (a body slot).
 * Which parts get a box, and which box, is collectOutlinedPartRegions' answer; a
 * part with no box keeps the object outlines.
 */
const SelectionOutlinesComponent: React.FC<SelectionOutlinesProps> = ({
	selection,
	objects,
	multiSelectGroup,
	isTextEditing,
}) => {
	const { objectPartKind } = useCanvasRegistries();

	const { objectIds: selectedIds } = selection;
	// The picked parts' owner read once per owner reference, so a part placed by
	// its owner's transform keeps that transform's identity across renders.
	const partOwnerObject = readPartOwner(objects, selection);
	const partOwner = useMemo(
		() =>
			partOwnerObject
				? {
						object: partOwnerObject,
						transform: readTransformedFrame(partOwnerObject),
					}
				: undefined,
		[partOwnerObject],
	);

	// Collect selected IDs plus all descendants (deduped)
	const uniqueIds = new Set(selectedIds);
	for (const id of selectedIds) {
		for (const desc of collectDescendantIds(id, objects)) {
			uniqueIds.add(desc);
		}
	}

	const outlinedParts = collectOutlinedPartRegions(
		objects,
		objectPartKind,
		selection,
		partOwner,
	);
	const drawsObjectOutlines = outlinedParts.length === 0;
	const multiSelectFrame = multiSelectGroup
		? readTransformedFrame(multiSelectGroup)
		: null;

	return (
		<>
			{drawsObjectOutlines &&
				Array.from(uniqueIds).map((id) => {
					const obj = objects[id];
					return obj ? <SelectedObjectOutline key={id} obj={obj} /> : null;
				})}
			{/* For multiple selection, show bounding box outline of the virtual group */}
			{drawsObjectOutlines && selectedIds.length > 1 && multiSelectFrame && (
				<Outline key="multi-select-group" frame={multiSelectFrame} />
			)}
			{outlinedParts.map(({ partId, region, transform }) => (
				<ObjectPartOutline
					key={partId}
					region={region}
					transform={transform}
					filled={!isTextEditing}
				/>
			))}
		</>
	);
};

const SelectionOutlines = memo(SelectionOutlinesComponent);

/**
 * The selection outlines' layer, stating the stroke width they all inherit:
 * SELECTION_OUTLINE_WIDTH on screen at any zoom. Apart from the outlines
 * themselves so that a zoom step rewrites this one attribute and re-renders
 * none of them.
 */
const SelectionOverlayComponent: React.FC<SelectionOverlayProps> = ({
	zoom,
	...outlinesProps
}) => {
	if (outlinesProps.selection.objectIds.length === 0) {
		return null;
	}

	return (
		<g
			data-layer="selection-overlay"
			strokeWidth={SELECTION_OUTLINE_WIDTH / zoom}
		>
			<SelectionOutlines {...outlinesProps} />
		</g>
	);
};

export const SelectionOverlay = memo(SelectionOverlayComponent);

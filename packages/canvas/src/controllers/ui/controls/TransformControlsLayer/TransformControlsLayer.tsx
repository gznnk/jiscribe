import { isTransformedFrame } from "@jiscribe/geometry";
import { memo } from "react";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { isGroupState } from "../../../../states/objects/primitives/group/GroupState";
import { isTextState } from "../../../../states/objects/primitives/text/TextState";
import { findParentFlow } from "../../../../states/utils/containerState";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { includesUnturnableInFlow } from "../../../utils/flowSelectionRules";
import { collectOutlinedPartRegions } from "../../utils/collectOutlinedPartRegions";
import type { SelectionDragKind } from "../../utils/readSelectionDragKind";
import type { ObjectTransformHandles } from "../ObjectTransformHandlesRegistry";
import { resolveTransformHandles } from "../ObjectTransformHandlesRegistry";
import { TransformControls } from "../TransformControls";

type TransformControlsLayerProps = {
	/**
	 * What the canvas is pointed at, `state.selection` as it stands: the reducer
	 * has already dropped a part no longer selectable (reconcileSelection), so a
	 * stale part cannot keep the handles hidden
	 */
	selection: CanvasSelection;
	objects: Record<string, ObjectState>;
	multiSelectGroup?: GroupState | null;
	zoom?: number;
	/** Whether a text edit is open (`mode.kind === "textEdit"`) */
	isTextEditing: boolean;
	/** The drag changing the selection's geometry (readSelectionDragKind); null for none or any other drag */
	selectionDragKind: SelectionDragKind | null;
};

/**
 * The handles of a text a flow stacks: none that resize it, the flow wrapping it
 * at its inner width. It still turns, a turned child being stacked by its box.
 */
const FLOW_TEXT_TRANSFORM_HANDLES: ObjectTransformHandles = { resize: false };

/**
 * The handles of a group a flow stacks, and of a multi-selection holding a flow
 * or such a group: no rotation knob, a flow stacking only upright groups and
 * never turning itself (includesUnturnableInFlow).
 */
const UNTURNABLE_TRANSFORM_HANDLES: ObjectTransformHandles = { rotate: false };

/**
 * The handles a single selection gets: its type's declaration, narrowed for an
 * object a flow stacks.
 */
const resolveObjectHandles = (
	object: ObjectState,
	objects: Record<string, ObjectState>,
	declared: ObjectTransformHandles | undefined,
): ObjectTransformHandles | undefined => {
	if (findParentFlow(objects, object) === undefined) {
		return declared;
	}
	if (isTextState(object)) {
		return FLOW_TEXT_TRANSFORM_HANDLES;
	}
	return isGroupState(object) ? UNTURNABLE_TRANSFORM_HANDLES : declared;
};

/**
 * Renders TransformControls for objects with transform properties (Frame-based objects).
 * For single selection: shows the handles the object's type declares for that very
 * object, provided it has transform properties.
 * For multiple selections: shows controls for the multiSelectGroup.
 * A flow narrows them for what it stacks (resolveObjectHandles), and a
 * multi-selection holding a flow or a group it stacks loses the rotation knob.
 */
const TransformControlsLayerComponent: React.FC<
	TransformControlsLayerProps
> = ({
	selection,
	objects,
	multiSelectGroup,
	zoom = 1,
	isTextEditing,
	selectionDragKind,
}) => {
	const registries = useCanvasRegistries();

	// Do not render controls while text editing
	if (isTextEditing) {
		return null;
	}

	// Hidden while an outlined part is selected: resizing and rotating still act on
	// the whole object, so handles on its frame would compete with that part's box
	// for the eye. A kind drawing no box leaves nothing to compete with
	// (collectOutlinedPartRegions).
	if (
		collectOutlinedPartRegions(objects, registries.objectPartKind, selection)
			.length > 0
	) {
		return null;
	}

	// Hidden while the selection is moved: the frame would only trail the shapes it
	// belongs to. A transform drag keeps it — the handle being dragged is part of it.
	if (selectionDragKind === "move") {
		return null;
	}

	const selectedIds = selection.objectIds;

	// No selection, or multiple selection: do not render controls
	if (selectedIds.length === 0) {
		return null;
	}

	// Single selection: render TransformControls if the object has transform properties
	if (selectedIds.length === 1) {
		const selectedId = selectedIds[0];
		const selectedObject = objects[selectedId];

		if (!selectedObject) {
			return null;
		}

		// Check if the object has transform properties (Frame with rotation, scaleX, scaleY)
		if (!isTransformedFrame(selectedObject)) {
			return null;
		}

		const handles = resolveObjectHandles(
			selectedObject,
			objects,
			registries.objectTransformHandles.resolve(selectedObject),
		);
		const { resize, rotate } = resolveTransformHandles(handles);
		if (!resize && !rotate) {
			return null;
		}

		return (
			<TransformControls frame={selectedObject} zoom={zoom} handles={handles} />
		);
	}

	// A mixed selection has no single declaration to follow, so the group frame keeps
	// every handle; the per-type declaration applies to single selections only.
	if (multiSelectGroup) {
		return (
			<TransformControls
				frame={multiSelectGroup}
				zoom={zoom}
				handles={
					includesUnturnableInFlow(selectedIds, objects)
						? UNTURNABLE_TRANSFORM_HANDLES
						: undefined
				}
			/>
		);
	}

	return null;
};

export const TransformControlsLayer = memo(TransformControlsLayerComponent);

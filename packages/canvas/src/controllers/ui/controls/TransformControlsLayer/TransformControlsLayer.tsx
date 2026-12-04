import { readTransformedFrame } from "@jiscribe/doc/rules/geometry/readTransformedFrame";
import { memo, useMemo } from "react";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { readAllowedSelectionTransforms } from "../../../utils/readAllowedSelectionTransforms";
import { readSelectionFreedom } from "../../../utils/readSelectionFreedom";
import { collectOutlinedPartRegions } from "../../utils/collectOutlinedPartRegions";
import type { SelectionDragKind } from "../../utils/readSelectionDragKind";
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
 * Renders TransformControls for objects with transform properties (Frame-based objects).
 * For single selection: shows the resize handles the object's type declares for that
 * very object (none for a frame type declaring no `resize`,
 * ObjectTransformHandlesRegistry.resolve), provided it has transform properties.
 * For multiple selections: shows controls for the multiSelectGroup.
 * In both, the rotation knob is drawn only for a selection that may be turned
 * (readAllowedSelectionTransforms).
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
	const selectedIds = selection.objectIds;
	const selectedObject =
		selectedIds.length === 1 ? objects[selectedIds[0]] : undefined;
	// Kept per object reference, so TransformControls' memo holds across renders
	// for a type without turnAndFlip, which the reader copies. A frame of such a
	// type is drawn around as unturned.
	const selectedFrame = useMemo(
		() => (selectedObject ? readTransformedFrame(selectedObject) : null),
		[selectedObject],
	);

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

	// No selection, or multiple selection: do not render controls
	if (selectedIds.length === 0) {
		return null;
	}

	// A selection its parent places and sizes (a text in a flow), or one holding a
	// flow's child among other objects, takes no transform at all
	// (readSelectionFreedom); a lone child that may be resized and turned keeps the
	// handles its type declares.
	const freedom = readSelectionFreedom(selectedIds, objects);
	if (!freedom.resize && !freedom.rotate) {
		return null;
	}

	// Single selection: render TransformControls if the object has transform properties
	if (selectedIds.length === 1) {
		if (!selectedObject || !selectedFrame) {
			return null;
		}

		const handles = registries.objectTransformHandles.resolve(selectedObject);
		const { resize } = resolveTransformHandles(handles);
		// Read only once the frame is to be drawn, past every early return above
		// (a text edit or a move drag, say).
		const { turnAndFlip: rotatable } = readAllowedSelectionTransforms(
			objects,
			selectedIds,
		);
		if (!resize && !rotatable) {
			return null;
		}

		return (
			<TransformControls
				frame={selectedFrame}
				zoom={zoom}
				handles={handles}
				rotatable={rotatable}
			/>
		);
	}

	// A mixed selection has no single declaration to follow, so the group frame keeps
	// every resize handle; the per-type declaration applies to single selections only.
	if (multiSelectGroup) {
		return (
			<TransformControls
				frame={multiSelectGroup}
				zoom={zoom}
				rotatable={
					readAllowedSelectionTransforms(objects, selectedIds).turnAndFlip
				}
			/>
		);
	}

	return null;
};

export const TransformControlsLayer = memo(TransformControlsLayerComponent);

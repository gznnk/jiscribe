import type { TransformedFrame } from "@jiscribe/geometry";
import { memo, useMemo, useRef } from "react";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { isPolyGeometryState } from "../../../../states/objects/utils/isPolyGeometryState";
import { readTransformedFrame } from "../../../../states/objects/utils/readTransformedFrame";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
import { readCachedPolyFrame } from "../../../utils/extent/readCachedPolyFrame";
import {
	readAllowedSelectionTransforms,
	type AllowedSelectionTransforms,
} from "../../../utils/readAllowedSelectionTransforms";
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
	/** `state.selectionPolyRotation`: the angle a sole selected polygon or polyline is framed at */
	selectionPolyRotation: CanvasControllerState["selectionPolyRotation"];
	/**
	 * Whether a vertex, a midpoint or a vertex's curve handle is being dragged,
	 * or handles are being pulled out of a vertex (`drag.kind === "vertex"`)
	 */
	isVertexDragging: boolean;
	/**
	 * During a transform drag, the answer read at its start
	 * (`drag.startSnapshot.allowedSelectionTransforms`), which the drag cannot
	 * change; null outside one, the layer then reading the selection itself
	 */
	transformDragAllowedSelectionTransforms: AllowedSelectionTransforms | null;
};

/** What readAllowedSelectionTransforms last answered for the selection, and the objects it read. */
type HeldRotatable = {
	objects: Record<string, ObjectState>;
	selectedIds: readonly string[];
	rotatable: boolean;
};

/**
 * Renders TransformControls for objects with transform properties (Frame-based objects).
 * For single selection: shows the resize handles the object's type declares for that
 * very object (ObjectTransformHandlesRegistry.resolve), provided it has transform
 * properties or is a shape of the poly geometry (isPolyGeometryState). The latter is framed by
 * its outline, at the angle its rotation knob left (readCachedPolyFrame), and shows
 * nothing while one of its vertices is dragged.
 * For multiple selections: shows controls for the multiSelectGroup.
 * In both, the rotation knob is drawn only for a selection that may be turned
 * (readAllowedSelectionTransforms), read only once the frame is to be drawn: taken
 * from the transform drag's start while one is open, else read once per objects
 * and selection, so a re-render for a zoom alone reads nothing.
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
	selectionPolyRotation,
	isVertexDragging,
	transformDragAllowedSelectionTransforms,
}) => {
	const registries = useCanvasRegistries();
	const selectedIds = selection.objectIds;
	const heldRotatableRef = useRef<HeldRotatable | null>(null);
	const readRotatable = (): boolean => {
		if (transformDragAllowedSelectionTransforms !== null) {
			return transformDragAllowedSelectionTransforms.turnAndFlip;
		}
		const held = heldRotatableRef.current;
		if (
			held !== null &&
			held.objects === objects &&
			held.selectedIds === selectedIds
		) {
			return held.rotatable;
		}
		const rotatable = readAllowedSelectionTransforms(
			objects,
			selectedIds,
		).turnAndFlip;
		heldRotatableRef.current = { objects, selectedIds, rotatable };
		return rotatable;
	};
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

	// Single selection: render TransformControls on the object's frame, or on the frame of a poly's outline
	if (selectedIds.length === 1) {
		const selectedId = selectedIds[0];
		if (!selectedObject) {
			return null;
		}

		let frame: TransformedFrame;
		if (selectedFrame) {
			frame = selectedFrame;
		} else if (isPolyGeometryState(selectedObject)) {
			// Its frame changes on every frame of a vertex drag, so the knob
			// would jump around.
			if (isVertexDragging) {
				return null;
			}
			// `?.`: absent from a state built without it (a test fixture), read as null.
			const polyRotation =
				selectionPolyRotation?.objectId === selectedId
					? selectionPolyRotation.rotation
					: 0;
			// Same reference for the same points and angle, which TransformControls
			// is memoized on
			const polyFrame = readCachedPolyFrame(selectedObject, polyRotation);
			if (!polyFrame) {
				return null;
			}
			frame = polyFrame;
		} else {
			return null;
		}

		const handles = registries.objectTransformHandles.resolve(selectedObject);
		const { resize } = resolveTransformHandles(handles);
		// Read only once the frame is to be drawn, past every early return above
		// (a text edit or a move drag, say).
		const rotatable = readRotatable();
		if (!resize && !rotatable) {
			return null;
		}

		return (
			<TransformControls
				frame={frame}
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
				rotatable={readRotatable()}
			/>
		);
	}

	return null;
};

export const TransformControlsLayer = memo(TransformControlsLayerComponent);

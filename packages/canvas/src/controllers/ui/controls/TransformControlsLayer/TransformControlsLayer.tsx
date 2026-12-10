import { isPoly } from "@jiscribe/doc";
import {
	convertPointsToTransformedFrame,
	isTransformedFrame,
} from "@jiscribe/geometry";
import type { TransformedFrame } from "@jiscribe/geometry";
import { memo, useMemo } from "react";

import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { GroupState } from "../../../../states/objects/primitives/group/GroupState";
import { readPolyBoundsPoints } from "../../../../states/utils/readPolyBoundsPoints";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { CanvasSelection } from "../../../selection/CanvasSelection";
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
	/**
	 * `drag.pointsFrame` while a transform drag carries one (a single polygon or
	 * polyline being rotated), otherwise null
	 */
	rotatingPointsFrame: TransformedFrame | null;
	/**
	 * Whether a vertex, a midpoint or a vertex's curve handle is being dragged,
	 * or handles are being pulled out of a vertex (`drag.kind === "vertex"`)
	 */
	isVertexDragging: boolean;
};

/**
 * Renders TransformControls for objects with transform properties (Frame-based objects).
 * For single selection: shows the handles the object's type declares for that very
 * object, provided it has transform properties or is a poly other than a
 * connector. The latter is framed by its outline's bounding box
 * (readPolyBoundsPoints), or by the turned frame while it is being rotated,
 * and shows nothing while one of its vertices is dragged.
 * For multiple selections: shows controls for the multiSelectGroup.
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
	rotatingPointsFrame,
	isVertexDragging,
}) => {
	const registries = useCanvasRegistries();

	const singleSelectedObject =
		selection.objectIds.length === 1
			? objects[selection.objectIds[0]]
			: undefined;
	const polyPoints =
		singleSelectedObject &&
		!isTransformedFrame(singleSelectedObject) &&
		isPoly(singleSelectedObject) &&
		singleSelectedObject.type !== "connector"
			? readPolyBoundsPoints(singleSelectedObject)
			: null;
	// Same reference while the points are (readPolyBoundsPoints keeps a curved
	// outline per points array), since TransformControls is memoized on it
	const pointsFrame = useMemo(
		() =>
			polyPoints ? convertPointsToTransformedFrame([...polyPoints]) : null,
		[polyPoints],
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

	const selectedIds = selection.objectIds;

	// No selection, or multiple selection: do not render controls
	if (selectedIds.length === 0) {
		return null;
	}

	// Single selection: render TransformControls on the object's frame, or on a poly's outline bounding box
	if (selectedIds.length === 1) {
		const selectedId = selectedIds[0];
		const selectedObject = objects[selectedId];

		if (!selectedObject) {
			return null;
		}

		let frame: TransformedFrame;
		// Check if the object has transform properties (Frame with rotation, scaleX, scaleY)
		if (isTransformedFrame(selectedObject)) {
			frame = selectedObject;
		} else if (polyPoints) {
			// Its bounding box changes on every frame of a vertex drag, so the knob
			// would jump around.
			if (isVertexDragging) {
				return null;
			}
			const polyFrame = rotatingPointsFrame ?? pointsFrame;
			if (!polyFrame) {
				return null;
			}
			frame = polyFrame;
		} else {
			return null;
		}

		const handles = registries.objectTransformHandles.resolve(selectedObject);
		const { resize, rotate } = resolveTransformHandles(handles);
		if (!resize && !rotate) {
			return null;
		}

		return <TransformControls frame={frame} zoom={zoom} handles={handles} />;
	}

	// A mixed selection has no single declaration to follow, so the group frame keeps
	// every handle; the per-type declaration applies to single selections only.
	if (multiSelectGroup) {
		return <TransformControls frame={multiSelectGroup} zoom={zoom} />;
	}

	return null;
};

export const TransformControlsLayer = memo(TransformControlsLayerComponent);

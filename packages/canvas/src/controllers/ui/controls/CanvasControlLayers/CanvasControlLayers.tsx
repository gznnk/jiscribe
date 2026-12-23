import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { readDrawPath } from "../../../utils/uiState/readDrawPath";
import { AxisLockGuide } from "../../feedback/AxisLockGuide";
import { DragGhost } from "../../feedback/DragGhost";
import { DrawingPreviewOverlay } from "../../feedback/DrawingPreviewOverlay";
import { DropFrameOutline } from "../../feedback/DropFrameOutline";
import { MarqueeRect } from "../../feedback/MarqueeRect";
import { PendingConnectorOverlay } from "../../feedback/PendingConnectorOverlay";
import { SelectionOverlay } from "../../feedback/SelectionOverlay";
import { SnapGuides } from "../../feedback/SnapGuides";
import { readSelectionDragKind } from "../../utils/readSelectionDragKind";
import { ConnectionAnchorsLayer } from "../ConnectionAnchorsLayer";
import { ConnectorControlsLayer } from "../ConnectorControlsLayer";
import { SelectionControlsLayer } from "../SelectionControlsLayer";
import { TransformControlsLayer } from "../TransformControlsLayer";
import { VertexControlsLayer } from "../VertexControlsLayer";

type CanvasControlLayersProps = {
	canvasState: CanvasControllerState;
	/** The draft-grafted objects (see useTextEditSession); only the selection outline reads them. */
	draftObjects: Record<string, ObjectState>;
};

/**
 * The controls and feedback drawn above the objects inside the canvas SVG, in
 * press and paint order: later siblings sit on top. Returns a fragment so no
 * wrapping element enters the SVG.
 *
 * Not memoized: `canvasState` changes on nearly every dispatch. Each layer is
 * memoized and handed the same field references as before, which is what holds.
 */
export const CanvasControlLayers = ({
	canvasState,
	draftObjects,
}: CanvasControlLayersProps) => {
	const {
		selection,
		objects,
		multiSelectGroup,
		selectionPolyRotation,
		mode,
		drag,
	} = canvasState;
	const zoom = canvasState.viewport.zoom;
	const isTextEditing = mode.kind === "textEdit";
	const selectionDragKind = readSelectionDragKind(drag);
	const connectorDraft = drag?.kind === "connector" ? drag.draft : null;
	const isVertexDragging = drag?.kind === "vertex";
	const dropFrame =
		drag?.kind === "move"
			? drag.dropFrames?.find(({ frameId }) => frameId === drag.dropFrameId)
			: undefined;
	const drawPath = readDrawPath(canvasState);
	const pathPreview = drawPath === null ? null : canvasState.pathPreview;
	const selectionControlsProps = {
		selection,
		objects,
		zoom,
		isTextEditing,
		selectionDragKind,
	};

	return (
		<>
			<PendingConnectorOverlay
				connectorDraft={connectorDraft}
				objects={objects}
			/>
			<SelectionControlsLayer
				layer="belowOutline"
				{...selectionControlsProps}
			/>
			<SelectionOverlay
				selection={selection}
				objects={draftObjects}
				multiSelectGroup={multiSelectGroup}
				isTextEditing={isTextEditing}
				zoom={zoom}
			/>
			<SelectionControlsLayer
				layer="belowHandles"
				{...selectionControlsProps}
			/>
			<ConnectorControlsLayer
				selection={selection}
				objects={objects}
				zoom={zoom}
			/>
			<TransformControlsLayer
				selection={selection}
				objects={objects}
				multiSelectGroup={multiSelectGroup}
				zoom={zoom}
				isTextEditing={isTextEditing}
				selectionDragKind={selectionDragKind}
				selectionPolyRotation={selectionPolyRotation}
				isVertexDragging={isVertexDragging}
				transformDragAllowedSelectionTransforms={
					drag?.kind === "transform"
						? drag.startSnapshot.allowedSelectionTransforms
						: null
				}
			/>
			<ConnectionAnchorsLayer
				selectedIds={selection.objectIds}
				objects={objects}
				zoom={zoom}
				connectorDraft={connectorDraft}
				isTextEditing={isTextEditing}
				selectionDragKind={selectionDragKind}
			/>
			<VertexControlsLayer
				selection={selection}
				objects={objects}
				zoom={zoom}
				selectionDragKind={selectionDragKind}
			/>
			<SelectionControlsLayer
				layer="aboveHandles"
				{...selectionControlsProps}
			/>
			<DragGhost stencilDrag={drag?.kind === "stencil" ? drag : null} />
			<DrawingPreviewOverlay
				preset={mode.kind === "draw" ? mode.preset : null}
				rect={drag?.kind === "draw" ? drag.rect : null}
				path={drawPath}
				pathPreview={pathPreview}
				zoom={zoom}
			/>
			<MarqueeRect
				rect={drag?.kind === "marquee" ? drag.rect : null}
				zoom={zoom}
			/>
			<DropFrameOutline bounds={dropFrame?.bounds ?? null} zoom={zoom} />
			{/* A drag's guides, or with none, the rubber band's: the drag that
			    places a path's vertex is inert and writes none of its own */}
			<SnapGuides
				snapFeedback={drag?.snapFeedback ?? pathPreview?.snapFeedback ?? null}
				zoom={zoom}
			/>
			<AxisLockGuide
				axisLockFeedback={
					drag?.axisLockFeedback ?? pathPreview?.axisLockFeedback ?? null
				}
				viewport={canvasState.viewport}
			/>
		</>
	);
};

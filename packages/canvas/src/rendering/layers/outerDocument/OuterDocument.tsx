import type React from "react";
import { memo } from "react";

import type { CanvasState } from "../../../states/canvas/CanvasState";
import { PointerInertGroup } from "../../objects/base/PointerInertGroup";
import { CanvasZoomStoreContext } from "../../objects/CanvasZoomStoreContext";
import { DocumentSurfaceContext } from "../../objects/DocumentSurfaceContext";
import type { LabelBackdropStore } from "../../objects/LabelBackdropStoreContext";
import { LabelBackdropStoreContext } from "../../objects/LabelBackdropStoreContext";
import { useScaledZoomStore } from "../../objects/useScaledZoomStore";
import { ObjectsRenderer } from "../content/ObjectsRenderer";

/** How strongly the outer document shows, as the group's opacity. */
const OUTER_DOCUMENT_OPACITY = 0.4;

type OuterDocumentProps = Pick<CanvasState, "objects" | "rootIds"> & {
	/**
	 * IDs to render (see ObjectsRenderer), the entered frame's left out: a
	 * connector attached to it is still drawn, since it takes its end from
	 * `objects`.
	 */
	renderedObjectIds: ReadonlySet<string>;
	/** SVG transform from the outer document's space to the one being edited. */
	transform: string;
	/** Screen size of an outer unit over that of a unit of the document being edited. */
	scale: number;
	/** The outer document's surface, for its labels' knockout. */
	surface: string;
	/** The backdrops of the outer document's own labels. */
	labelBackdropStore: LabelBackdropStore;
};

/**
 * The document around the canvas object being edited, dimmed: it takes no
 * pointer, is no part of an image export, and is hidden from assistive
 * technology.
 *
 * Memoized, and handed nothing that a pointer move changes: a frame inside
 * re-renders none of it until the set of objects on screen changes.
 */
const OuterDocumentComponent: React.FC<OuterDocumentProps> = ({
	objects,
	rootIds,
	renderedObjectIds,
	transform,
	scale,
	surface,
	labelBackdropStore,
}) => {
	const zoomStore = useScaledZoomStore({ scale, isExported: false });
	return (
		<PointerInertGroup
			transform={transform}
			opacity={OUTER_DOCUMENT_OPACITY}
			aria-hidden="true"
			data-canvas-export="exclude"
			data-outer-document=""
		>
			<DocumentSurfaceContext value={surface}>
				<CanvasZoomStoreContext value={zoomStore}>
					<LabelBackdropStoreContext value={labelBackdropStore}>
						<ObjectsRenderer
							objects={objects}
							rootIds={rootIds}
							renderedObjectIds={renderedObjectIds}
						/>
					</LabelBackdropStoreContext>
				</CanvasZoomStoreContext>
			</DocumentSurfaceContext>
		</PointerInertGroup>
	);
};

export const OuterDocument = memo(OuterDocumentComponent);

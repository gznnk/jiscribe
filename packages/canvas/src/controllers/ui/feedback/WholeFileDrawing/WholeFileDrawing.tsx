import type React from "react";
import type { RefObject } from "react";

import { UnseenLayer } from "./WholeFileDrawingStyled";
import { useConstant } from "../../../../foundation/hooks/useConstant";
import { CanvasView } from "../../../../rendering/CanvasView";
import type { CanvasZoomStore } from "../../../../rendering/objects/CanvasZoomStoreContext";
import { CanvasZoomStoreContext } from "../../../../rendering/objects/CanvasZoomStoreContext";
import { DocumentSurfaceContext } from "../../../../rendering/objects/DocumentSurfaceContext";
import { useFontsLoadedNonceContext } from "../../../../rendering/objects/FontsLoadedNonceContext";
import { LabelBackdropStoreContext } from "../../../../rendering/objects/LabelBackdropStoreContext";
import { resolveDocumentSurface } from "../../../../rendering/objects/utils/resolveDocumentSurface";
import { useDevicePixelSnappedViewport } from "../../../hooks/useDevicePixelSnappedViewport";
import { useLabelBackdropStore } from "../../../hooks/useLabelBackdropStore";
import type { WholeFileSnapshot } from "../../../hooks/useSnapshotRenderScope";
import { createCanvasZoomStore } from "../../../hooks/utils/createCanvasZoomStore";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import { resolveRenderedObjectIds } from "../../../utils/resolveRenderedObjectIds";

/** The culled set of a drawing that culls nothing: its render scope is always given. */
const NO_CULLED_IDS: ReadonlySet<string> = new Set();

type WholeFileDrawingProps = WholeFileSnapshot & {
	/** Receives the `<svg>` an export clones. */
	svgRef: RefObject<SVGSVGElement | null>;
};

/**
 * The whole file drawn a second time, for an export of it made while the person
 * is inside a canvas object and the live SVG draws that object's document alone
 * (useSnapshotRenderScope, which mounts it for the length of the snapshot). It is
 * the drawing the live view would be were the person outside; what goes with the
 * document (its surface, its labels' backdrops, the zoom) is its own, and every
 * other context is the canvas's.
 *
 * It has to sit under CanvasRoot, which carries the theme's custom properties.
 */
export const WholeFileDrawing: React.FC<WholeFileDrawingProps> = ({
	state: { objects, rootIds, background, viewport },
	renderScope,
	svgRef,
}) => {
	const registries = useCanvasRegistries();
	const fontsNonce = useFontsLoadedNonceContext();
	const drawnViewport = useDevicePixelSnappedViewport(viewport);
	const zoomStore = useConstant<CanvasZoomStore>(() => {
		const snapshotZoomStore = createCanvasZoomStore(viewport.zoom);
		snapshotZoomStore.setSnapshotRendering(true);
		return snapshotZoomStore;
	});
	const labelBackdropStore = useLabelBackdropStore({
		objects,
		textEditObjectId: null,
		rootIds,
		fontsNonce,
		snapshotRenderScope: renderScope,
		drag: null,
		movePreview: undefined,
		visibleIds: NO_CULLED_IDS,
		registries,
	});

	return (
		<UnseenLayer aria-hidden="true">
			<DocumentSurfaceContext value={resolveDocumentSurface(background)}>
				<CanvasZoomStoreContext value={zoomStore}>
					<LabelBackdropStoreContext value={labelBackdropStore}>
						<CanvasView
							objects={objects}
							rootIds={rootIds}
							viewport={drawnViewport}
							svgRef={svgRef}
							renderedObjectIds={resolveRenderedObjectIds(
								renderScope,
								NO_CULLED_IDS,
							)}
							background={background}
						/>
					</LabelBackdropStoreContext>
				</CanvasZoomStoreContext>
			</DocumentSurfaceContext>
		</UnseenLayer>
	);
};

import { convertBoundingBoxToRect } from "@jiscribe/geometry";
import type React from "react";
import { memo, useMemo } from "react";

import { EnteredCanvasRegion } from "../../../../rendering/layers/outerDocument/EnteredCanvasRegion";
import { OuterDocument } from "../../../../rendering/layers/outerDocument/OuterDocument";
import { useFontsLoadedNonceContext } from "../../../../rendering/objects/FontsLoadedNonceContext";
import type { Viewport } from "../../../../rendering/Viewport";
import type { EnteredCanvas } from "../../../CanvasTypes";
import { useLabelBackdropStore } from "../../../hooks/useLabelBackdropStore";
import { useVisibleObjectIds } from "../../../hooks/useVisibleObjectIds";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import { calcEnteredCanvasRegion } from "../../../utils/enteredCanvas/calcEnteredCanvasRegion";

type EnteredCanvasSurroundingsProps = {
	enteredCanvas: EnteredCanvas;
	/** What the canvas shows, as a view of the outer document. */
	outerViewport: Viewport;
	/** SVG transform from the outer document's space to the one being edited. */
	outerTransform: string;
	/** The outer document's surface (resolveDocumentSurface). */
	outerSurface: string;
	/** The `background` of the document being edited. */
	background: string | undefined;
};

/**
 * What is drawn around and under the document being edited while the person is
 * inside a canvas object: the outer document, and the frame's region over it.
 * Canvas mounts it only then, so the passes over the outer objects (culling,
 * label backdrops) cost nothing outside one.
 */
const EnteredCanvasSurroundingsComponent: React.FC<
	EnteredCanvasSurroundingsProps
> = ({
	enteredCanvas,
	outerViewport,
	outerTransform,
	outerSurface,
	background,
}) => {
	const registries = useCanvasRegistries();
	const fontsNonce = useFontsLoadedNonceContext();
	const { frameId, outer, fit } = enteredCanvas;

	const visibleIds = useVisibleObjectIds(
		outer.objects,
		outer.rootIds,
		outerViewport,
		null,
		registries,
	);
	// The region and the canvas's own content draw the frame instead.
	const renderedObjectIds = useMemo(() => {
		const idsWithoutFrame = new Set(visibleIds);
		idsWithoutFrame.delete(frameId);
		return idsWithoutFrame;
	}, [visibleIds, frameId]);

	const labelBackdropStore = useLabelBackdropStore({
		objects: outer.objects,
		textEditObjectId: null,
		rootIds: outer.rootIds,
		fontsNonce,
		snapshotRenderScope: null,
		drag: null,
		movePreview: undefined,
		visibleIds,
		registries,
	});

	const region = useMemo(
		() => convertBoundingBoxToRect(calcEnteredCanvasRegion(enteredCanvas)),
		[enteredCanvas],
	);

	return (
		<>
			<OuterDocument
				objects={outer.objects}
				rootIds={outer.rootIds}
				renderedObjectIds={renderedObjectIds}
				transform={outerTransform}
				scale={1 / fit.scale}
				surface={outerSurface}
				labelBackdropStore={labelBackdropStore}
			/>
			<EnteredCanvasRegion region={region} background={background} />
		</>
	);
};

export const EnteredCanvasSurroundings = memo(
	EnteredCanvasSurroundingsComponent,
);

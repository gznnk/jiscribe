// PROTOTYPE (word mode): draws the drawing each figure of the page holds
// (wordFigurePack), shrunk to the column. Only seen, never hit: a press goes
// through to the figure's own box. Canvas hands it to CanvasView, which draws it
// over the objects.
import styled from "@emotion/styled";
import { memo, useMemo, useSyncExternalStore } from "react";

import { ObjectsRenderer } from "../../../rendering/layers/content/ObjectsRenderer";
import { canvasToState } from "../../../states/canvas/CanvasMapper";
import type { CanvasState } from "../../../states/canvas/CanvasState";
import { isFigureState } from "../../../states/objects/primitives/figure/FigureState";
import {
	calcWordFigureView,
	readWordFigureCanvas,
	type WordFigureCanvas,
} from "../../../states/objects/primitives/figure/wordFigurePack";
import { isFlowState } from "../../../states/objects/primitives/flow/FlowState";
import { useCanvasRegistries } from "../../registries/CanvasRegistriesContext";

const UnhittableGroup = styled.g`
	pointer-events: none;

	& * {
		pointer-events: none !important;
	}
`;

type FigureDrawingProps = {
	packed: WordFigureCanvas;
	transform: string;
};

const FigureDrawingComponent = ({ packed, transform }: FigureDrawingProps) => {
	const registries = useCanvasRegistries();
	const mapped = useMemo(
		() =>
			canvasToState(
				packed.doc,
				registries.objectMapper as never,
				registries.objectContentResizer as never,
			),
		[packed, registries],
	);
	return (
		<UnhittableGroup transform={transform} data-word-figure-drawing="">
			<ObjectsRenderer objects={mapped.objects} rootIds={mapped.rootIds} />
		</UnhittableGroup>
	);
};

const FigureDrawing = memo(FigureDrawingComponent);

/** The window event the page fires when the figure edited in place changes. */
const INLINE_FIGURE_EVENT = "jiscribe-word-inline-figure";

const subscribeInlineFigure = (onChange: () => void) => {
	window.addEventListener(INLINE_FIGURE_EVENT, onChange);
	return () => window.removeEventListener(INLINE_FIGURE_EVENT, onChange);
};

/** The figure the page edits in place over its drawing (`__jiscribeWordInlineFigureId`), drawn by that canvas instead. */
const readInlineFigureId = (): string | null =>
	(globalThis as { __jiscribeWordInlineFigureId?: string | null })
		.__jiscribeWordInlineFigureId ?? null;

const WordFigureDrawingsComponent: React.FC<
	Pick<CanvasState, "objects" | "rootIds">
> = ({ objects, rootIds }) => {
	const inlineFigureId = useSyncExternalStore(
		subscribeInlineFigure,
		readInlineFigureId,
	);
	const drawings: React.ReactNode[] = [];
	for (const rootId of rootIds) {
		const flow = objects[rootId];
		if (!isFlowState(flow)) {
			continue;
		}
		for (const childId of flow.childIds) {
			const figure = objects[childId];
			if (!isFigureState(figure) || childId === inlineFigureId) {
				continue;
			}
			const packed = readWordFigureCanvas(figure);
			if (packed === null) {
				continue;
			}
			const view = calcWordFigureView(
				figure.cx - figure.width / 2,
				figure.cy - figure.height / 2,
				figure.width,
				packed,
			);
			if (view.transform === null) {
				continue;
			}
			drawings.push(
				<FigureDrawing
					key={childId}
					packed={packed}
					transform={view.transform}
				/>,
			);
		}
	}
	return <>{drawings}</>;
};

export const WordFigureDrawings = memo(WordFigureDrawingsComponent);

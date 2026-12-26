import type { CanvasDoc } from "@jiscribe/doc";

import type { EmbeddedCanvasState } from "../../../../states/objects/primitives/canvas/EmbeddedCanvasState";
import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createEmbeddedCanvasContentCache } from "../../../hooks/utils/createEmbeddedCanvasContentCache";
import type { CanvasAction } from "../../../reducer/CanvasActions";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { deriveEmbeddedCanvasRegistries } from "../../../registries/deriveEmbeddedCanvasRegistries";
import { createCanvasDocumentsReducer } from "../../canvasDocumentsReducer";
import type {
	CanvasDocumentsAction,
	CanvasDocumentsState,
} from "../../CanvasDocumentsTypes";

export const mainTestRegistries = createTestRegistries();
export const embeddedTestRegistries =
	deriveEmbeddedCanvasRegistries(mainTestRegistries);

export const embeddedCanvasContentCache =
	createEmbeddedCanvasContentCache(mainTestRegistries);

const canvasDocumentsReducer = createCanvasDocumentsReducer(
	mainTestRegistries,
	embeddedTestRegistries,
	embeddedCanvasContentCache,
);

export const rect = (id: string, x: number, y: number, size = 40): unknown => ({
	id,
	type: "rect",
	x,
	y,
	width: size,
	height: size,
});

export const CANVAS_ID = "frame";

/** A frame at a fixed place holding the given objects. */
export const canvasHolding = (
	children: unknown[],
	embeddedCanvas: Record<string, unknown> = {},
): unknown => ({
	id: CANVAS_ID,
	type: "canvas",
	x: 200,
	y: 0,
	width: 300,
	height: 200,
	doc: { version: 1, root: children },
	...embeddedCanvas,
});

export const docOf = (root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

/** A rect beside a frame holding two rects. */
export const mainDoc = docOf([
	rect("main-rect", 0, 0),
	canvasHolding([rect("inner-1", 0, 0), rect("inner-2", 100, 0)]),
]);

const VIEWPORT = { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 };

export const createDocuments = (
	doc: CanvasDoc = mainDoc,
): CanvasDocumentsState => ({
	main: {
		...createInitialControllerState(doc, mainTestRegistries),
		viewport: VIEWPORT,
	},
	opened: null,
	openCount: 0,
	awaitedHostHistoryCount: 0,
});

/** Folds the actions through the reducer, each input state frozen. */
export const reduceDocuments = (
	documents: CanvasDocumentsState,
	...actions: CanvasDocumentsAction[]
): CanvasDocumentsState =>
	actions.reduce((current, action) => {
		deepFreezeState(current.main);
		if (current.opened !== null) {
			deepFreezeState(current.opened.state);
		}
		return canvasDocumentsReducer(current, action);
	}, documents);

export const onMain = (action: CanvasAction): CanvasDocumentsAction => ({
	type: "MAIN",
	action,
});

/** An action from the screen of the given opening, the first one when left out. */
export const onOpened = (
	action: CanvasAction,
	openKey = 1,
): CanvasDocumentsAction => ({ type: "OPENED", openKey, action });

export const command = (commandId: string): CanvasAction => ({
	type: "COMMAND",
	commandId,
});

export const select = (...ids: string[]): CanvasAction => ({
	type: "SET_SELECTION",
	ids,
});

/** The file with its frame opened by Enter. */
export const openEmbeddedCanvas = (
	documents: CanvasDocumentsState,
): CanvasDocumentsState =>
	reduceDocuments(
		documents,
		onMain(select(CANVAS_ID)),
		onMain(command("openCanvas")),
	);

/** Acts on the canvas on screen, whichever opening it is of. */
export const reduceOnShown = (
	documents: CanvasDocumentsState,
	...actions: CanvasAction[]
): CanvasDocumentsState =>
	actions.reduce(
		(current, action) =>
			reduceDocuments(current, onOpened(action, current.opened?.openKey)),
		documents,
	);

/** The state of the opened document; throws when none is opened. */
export const openedStateOf = (
	documents: CanvasDocumentsState,
): CanvasControllerState => {
	if (documents.opened === null) {
		throw new Error("no canvas is opened");
	}
	return documents.opened.state;
};

/** The document the frame holds in the main state. */
export const embeddedDocOf = (documents: CanvasDocumentsState): CanvasDoc =>
	(documents.main.objects[CANVAS_ID] as EmbeddedCanvasState).doc;

/** Center x of a rect in the given state. */
export const cxOf = (state: CanvasControllerState, id: string): number =>
	(state.objects[id] as unknown as { cx: number }).cx;

import type { CanvasDoc } from "@jiscribe/doc";

import type { NestedCanvasState } from "../../../../states/objects/primitives/canvas/NestedCanvasState";
import { deepFreezeState } from "../../../__tests__/support/deepFreezeState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { createNestedCanvasContentCache } from "../../../hooks/utils/createNestedCanvasContentCache";
import type { CanvasAction } from "../../../reducer/CanvasActions";
import { createInitialControllerState } from "../../../reducer/createInitialControllerState";
import { createTestRegistries } from "../../../registries/createCanvasRegistries";
import { deriveNestedCanvasRegistries } from "../../../registries/deriveNestedCanvasRegistries";
import { createCanvasFileReducer } from "../../canvasFileReducer";
import type { CanvasFileAction, CanvasFileState } from "../../CanvasFileTypes";

export const fileTestRegistries = createTestRegistries();
export const nestedTestRegistries =
	deriveNestedCanvasRegistries(fileTestRegistries);

export const nestedCanvasContentCache =
	createNestedCanvasContentCache(fileTestRegistries);

const canvasFileReducer = createCanvasFileReducer(
	fileTestRegistries,
	nestedTestRegistries,
	nestedCanvasContentCache.readState,
);

export const rect = (id: string, x: number, y: number, size = 40): unknown => ({
	id,
	type: "rect",
	x,
	y,
	width: size,
	height: size,
});

export const FRAME_ID = "frame";

/** A frame at a fixed place holding the given objects. */
export const frameHolding = (
	children: unknown[],
	frame: Record<string, unknown> = {},
): unknown => ({
	id: FRAME_ID,
	type: "canvas",
	x: 200,
	y: 0,
	width: 300,
	height: 200,
	doc: { version: 1, root: children },
	...frame,
});

export const docOf = (root: unknown[]): CanvasDoc =>
	({ version: 1, root }) as unknown as CanvasDoc;

/** A rect beside a frame holding two rects. */
export const fileDoc = docOf([
	rect("outer-rect", 0, 0),
	frameHolding([rect("inner-1", 0, 0), rect("inner-2", 100, 0)]),
]);

const VIEWPORT = { minX: 0, minY: 0, width: 800, height: 600, zoom: 1 };

export const createFile = (doc: CanvasDoc = fileDoc): CanvasFileState => ({
	outer: {
		...createInitialControllerState(doc, fileTestRegistries),
		viewport: VIEWPORT,
	},
	opened: null,
	openCount: 0,
	awaitedHostHistoryCount: 0,
});

/** Folds the actions through the reducer, each input state frozen. */
export const reduceFile = (
	file: CanvasFileState,
	...actions: CanvasFileAction[]
): CanvasFileState =>
	actions.reduce((current, action) => {
		deepFreezeState(current.outer);
		if (current.opened !== null) {
			deepFreezeState(current.opened.state);
		}
		return canvasFileReducer(current, action);
	}, file);

export const onOuter = (action: CanvasAction): CanvasFileAction => ({
	type: "OUTER",
	action,
});

/** An action from the screen of the given opening, the first one when left out. */
export const onOpened = (
	action: CanvasAction,
	openKey = 1,
): CanvasFileAction => ({ type: "OPENED", openKey, action });

export const command = (commandId: string): CanvasAction => ({
	type: "COMMAND",
	commandId,
});

export const select = (...ids: string[]): CanvasAction => ({
	type: "SET_SELECTION",
	ids,
});

/** The file with its frame opened by Enter. */
export const openFrame = (file: CanvasFileState): CanvasFileState =>
	reduceFile(file, onOuter(select(FRAME_ID)), onOuter(command("enterCanvas")));

/** The state of the opened document; throws when none is opened. */
export const openedStateOf = (file: CanvasFileState): CanvasControllerState => {
	if (file.opened === null) {
		throw new Error("no canvas is opened");
	}
	return file.opened.state;
};

/** The document the frame holds in the file's own state. */
export const frameDocOf = (file: CanvasFileState): CanvasDoc =>
	(file.outer.objects[FRAME_ID] as NestedCanvasState).doc;

/** Center x of a rect in the given state. */
export const cxOf = (state: CanvasControllerState, id: string): number =>
	(state.objects[id] as unknown as { cx: number }).cx;

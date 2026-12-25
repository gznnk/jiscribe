import type { CanvasHandle } from "./handles/CanvasHandle";

/**
 * What `Canvas` reaches in the screen it mounted for the file, be it a canvas
 * (`CanvasFile`) or a page of text (`PageScreen`).
 */
export type FileScreenHandle = {
	/** The public handle, answering for this screen alone. */
	canvasHandle: CanvasHandle;
	/** The element around everything the screen draws; null once it is gone. */
	readRootElement: () => HTMLElement | null;
};

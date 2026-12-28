import type { AiCanvasOpOutcome } from "../canvasOps";
import type { AiHandleControl } from "./types";

/** What is on screen while the user has a canvas object open, for the texts that name the object first. */
export const OPEN_CANVAS_CLAUSE =
	"the canvas on screen is that object's own document alone";

/** How the user leaves the canvas object they have open, for the texts that ask them to. */
export const GO_BACK_CLAUSE =
	"go back (Escape, or the button beside undo; one canvas at a time when one is open inside another)";

/**
 * Reads which canvas object the user has open, which decides whose document a
 * screen tool selects, measures and draws. It changes whenever the user opens one
 * or goes back, so read it in the same turn as the measurement it is for, never
 * across an await.
 *
 * @param handleControl - The way in to the canvas on screen
 * @returns The id of the canvas object; null while the main canvas is on
 *   screen, and with no canvas at all
 */
export const readOpenCanvasId = (
	handleControl: AiHandleControl,
): string | null => handleControl.getInteractionStatus()?.openCanvasId ?? null;

/**
 * Adds to a screen tool's answer that it is about the document of a canvas
 * object, which nothing else in it tells apart from one about the main canvas.
 *
 * @param outcome - The answer, a failure included; an answer that is not about
 *   the document on screen (no canvas, a refusal that says as much itself) is not
 *   to be passed
 * @param openCanvasId - The canvas object open when the answer was taken
 *   (readOpenCanvasId)
 * @returns `outcome` itself for null; otherwise a copy, the note on a line of its
 *   own after the text
 */
export const appendOpenCanvasNote = <Outcome extends AiCanvasOpOutcome>(
	outcome: Outcome,
	openCanvasId: string | null,
): Outcome =>
	openCanvasId === null
		? outcome
		: {
				...outcome,
				text: `${outcome.text}\nThe user has canvas "${openCanvasId}" open: ${OPEN_CANVAS_CLAUSE}, so this is about it, in its own coordinates. Ask the user to ${GO_BACK_CLAUSE} to work on the main canvas.`,
			};

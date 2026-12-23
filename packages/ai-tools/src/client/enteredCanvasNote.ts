import type { AiCanvasOpOutcome } from "../canvasOps";
import type { AiHandleControl } from "./types";

/** What is on screen while the user is inside a canvas object, for the texts that name the object first. */
export const ENTERED_CANVAS_CLAUSE =
	"the canvas on screen is that object's own document alone";

/**
 * Reads which canvas object the user is editing in place, which decides whose
 * document a screen tool selects, measures and draws. It changes whenever the
 * user enters or leaves, so read it in the same turn as the measurement it is
 * for, never across an await.
 *
 * @param handleControl - The way in to the canvas on screen
 * @returns The id of the canvas object; null while the user is on the outer
 *   canvas, and with no canvas at all
 */
export const readEnteredCanvasId = (
	handleControl: AiHandleControl,
): string | null =>
	handleControl.getInteractionStatus()?.enteredCanvasId ?? null;

/**
 * Adds to a screen tool's answer that it is about the document of a canvas
 * object, which nothing else in it tells apart from one about the outer canvas.
 *
 * @param outcome - The answer, a failure included; an answer that is not about
 *   the document on screen (no canvas, a refusal that says as much itself) is not
 *   to be passed
 * @param enteredCanvasId - Where the user was when the answer was taken
 *   (readEnteredCanvasId)
 * @returns `outcome` itself for null; otherwise a copy, the note on a line of its
 *   own after the text
 */
export const appendEnteredCanvasNote = <Outcome extends AiCanvasOpOutcome>(
	outcome: Outcome,
	enteredCanvasId: string | null,
): Outcome =>
	enteredCanvasId === null
		? outcome
		: {
				...outcome,
				text: `${outcome.text}\nThe user is inside canvas "${enteredCanvasId}": ${ENTERED_CANVAS_CLAUSE}, so this is about it, in its own coordinates. Ask the user to leave it (Escape) to work on the outer canvas.`,
			};

/**
 * Expected error from docOps whose message can be handed straight back to the caller
 * (an AI or tool-calling client).
 *
 * It covers cases where params are well-typed but do not hold at runtime, such as a target
 * that is not connectable. Adapters (MCP / function calling) distinguish it from internal
 * errors and surface `message` verbatim. A batch op's per-element failure carries the
 * element's own error as `cause`.
 */
export class DocOperationError extends Error {
	// Declared and set here rather than through `ErrorOptions`: a host typechecking these
	// sources may pin a lib below ES2022, where neither the option nor the field exists.
	/** The failure this one wraps, for a batch op's per-element failure; absent otherwise. */
	declare cause?: unknown;

	/**
	 * @param message - Handed back to the caller verbatim
	 * @param cause - The failure being wrapped; omitted leaves `cause` absent
	 */
	constructor(message?: string, cause?: unknown) {
		super(message);
		if (cause !== undefined) {
			this.cause = cause;
		}
	}
}

/**
 * The sentence refusing, on a page document (isPageDocument), something that works by the
 * coordinates of objects, which a page has none of.
 *
 * @param operationName - What was asked for, by the name the reader of the sentence knows it
 *   by: an op's (`setPositions`), or that of an AI tool standing for it (`set_positions`)
 */
export const describeCanvasOnlyRefusal = (operationName: string): string =>
	`a page document has no coordinates: ${operationName} works on a canvas only`;

/**
 * An op that places, sizes, turns, joins, groups or adds shapes, frames the view on them, or
 * reads a group's members was asked of a page document.
 *
 * The message names the op. A host whose callers know it by another name (an AI tool's)
 * recognises the refusal by this class and words it with {@link describeCanvasOnlyRefusal}.
 */
export class CanvasOnlyOperationError extends DocOperationError {
	/** @param operationName - The refused op's name, as `DocOps` spells it */
	constructor(operationName: string) {
		super(describeCanvasOnlyRefusal(operationName));
	}
}

/**
 * A text op refused an object whose type keeps its texts in fields of its own (a table's
 * `cells`) rather than under `text`, which the text ops do not reach.
 *
 * The doc layer cannot say what does reach them; a host that knows (the tools a plugin
 * offers for the type) recognises the refusal by this class rather than by its message.
 */
export class TextKeptInOwnFieldsError extends DocOperationError {
	/** The id of the refused object. */
	readonly objectId: string;
	/** The refused object's type, as `listTypes` names it. */
	readonly objectType: string;

	constructor(message: string, objectId: string, objectType: string) {
		super(message);
		this.objectId = objectId;
		this.objectType = objectType;
	}
}

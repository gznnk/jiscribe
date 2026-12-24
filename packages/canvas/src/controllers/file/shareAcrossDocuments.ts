import type { CanvasControllerState } from "../CanvasTypes";

/**
 * What the file's own document and an opened one have in common: the chrome the
 * person arranged, and what was copied. The undo history is shared as well, on
 * terms of its own (see OpenedCanvas).
 */
const SHARED_FIELDS = [
	"isChromeExpanded",
	"stencilLibraryPanel",
	"propertyPanel",
	"internalClipboard",
] as const satisfies readonly (keyof CanvasControllerState)[];

/**
 * Carries the shared fields from the document that was just acted on to the other.
 *
 * @returns `to` itself when it already holds the same, so its screen does not render
 */
export const shareAcrossDocuments = (
	from: CanvasControllerState,
	to: CanvasControllerState,
): CanvasControllerState =>
	SHARED_FIELDS.every((field) => from[field] === to[field])
		? to
		: {
				...to,
				isChromeExpanded: from.isChromeExpanded,
				stencilLibraryPanel: from.stencilLibraryPanel,
				propertyPanel: from.propertyPanel,
				internalClipboard: from.internalClipboard,
			};

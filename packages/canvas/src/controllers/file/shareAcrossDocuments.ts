import type { CanvasControllerState } from "../CanvasTypes";

/**
 * What the file's own document and an opened one have in common: the chrome the
 * person arranged, what was copied, and the highlight color last picked. The undo
 * history is shared as well, on terms of its own (see OpenedCanvas).
 */
const SHARED_FIELDS = [
	"isChromeExpanded",
	"stencilLibraryPanel",
	"propertyPanel",
	"internalClipboard",
	"lastHighlightColor",
] as const satisfies readonly (keyof CanvasControllerState)[];

const pickSharedFields = (
	state: CanvasControllerState,
): Pick<CanvasControllerState, (typeof SHARED_FIELDS)[number]> =>
	Object.fromEntries(
		SHARED_FIELDS.map((field) => [field, state[field]]),
	) as Pick<CanvasControllerState, (typeof SHARED_FIELDS)[number]>;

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
		: { ...to, ...pickSharedFields(from) };

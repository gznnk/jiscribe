import { handlePaste } from "./handlePaste";
import type { ObjectPartPasteContent } from "../../../rendering/objects/registry/ObjectPartClipboardTypes";
import type { CanvasControllerState } from "../../CanvasTypes";
import { parseClipboardParts } from "../../commands/selection/PartClipboardFormat";
import { commitPartWrite } from "../../parts/utils/commitPartWrite";
import type { ICanvasRegistries } from "../../registries/ICanvasRegistries";
import type {
	ObjectPartRange,
	ObjectPartSelection,
} from "../../selection/CanvasSelection";
import type { PickedParts } from "../../selection/readers/readPickedParts";
import { readPickedParts } from "../../selection/readers/readPickedParts";
import { normalizeLineEndings } from "../../utils/normalizeLineEndings";
import type { PasteClipboardAction } from "../CanvasActions";

/**
 * What a paste hands the picked kind's `paste`, or null for a clipboard it is
 * not asked about. A copy's `data` comes back from the parts the OS clipboard
 * carries (`partsJson`, parsed and checked here) when they are of an object of
 * the same type, it being the latest copy, made on another screen;
 * else from the internal clipboard when it holds parts of the same type and
 * the OS clipboard still holds the text that copy wrote (or could not be read)
 * — the way a copy of this screen comes back, its payload left unread, and
 * with it the copy's `html` when it gave no `data`.
 * Otherwise text from another application is handed over, with the clipboard's
 * text/html when there is one, when there is any text.
 */
const resolvePartPasteContent = (
	state: CanvasControllerState,
	picked: PickedParts,
	{ text, partsJson, html }: PasteClipboardAction,
): ObjectPartPasteContent | null => {
	const parts =
		partsJson === null ? null : parseClipboardParts(partsJson, text ?? "");
	if (parts !== null && parts.objectType === picked.object.type) {
		return {
			text: parts.text,
			data: parts.data,
			sourcePartKind: parts.partKind,
		};
	}
	const clipboard = state.internalClipboard;
	if (
		clipboard?.kind === "parts" &&
		clipboard.objectType === picked.object.type &&
		(text === null ||
			normalizeLineEndings(text) ===
				normalizeLineEndings(clipboard.content.text))
	) {
		const { content } = clipboard;
		if (content.data === undefined) {
			return content.html === undefined
				? { text: content.text }
				: { text: content.text, html: content.html };
		}
		return {
			text: content.text,
			data: content.data,
			sourcePartKind: clipboard.partKind,
		};
	}
	if (text === null || text === "") {
		return null;
	}
	return html === null ? { text } : { text, html };
};

/** The part pick a paste leaves: the kind's `pickedRanges`, the pick as it stood when it gave none, and none for an empty list. */
const resolvePickAfterPaste = (
	state: CanvasControllerState,
	picked: PickedParts,
	pickedRanges: readonly ObjectPartRange[] | undefined,
): ObjectPartSelection | null => {
	if (pickedRanges === undefined) {
		return state.selection.part;
	}
	return pickedRanges.length === 0
		? null
		: { kind: picked.partKind.kind, ranges: pickedRanges };
};

const closeContextMenu = (
	state: CanvasControllerState,
): CanvasControllerState =>
	state.contextMenuPosition === null
		? state
		: { ...state, contextMenuPosition: null };

/**
 * Pastes what PASTE_CLIPBOARD carries, decided against the selection and the
 * internal clipboard as they stand: the canvas objects the OS clipboard holds;
 * else, with parts picked whose kind declares a `paste`, what that kind writes
 * of the clipboard into its object (ObjectPartKindDefinition.paste); else the
 * objects of the internal clipboard. Every way out closes the context menu, the
 * one that pastes nothing included.
 *
 * @param state - The state the paste lands in; its `drag` is the caller's to have refused
 * @param action - What the OS clipboard held
 * @param registries - The bundle holding `objectPartKind` and what handlePaste reads
 * @returns The pasted state with `commitVersion` advanced, or the state as it stood with the menu closed when nothing was pasted
 */
export const handleClipboardPaste = (
	state: CanvasControllerState,
	action: PasteClipboardAction,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	if (action.objects !== null) {
		return handlePaste(state, action.objects, registries);
	}

	const picked = readPickedParts(state, registries);
	const paste = picked?.partKind.paste;
	if (picked !== null && paste !== undefined) {
		const content = resolvePartPasteContent(state, picked, action);
		if (content !== null) {
			const written = paste(picked.object, picked.pick, content);
			if (written === null) {
				return closeContextMenu(state);
			}
			return closeContextMenu(
				commitPartWrite(
					state,
					{ object: written.object },
					resolvePickAfterPaste(state, picked, written.pickedRanges),
				),
			);
		}
	}

	// The OS clipboard could not be read or holds text of no use here: the
	// internal clipboard's objects are pasted, and copied parts are not.
	const clipboard = state.internalClipboard;
	if (clipboard?.kind === "objects") {
		return handlePaste(state, clipboard.data, registries);
	}
	return closeContextMenu(state);
};

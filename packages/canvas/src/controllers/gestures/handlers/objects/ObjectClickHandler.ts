import type { ObjectPartKindRegistry } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import {
	parsePartAddress,
	readTextSlotPart,
} from "../../../../rendering/objects/utils/partAddress";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import { isTextStyleState } from "../../../../states/objects/base/TextStyleState";
import {
	readRichTextSlot,
	resolveTextSlotId,
} from "../../../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { selectObjectByClick } from "../../../selection/writers/selectObjectByClick";
import { selectTextSlot } from "../../../selection/writers/selectTextSlot";
import { closeStencilPopups } from "../../../utils/closeStencilPopups";
import type {
	CanvasEvent,
	GestureHandler,
} from "../../registry/GestureHandlerTypes";
import { isPerTargetInteraction } from "../utils/isPerTargetInteraction";
import { selectPartByClick } from "../utils/selectPartByClick";
import { togglePartByClick } from "../utils/togglePartByClick";

/**
 * Moves the focus of the active range (the last one) to the part a Shift-click
 * landed on, its anchor staying where it is. Only a part of the kind already
 * picked, on the object that is the whole selection, extends; anything else is
 * no extension and is left to the object-level path.
 *
 * Not committed: a selection change is no edit of the document.
 *
 * @param state - Current canvas controller state
 * @param object - The object the click landed on, as the entry from
 *   `state.objects`
 * @param targetPart - The pressed element's [data-part]; untrusted DOM text,
 *   honored only once its kind is the picked one and its id passes that kind's
 *   `has`
 * @param objectPartKind - The registry the kind and the id are checked against
 * @returns The state with the focus moved, `state` itself when the focus already
 *   is that part, or null when the click is no extension
 */
const extendPartRange = (
	state: CanvasControllerState,
	object: ObjectState,
	targetPart: string | undefined,
	objectPartKind: ObjectPartKindRegistry,
): CanvasControllerState | null => {
	const { objectIds, part } = state.selection;
	const address = parsePartAddress(targetPart);
	if (
		part === null ||
		objectIds.length !== 1 ||
		objectIds[0] !== object.id ||
		address === null ||
		address.kind !== part.kind
	) {
		return null;
	}
	const definition = objectPartKind.get(object.type, address.kind);
	if (definition === undefined || !definition.has(object, address.partId)) {
		return null;
	}

	const activeRange = part.ranges[part.ranges.length - 1];
	if (activeRange.focusId === address.partId) {
		return state;
	}
	// What the menu acts on moves with the range, so the open submenu closes just
	// as it does on a plain part click (selectPartByClick).
	return {
		...state,
		selection: {
			...state.selection,
			part: {
				kind: part.kind,
				ranges: [
					...part.ranges.slice(0, -1),
					{ anchorId: activeRange.anchorId, focusId: address.partId },
				],
			},
		},
		objectMenuOpenId: null,
		...closeStencilPopups(),
	};
};

/**
 * The presses, clicks and double clicks on an object (see ObjectEventHandler):
 * a press closes the context menu, a click selects the object or a part of it, a
 * double click opens the text edit of the slot it landed on.
 */
export const ObjectClickHandler: GestureHandler = {
	supports(event: CanvasEvent): boolean {
		return (
			event.targetKind === "object" &&
			isPerTargetInteraction(event) &&
			(event.type === "pressed" ||
				event.type === "click" ||
				event.type === "doubleClick")
		);
	},

	handle(state, event, registries) {
		const targetObject =
			event.targetId === undefined ? undefined : state.objects[event.targetId];
		if (!targetObject) {
			return state;
		}

		// Handle Pointer Down
		if (event.type === "pressed") {
			// Close the context menu on press
			return {
				...state,
				contextMenuPosition: null,
			};
		}

		// Handle the click event
		if (event.type === "click") {
			// Over a part of the kind already picked, Shift grows that range and
			// Ctrl / Meta (with or without Shift) toggle the part, for a kind that
			// takes several (`multiPick`). Left to selectObjectByClick they would
			// instead deselect the object, which the modifier cannot mean while the
			// pointer is aimed one level below it. Any other modified click keeps
			// toggling the object.
			if (event.mods.ctrl || event.mods.meta) {
				const toggled = togglePartByClick(
					state,
					targetObject,
					event.targetPart,
					registries.objectPartKind,
				);
				if (toggled !== null) {
					return toggled;
				}
			} else if (event.mods.shift) {
				const extended = extendPartRange(
					state,
					targetObject,
					event.targetPart,
					registries.objectPartKind,
				);
				if (extended !== null) {
					return extended;
				}
			}
			const afterClick = selectObjectByClick(
				state,
				targetObject,
				event.mods,
				registries,
			);
			// A click that leaves the selection as it was, on the object that is already
			// the whole selection, addresses a part inside it instead. Any modifier
			// belongs to selection editing, so it is left to selectObjectByClick
			// alone.
			const addressesPart =
				afterClick === state &&
				!event.mods.ctrl &&
				!event.mods.meta &&
				!event.mods.shift &&
				!event.mods.alt &&
				state.selection.objectIds.length === 1 &&
				state.selection.objectIds[0] === targetObject.id;
			if (!addressesPart) {
				return afterClick;
			}
			return selectPartByClick(
				afterClick,
				targetObject,
				event.targetPart,
				registries.objectPartKind,
			);
		}

		// Handle the double-click event
		if (event.type === "doubleClick") {
			// Start text editing only for shapes that have text (features.text, in
			// either shape). isTextStyleState is a loose guard that only checks whether
			// the text attributes are consistent, so it also lets through shapes with no
			// text at all (svg / polyline / polygon, etc.). Treat the same features.text
			// the style tables gate the text intents with (textStyleTable) as
			// authoritative.
			const features = targetObject.features;
			if (features?.text !== undefined && isTextStyleState(targetObject)) {
				// The pressed element's [data-part] names the slot. It comes from the
				// DOM, so resolveTextSlotId honors it only when it matches a slot and
				// otherwise opens the first.
				const slotId = resolveTextSlotId(
					targetObject.text,
					readTextSlotPart(event.targetPart),
				);
				if (slotId === undefined) {
					return state;
				}
				return {
					...state,
					// The slot being edited is the selection (see CanvasMode): the
					// click that precedes the double-click only selects the object, and
					// leaves the slot unselected unless the object already was the whole
					// selection (selectPartByClick).
					selection: selectTextSlot(state.selection, targetObject, slotId),
					// The preceding click is a no-op on a member of a multi-selection, so
					// the group it leaves behind is dropped with the selection it wrapped.
					multiSelectGroup: null,
					// The click that precedes the double-click leaves an already-selected
					// slot untouched, so the submenu open over it is closed here, and so
					// is a shape picker, which would take the editor's Escape.
					objectMenuOpenId: null,
					...closeStencilPopups(),
					mode: {
						kind: "textEdit",
						draft: {
							text: readRichTextSlot(targetObject.text, slotId),
						},
					},
				};
			}
			return state;
		}

		return state;
	},
};

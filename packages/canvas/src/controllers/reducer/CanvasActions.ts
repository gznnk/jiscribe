import type {
	CanvasDoc,
	ViewOpenMode,
	ViewPaddingDoc,
	ViewScrollMode,
	RichText,
} from "@jiscribe/doc";
import type { Dimensions, Point } from "@jiscribe/geometry";

import type { Viewport } from "../../rendering/Viewport";
import type { CanvasState } from "../../states/canvas/CanvasState";
import type { CanvasGestureHandling } from "../CanvasGestureHandling";
import type { Camera } from "../CanvasTypes";
import type { ClipboardData } from "../commands/selection/ClipboardData";
import type { Gesture } from "../gestures/recognizer/GestureRecognizerTypes";
import type { StyleIntent } from "../style/StyleIntent";

/**
 * Gesture action - handles user gestures
 */
export type GestureAction = {
	type: "GESTURE";
	gesture: Gesture;
	/**
	 * The `gestureHandling` prop at dispatch time; stamped onto the CanvasEvent
	 * so handlers can leave host-page gestures alone. Absent means "greedy".
	 */
	gestureHandling?: CanvasGestureHandling;
};

/**
 * Container resize action - updates viewport dimensions
 */
export type ContainerResizeAction = {
	type: "CONTAINER_RESIZE";
	dimensions: Dimensions;
	/**
	 * Screen pixels the container's left edge moved inside CanvasRoot since the
	 * last measurement; positive means it moved right (the shape library sidebar
	 * opening beside the viewport, say). The reducer divides it by the current
	 * zoom and adds it to `minX`, so the drawing stays pinned to the screen
	 * instead of being dragged along with the edge. Absent or 0 when the edge
	 * held still, which is the case for every resize from the right.
	 */
	leftEdgeShift?: number;
	/**
	 * Screen pixels the container's top edge moved inside CanvasRoot since the
	 * last measurement; positive means it moved down (the full-width toolbar
	 * taking its row above the viewport as a sidebar opens). Added to `minY`
	 * after dividing by the zoom, as `leftEdgeShift` is to `minX`. Absent or 0
	 * when the edge held still.
	 */
	topEdgeShift?: number;
};

/**
 * Sync external action - syncs canvas state from external source
 */
export type SyncExternalAction = {
	type: "SYNC_EXTERNAL";
	/** The state of `doc`. */
	payload: CanvasState;
	/** The document as the host passed it, kept verbatim as the new entry's `openedDoc`. */
	doc: CanvasDoc;
};

/**
 * Load document action - adopts another document (the host opened a file, created
 * a new one, switched paths) into a canvas that stays mounted. Same replacement
 * as SYNC_EXTERNAL, except that the undo history goes with the document it
 * belonged to: keeping it would let one Ctrl+Z pull the previous document's
 * contents back under the new one's name. Dispatched by useSyncExternalDoc when
 * the host's `docLoadId` changes.
 */
export type LoadDocumentAction = {
	type: "LOAD_DOCUMENT";
	/** The state of `doc`. */
	payload: CanvasState;
	/** The document as the host passed it, kept verbatim as the new entry's `openedDoc`. */
	doc: CanvasDoc;
};

/**
 * Set camera action - moves the pan/zoom alone, keeping the measured
 * width/height. Dispatched by the imperative `ref.current.viewport.setViewport`
 * (useViewportHandle) so a host can move the view programmatically.
 */
export type SetCameraAction = {
	type: "SET_CAMERA";
	camera: Camera;
};

/**
 * Set viewport action - installs a camera together with the container size it
 * was derived from, replacing the whole viewport. Its one dispatcher is
 * useInitialViewOpen, applying the document's `view.open` once per document
 * loaded — at mount, and again whenever another document is swapped in — and
 * only when the host passed no `initialConfig.viewport`.
 *
 * The size travels with the camera because a fit is only correct against the
 * size it was computed from, so the two have to land together.
 */
export type SetViewportAction = {
	type: "SET_VIEWPORT";
	viewport: Viewport;
};

/**
 * Set selection action - replaces the selection with the given ids (an empty
 * list clears it). Dispatched by the imperative `ref.current.selection.select`
 * (useSelectionHandle) so a host can select programmatically. Ignored in
 * preview.
 */
export type SetSelectionAction = {
	type: "SET_SELECTION";
	ids: readonly string[];
};

/**
 * Set host view-only action - follows the host's `viewOnly` prop, dispatched by
 * Canvas whenever the prop and `previewOwner === "host"` disagree, after the
 * gesture recognizer has been reset. true enters the host's preview, taking
 * over one the toggle entered; false leaves only the host's preview, so a
 * toggled one is never left by it, nor remembered under the host's.
 */
export type SetHostViewOnlyAction = {
	type: "SET_HOST_VIEW_ONLY";
	/** The prop's new value; a value that changes nothing returns the state as it is. */
	isViewOnly: boolean;
};

/**
 * Set pan key held action - follows Space being held for a pan
 * (`isPanKeyHeld`), dispatched by usePanKeyHold. true is ignored while a drag
 * is open or a modal is up; false always goes through.
 */
export type SetPanKeyHeldAction = {
	type: "SET_PAN_KEY_HELD";
	/** Whether Space is now held; a value that changes nothing returns the state as it is. */
	isHeld: boolean;
};

/**
 * Command action - handles keyboard shortcuts and context menu commands
 */
export type CommandAction = {
	type: "COMMAND";
	commandId: string;
};

/**
 * Runs the command a press from any entry left pending (`pendingBusyCommandId`),
 * once its busy indicator is on screen (useRunPendingCommand), through
 * executeCommand so it is not deferred again. Carries no id: dropped when
 * nothing is pending any more, and clears the pending id on every other exit, a
 * refused or empty run included.
 */
export type RunPendingCommandAction = {
	type: "RUN_PENDING_COMMAND";
};

/**
 * Undoes back to one specific history entry in a single step, however many
 * entries lie in between (`ref.current.history.revertTo`).
 *
 * Not the undo command repeated: each undo restores and settles the state it
 * lands on, so repeating it would do that work once per entry when only the
 * last one is ever seen. This lands on the target directly and moves the
 * entries it passed over to the redo stack in one go, leaving exactly the
 * stacks the repeated undos would have. Ignored in preview, like the undo
 * command.
 */
export type RevertHistoryAction = {
	type: "REVERT_HISTORY";
	/**
	 * The `source` of the history entry to make present again. Compared by
	 * identity against the undo stack's sources and never read, which is why it
	 * is typed as `object`: the public mark (`CanvasHistoryMark`) carries one of
	 * these without the internal DocSnapshot type having to become part of the
	 * API. An entry that is no longer on the stack — already undone past, or
	 * dropped by the 50-entry cap — leaves the document where it is.
	 */
	entry: object;
};

/**
 * Update text edit action - updates text during editing. The editor reports the
 * whole edited body as it reads back off its surface, styling included
 * (readEditableRichText), so the draft holds exactly what is on screen.
 */
export type UpdateTextEditAction = {
	type: "UPDATE_TEXT_EDIT";
	text: RichText;
};

/**
 * Update text edit selection action - records what the open editor has selected,
 * so styling can address that stretch of the text (readOpenTextEditForStyle).
 */
export type UpdateTextEditSelectionAction = {
	type: "UPDATE_TEXT_EDIT_SELECTION";
	/** UTF-16 offsets into the text being edited; collapsed (start === end) for a plain caret. */
	selection: { start: number; end: number };
};

/**
 * End text edit action - ends text editing with commit or cancel
 */
export type EndTextEditAction = {
	type: "END_TEXT_EDIT";
	commit: boolean; // true: commit, false: cancel
};

/**
 * Step text edit action - Tab / Shift+Tab inside the editor of a shape whose
 * text slots form a cycle (getTextSlotCycle), or Tab on the last slot of one
 * that grows past it (extendPastLastTextSlot), its sole slot included: commits
 * the draft into the slot being edited, moves the slot selection one step along
 * the cycle (selectAdjacentTextSlot) or onto the grown slots, and opens the
 * editor on the slot it lands on, as Enter would. Leaves the state as it is for
 * any other session.
 */
export type StepTextEditAction = {
	type: "STEP_TEXT_EDIT";
	/** 1 for the next slot, -1 for the previous; wraps at either end. */
	step: 1 | -1;
};

/**
 * Style intent action - states one style edit of the selection, with live
 * preview and commit, from every surface that fires no gesture: the ObjectMenu's
 * number input and keyboard-driven slider and the properties sidebar's
 * callback-writing controls. The format toggles are commands instead
 * (ToggleTextFormatCommands), whatever raises them.
 *
 * The first of the four property routes, and the only one whose payload is
 * already in the shape the layer below takes: the intent reaches
 * `applyStyleIntent` as it stands, the names and strings the DOM carries having
 * been read (toStyleIntent) by whoever held them.
 */
export type StyleIntentAction = {
	type: "STYLE_INTENT";
	/** What to reflect: one of the core kinds with its value, or a name a shape declared for itself (ExtraStyleIntent). */
	intent: StyleIntent;
	/** true: recorded in history (blur/Enter), false: preview only */
	commit: boolean;
	/**
	 * true: merge this commit with the preceding one for the same intent kind and
	 * selection into a single undo entry (slider key repeat). Ignored when
	 * `commit` is false. Omitted means every commit is its own entry.
	 */
	coalesceHistory?: boolean;
};

/**
 * The five numbers a properties sidebar states about the selection's frame: its
 * top-left corner in world coordinates, its size, and its rotation.
 */
export type TransformProperty = "x" | "y" | "width" | "height" | "rotation";

/**
 * Transform property update action - states one number of the selection's frame
 * outright, where the transform handles would have dragged it there.
 *
 * The sibling of {@link StyleIntentAction} for the geometry no StyleIntent
 * names: the frame it edits is the selected object's, or the
 * multiSelectGroup's for a multi-selection, and the result matches the
 * corresponding drag (groups scale their children, connectors follow, a height
 * stated by hand stops following the text).
 */
export type TransformPropertyUpdateAction = {
	type: "TRANSFORM_PROPERTY_UPDATE";
	property: TransformProperty;
	/** World units; `rotation` in degrees. Non-finite, and a non-positive size, leave the state alone. */
	value: number;
	/**
	 * true: recorded in history (blur/Enter) — also when the frame already holds
	 * the value, since the preview that preceded the commit is what put it there;
	 * false: preview only
	 */
	commit: boolean;
	/**
	 * true: merge this commit with the preceding one for the same property and
	 * selection into a single undo entry (spinner key repeat). Ignored when
	 * `commit` is false. Omitted means every commit is its own entry.
	 */
	coalesceHistory?: boolean;
};

/**
 * The document's own settings the properties sidebar states, as opposed to the
 * selection's, each with the value it takes. The `view.*` entries name one part
 * of the display declaration (`CanvasDoc.view`) apiece, and padding one side
 * apiece, and the `meta.*` entries one field of the document's note
 * (`CanvasDoc.meta`) apiece, so each field of the Canvas section is its own
 * property — and its own undo coalescing run.
 */
export type DocumentPropertyValueMap = {
	/** The document's name; null or `""` drops the field (and `meta` with it once nothing is left). */
	"meta.name": string | null;
	/** What the document is about, as multi-line text; null or `""` drops the field. */
	"meta.description": string | null;
	/** A literal CSS color, or null to drop the field so the host theme decides again. */
	background: string | null;
	/** How the view is framed on open, or null to leave it to the host. */
	"view.open": ViewOpenMode | null;
	/** Whether panning is walled in, or null for the endless board. */
	"view.scroll": ViewScrollMode | null;
} & {
	/** World px of 0 or more; 0 drops the side, as the headless `setView` op does. */
	[Side in keyof ViewPaddingDoc as `view.padding.${Side}`]-?: number;
};

/** Names a setting of {@link DocumentPropertyValueMap}. */
export type DocumentProperty = keyof DocumentPropertyValueMap;

/**
 * One document setting paired with a value of the type it takes, as a union
 * discriminated by `property` so a switch on it narrows `value` too.
 */
export type DocumentPropertyUpdate<
	P extends DocumentProperty = DocumentProperty,
> = {
	[Property in P]: {
		property: Property;
		value: DocumentPropertyValueMap[Property];
	};
}[P];

/**
 * Document property update action - states a setting of the document itself,
 * which is what the properties sidebar offers while nothing is selected.
 *
 * The third property route beside {@link StyleIntentAction} and
 * {@link TransformPropertyUpdateAction}, and the only one whose target is not a
 * selection: it mirrors the headless `setBackground` / `setView` / `setMeta` ops, down to
 * `null` meaning "drop the field and let the host decide" rather than "set it to
 * some default".
 */
export type DocumentPropertyUpdateAction = DocumentPropertyUpdate & {
	type: "DOCUMENT_PROPERTY_UPDATE";
	/**
	 * true: recorded in history (a swatch, blur/Enter) — also when the value is
	 * already set, since a preview may have put it there; false: preview only
	 */
	commit: boolean;
	/**
	 * true: merge this commit with the preceding one for the same property into a
	 * single undo entry. Ignored when `commit` is false. Omitted means every commit
	 * is its own entry.
	 */
	coalesceHistory?: boolean;
};

/**
 * The fields of an object's `meta` the properties sidebar states: the note that
 * travels with the object in the document, which nothing is drawn from.
 */
export type MetaProperty = "name" | "description";

/**
 * Meta property update action - states one of the selected object's meta fields.
 *
 * The fourth property route beside {@link StyleIntentAction},
 * {@link TransformPropertyUpdateAction} and {@link DocumentPropertyUpdateAction}.
 * Its target is the one object the sidebar names — a single selected object, or
 * the selected connector — and never a selected group's descendants: a group
 * carries a note of its own.
 */
export type MetaPropertyUpdateAction = {
	type: "META_PROPERTY_UPDATE";
	property: MetaProperty;
	/**
	 * The text to state, or null to drop the field. An empty string drops it too,
	 * so an emptied field leaves no `meta: { name: "" }` behind in the document.
	 */
	value: string | null;
	/**
	 * true: recorded in history (blur / Enter) — also when the field already holds
	 * the value, since the preview that preceded the commit is what put it there;
	 * false: preview only
	 */
	commit: boolean;
	/**
	 * true: merge this commit with the preceding one for the same property and
	 * selection into a single undo entry. Ignored when `commit` is false. Omitted
	 * means every commit is its own entry.
	 */
	coalesceHistory?: boolean;
};

/**
 * Paste action - applies clipboard data to canvas state
 */
export type PasteAction = {
	type: "PASTE";
	data: ClipboardData;
};

/**
 * Places image files the user dropped or picked as `image` objects, all in one
 * undo entry. Left alone in preview and while a drag is open: useImagePlacement
 * waits a drag out before it dispatches.
 */
export type PlaceImagesAction = {
	type: "PLACE_IMAGES";
	/** The images to place, bottom first. */
	images: readonly {
		/** What the document names the file by (see ImageExtraDoc). */
		src: string;
		/** The image's own size in px; a side of 0 when it states none. */
		naturalSize: Dimensions;
	}[];
	/** Where the first image's center goes, in world coordinates. */
	center: Point;
};

/**
 * Re-measure action - re-derives every content-sized box against the fonts as
 * they now resolve. Dispatched when web fonts finish loading, which changes what
 * a family measures without changing the family (see useFontsLoadedNonce).
 */
export type RemeasureTextAction = {
	type: "REMEASURE_TEXT";
};

/**
 * Close context menu action - clears the context menu without any other change.
 * Used by callback menu items (paste with an empty clipboard, addImage) that
 * bypass the gesture system and would otherwise leave the menu open.
 */
export type CloseContextMenuAction = {
	type: "CLOSE_CONTEXT_MENU";
};

/**
 * Close modal action - clears the open modal (export dialog / shortcut help).
 * An action rather than a command because ShortcutHelpModal lists the command
 * registry: a "close the modal" command would show up in that list.
 */
export type CloseModalAction = {
	type: "CLOSE_MODAL";
};

/**
 * Closes the stencil bar's "Other shapes" popover and changes nothing else.
 * Dispatched by Escape (useCloseOtherShapesPopoverOnEscape), which must not
 * step the selection back the way EscapeSelectionCommand would.
 */
export type CloseOtherShapesPopoverAction = {
	type: "CLOSE_OTHER_SHAPES_POPOVER";
};

/**
 * Closes the ObjectMenu's open section and changes nothing else. Dispatched by the
 * link field as it is done with (Enter, Escape, Remove), and by the link and
 * highlight sections once their text is gone (useCloseSectionWithoutText).
 */
export type CloseObjectMenuSectionAction = {
	type: "CLOSE_OBJECT_MENU_SECTION";
};

/**
 * Lowers the standing request for the link field's focus
 * (`linkFieldFocusRequest`). Dispatched by the field that has just taken it.
 */
export type LinkFieldFocusedAction = {
	type: "LINK_FIELD_FOCUSED";
};

/**
 * Cancels the drag under way, as far as its kind can be undone: only a marquee
 * today, whose selection goes back to what it started from (other kinds leave
 * the state as it is). Dispatched by Escape (useKeyboardShortcuts). Not a
 * commit, so nothing is recorded in the history.
 */
export type CancelDragAction = {
	type: "CANCEL_DRAG";
};

/**
 * Union of all canvas actions
 */
export type CanvasAction =
	| GestureAction
	| ContainerResizeAction
	| SyncExternalAction
	| LoadDocumentAction
	| SetCameraAction
	| SetViewportAction
	| SetSelectionAction
	| SetHostViewOnlyAction
	| SetPanKeyHeldAction
	| CommandAction
	| RunPendingCommandAction
	| RevertHistoryAction
	| UpdateTextEditAction
	| UpdateTextEditSelectionAction
	| EndTextEditAction
	| StepTextEditAction
	| StyleIntentAction
	| TransformPropertyUpdateAction
	| DocumentPropertyUpdateAction
	| MetaPropertyUpdateAction
	| PasteAction
	| PlaceImagesAction
	| RemeasureTextAction
	| CloseContextMenuAction
	| CloseModalAction
	| CloseOtherShapesPopoverAction
	| CloseObjectMenuSectionAction
	| LinkFieldFocusedAction
	| CancelDragAction;

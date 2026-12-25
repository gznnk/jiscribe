import type { RichText, ObjectTextStyleDefaultsRegistry } from "@jiscribe/doc";
import { isFrame } from "@jiscribe/geometry";
import type { BoundingBox, Rect } from "@jiscribe/geometry";
import { memo } from "react";

import { TEXT_SLOT_PART_KIND } from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type {
	ObjectPartKindRegistry,
	ObjectPartPlacementTransform,
} from "../../../../rendering/objects/registry/ObjectPartKindRegistry";
import type { ObjectState } from "../../../../states/objects/base/ObjectState";
import type { TextStyleState } from "../../../../states/objects/base/TextStyleState";
import type { CanvasControllerState } from "../../../CanvasTypes";
import { useCanvasRegistries } from "../../../registries/CanvasRegistriesContext";
import type { TextFormat } from "../../../style/TextFormat";
import { readOpenTextEdit } from "../../../textEdit/readOpenTextEdit";
import { resolveTextEditLineBreaks } from "../ObjectTextEditLineBreaksRegistry";
import type { ObjectTextEditLineBreaksResolver } from "../ObjectTextEditLineBreaksTypes";
import { resolveTextEditOverflow } from "../ObjectTextEditOverflowRegistry";
import type {
	ObjectTextEditOverflowResolver,
	TextEditOverflow,
} from "../ObjectTextEditOverflowTypes";
import { TextEditor } from "../TextEditor";

/** Handlers that report editor input, caret and exit to the parent (Canvas). Common across all types. */
type EditorHandlers = {
	/** The edited body, as the editor reads it back with its styling. */
	onChange: (text: RichText) => void;
	onEscape: () => void;
	/** Cmd+Enter / Ctrl+Enter in the editor: commit and close, as a press outside does. */
	onCommit: () => void;
	/** Where the caret moved to, in world coordinates (see useRevealTextEditCaret). */
	onCaretMove: (caretWorldBox: BoundingBox) => void;
	/** What the editor has selected, for the styling that addresses a stretch of the text. */
	onSelectionChange: (selection: { start: number; end: number }) => void;
	/** A text format's keystroke over that selection. */
	onToggleFormat: (format: TextFormat) => void;
	/** The highlight command's keystroke over that selection. */
	onToggleHighlight: () => void;
	/** The link command's keystroke over that selection. */
	onEditLink: () => void;
	/** Tab (1) / Shift+Tab (-1) in the editor: step to the adjacent slot (nothing for an object with one). */
	onTab: (step: 1 | -1) => void;
};

/**
 * Where the editor for one slot is laid: the slot's place on the canvas as its
 * registered kind answers it (ObjectPartKindRegistry.resolvePlacement), the same box the overlay draws
 * the text in and the part outline traces.
 *
 * @param overflow - The slot's resolved overflow; a growing slot of an owner with a transformed box may extend to the owner's bottom edge, any other is capped at its region
 * @returns The placement, or null when the slot has no place (no kind
 *   registered, or a connector whose path does not resolve)
 */
const placeTextEditor = (
	target: ObjectState & TextStyleState,
	slotId: string,
	objects: CanvasControllerState["objects"],
	objectPartKind: Pick<ObjectPartKindRegistry, "resolvePlacement">,
	overflow: TextEditOverflow,
): {
	region: Rect;
	transform: ObjectPartPlacementTransform;
	/** How far a growing editor may extend from the region's top edge (local px). */
	growLimit: number;
} | null => {
	const placement = objectPartKind.resolvePlacement(
		target,
		TEXT_SLOT_PART_KIND,
		slotId,
		objects,
	);
	if (placement === null) {
		return null;
	}
	const { region, transform } = placement;
	return {
		region,
		transform,
		growLimit:
			overflow === "grow" && isFrame(target)
				? // From the region's top edge down to the shape's bottom edge (local
					// coordinates, origin at the shape center). A region already at or
					// below that edge yields 0 rather than a negative length.
					Math.max(target.height / 2 - region.y, 0)
				: region.height,
	};
};

/**
 * Renders the text editor for one slot of an object that has text (a rect's
 * body, a record's row, a connector's label), overlaid on that slot's region
 * (placeTextEditor).
 * The typography is the edited slot's, resolved against the type's own
 * defaults exactly as the overlay resolves it, so the editor matches the overlay
 * it replaces.
 *
 * @param target - The object being edited (carries geometry, and the slot content
 *   with the draft already grafted in, so the editor is placed on the box as it
 *   now stands rather than as it was committed)
 * @param objects - The draft-grafted objects `target` was read from, handed to a
 *   kind placing its slot against other objects (ObjectPartKindDefinition.place)
 * @param slotId - The slot being edited; a key of `target.text`
 * @param richText - The draft body the editor draws, handed back verbatim from
 *   the editing session so the editor's own prediction of it always matches
 *   (a slot read would drop what rows cannot hold and read back differently)
 * @param handlers - Input and exit handlers
 * @param textStyleDefaults - Per-canvas ObjectTextStyleDefaultsRegistry, so a field
 *   the slot leaves unset is drawn with the same value the overlay uses
 * @param objectPartKind - Per-canvas ObjectPartKindRegistry, asked where the slot sits (resolvePlacement); a type with no `"textSlot"` kind registered gets no editor
 * @param textEditOverflowResolver - Per-type resolver from ObjectTextEditOverflowRegistry. Omitted = the slot scrolls
 * @param textEditLineBreaksResolver - Per-type resolver from ObjectTextEditLineBreaksRegistry. Omitted = the slot takes line breaks
 * @returns The text editor, or null when the slot has no place
 */
function renderTextEditor(
	target: ObjectState & TextStyleState,
	objects: CanvasControllerState["objects"],
	slotId: string,
	richText: RichText,
	handlers: EditorHandlers,
	textStyleDefaults: ObjectTextStyleDefaultsRegistry,
	objectPartKind: Pick<ObjectPartKindRegistry, "resolvePlacement">,
	textEditOverflowResolver?: ObjectTextEditOverflowResolver,
	textEditLineBreaksResolver?: ObjectTextEditLineBreaksResolver,
): React.ReactElement | null {
	const overflow = resolveTextEditOverflow(slotId, textEditOverflowResolver);
	const placement = placeTextEditor(
		target,
		slotId,
		objects,
		objectPartKind,
		overflow,
	);
	if (placement === null) {
		return null;
	}
	const { region: textRegion, transform, growLimit } = placement;
	const style = textStyleDefaults.resolveTextSlotStyle(
		target.type,
		slotId,
		target.text?.[slotId],
	);
	// Keyed by the slot so a Tab onto the next one mounts a fresh editor, which
	// takes the focus and places the caret as an editor opened by Enter does.
	return (
		<TextEditor
			key={`${target.id}/${slotId}`}
			objectId={target.id}
			richText={richText}
			cx={transform.cx}
			cy={transform.cy}
			x={textRegion.x}
			y={textRegion.y}
			width={textRegion.width}
			height={textRegion.height}
			scaleX={transform.scaleX ?? 1}
			scaleY={transform.scaleY ?? 1}
			rotation={transform.rotation ?? 0}
			overflow={overflow}
			lineBreaks={resolveTextEditLineBreaks(slotId, textEditLineBreaksResolver)}
			growLimit={growLimit}
			textAlign={style.textAlign}
			verticalAlign={style.verticalAlign}
			fontColor={style.fontColor}
			fontSize={style.fontSize}
			fontFamily={style.fontFamily}
			fontWeight={style.fontWeight}
			fontStyle={style.fontStyle}
			textDecoration={style.textDecoration}
			onChange={handlers.onChange}
			onSelectionChange={handlers.onSelectionChange}
			onToggleFormat={handlers.onToggleFormat}
			onToggleHighlight={handlers.onToggleHighlight}
			onEditLink={handlers.onEditLink}
			onEscape={handlers.onEscape}
			onCommit={handlers.onCommit}
			onTab={handlers.onTab}
			onCaretMove={handlers.onCaretMove}
		/>
	);
}

type TextEditorLayerProps = {
	/** The canvas's `mode`; anything but a text edit draws no editor. */
	mode: CanvasControllerState["mode"];
	/** Who the session belongs to; the object and the slot are read off it (readOpenTextEdit). */
	selection: CanvasControllerState["selection"];
	objects: CanvasControllerState["objects"];
	/** The edited body, as the editor reads it back with its styling. */
	onTextChange: (text: RichText) => void;
	onEscape: () => void;
	/** Cmd+Enter / Ctrl+Enter in the editor: commit and close, as a press outside does. */
	onCommit: () => void;
	/** Where the caret moved to, in world coordinates (see useRevealTextEditCaret). */
	onCaretMove: (caretWorldBox: BoundingBox) => void;
	/** What the editor has selected, for the styling that addresses a stretch of the text. */
	onSelectionChange: (selection: { start: number; end: number }) => void;
	/** A text format's keystroke over that selection. */
	onToggleFormat: (format: TextFormat) => void;
	/** The highlight command's keystroke over that selection. */
	onToggleHighlight: () => void;
	/** The link command's keystroke over that selection. */
	onEditLink: () => void;
	/** Tab (1) / Shift+Tab (-1) in a shape's editor: commit, step to the adjacent slot, edit it. */
	onTab: (step: 1 | -1) => void;
};

/**
 * If there is an active text-editing session, renders the editor over the slot it is open on.
 * The render-side counterpart of commitTextEditIfNeeded on the commit side.
 */
const TextEditorLayerComponent: React.FC<TextEditorLayerProps> = ({
	mode,
	selection,
	objects,
	onTextChange,
	onEscape,
	onCommit,
	onCaretMove,
	onSelectionChange,
	onToggleFormat,
	onToggleHighlight,
	onEditLink,
	onTab,
}) => {
	const registries = useCanvasRegistries();

	if (mode.kind !== "textEdit") {
		return null;
	}
	const openEdit = readOpenTextEdit({ mode, selection, objects });
	if (openEdit === null) {
		return null;
	}

	const handlers: EditorHandlers = {
		onChange: onTextChange,
		onEscape,
		onCommit,
		onCaretMove,
		onSelectionChange,
		onToggleFormat,
		onToggleHighlight,
		onEditLink,
		onTab,
	};

	return renderTextEditor(
		openEdit.object,
		objects,
		openEdit.textSlotId,
		openEdit.draft.text,
		handlers,
		registries.objectTextStyleDefaults,
		registries.objectPartKind,
		registries.objectTextEditOverflow.get(openEdit.object.type),
		registries.objectTextEditLineBreaks.get(openEdit.object.type),
	);
};

export const TextEditorLayer = memo(TextEditorLayerComponent);

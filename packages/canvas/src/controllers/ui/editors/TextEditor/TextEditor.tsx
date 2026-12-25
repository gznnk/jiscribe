import {
	DEFAULT_FONT_FAMILY,
	isSameRichText,
	TEXT_STYLE_FALLBACK,
} from "@jiscribe/doc";
import type { RichText, TextAlign, VerticalAlign } from "@jiscribe/doc";
import type { BoundingBox } from "@jiscribe/geometry";
import {
	calcAffineTransformedPoint,
	calcPolyBoundingBox,
	degreesToRadians,
} from "@jiscribe/geometry";
import type React from "react";
import { memo, useCallback, useEffect, useLayoutEffect, useRef } from "react";

import { TEXT_EDITOR_FOCUS_SCOPE_SELECTOR } from "./TextEditorFocusScope";
import { EditableTextSurface, TextEditorWrapper } from "./TextEditorStyled";
import { createSvgTransform } from "../../../../rendering/objects/utils/createSvgTransform";
import { resolveAutoColor } from "../../../../rendering/objects/utils/resolveAutoColor";
import { verticalAlignToAlignItems } from "../../../../rendering/objects/utils/verticalAlignToAlignItems";
import { isCommitTextEditShortcut } from "../../../commands/text/CommitTextEditCommand";
import { isEditLinkShortcut } from "../../../commands/text/EditLinkCommand";
import { isToggleHighlightShortcut } from "../../../commands/text/ToggleHighlightCommand";
import { findTextFormatByShortcut } from "../../../commands/text/ToggleTextFormatCommands";
import { NOTICE_DETAILS_SELECTOR } from "../../../notices/noticeDetailsElement";
import type { TextFormat } from "../../../style/TextFormat";
import { useCaretReporter } from "../hooks/useCaretReporter";
import type { TextEditLineBreaks } from "../ObjectTextEditLineBreaksTypes";
import type { TextEditOverflow } from "../ObjectTextEditOverflowTypes";
import {
	hasUnexpectedMarkup,
	readEditableRichText,
	readEditableSelection,
	renderEditableRichText,
	setEditableSelection,
	syncTrailingLineMarkers,
} from "../utils/editableTextDom";
import type { CaretTarget } from "../utils/measureCaretInSurface";
import type { CaretLocalRect } from "../utils/readCaretLocalRect";

/**
 * The browser's own rich-text edits, which reach an editable surface from the
 * context menu and the mobile text toolbar. They would write markup of their own,
 * so each is answered with the editor's own formatting instead.
 */
const FORMAT_INPUT_TYPES: Record<string, TextFormat | undefined> = {
	formatBold: "bold",
	formatItalic: "italic",
	formatUnderline: "underline",
	formatStrikeThrough: "strikethrough",
};

/** A stretch of the edited text, in UTF-16 offsets; what the editor reports and restores. */
type TextSelection = { start: number; end: number };

/**
 * What takes the focus itself inside a focus scope: the controls that are typed
 * into, and a notice's details, whose text is selected with the pointer. A press on
 * anything else there leaves it on the editor.
 */
const FOCUS_TAKING_SELECTOR = `input, textarea, select, ${NOTICE_DETAILS_SELECTOR}`;

/**
 * Keeps a press on a link in the edited text from opening it. The browser opens
 * none inside an editable element, but a host may on its own (a VSCode webview
 * opens the link under any click its document hears), so the click does not leave
 * the surface.
 */
const suppressLinkClick = (event: MouseEvent): void => {
	if (event.target instanceof Element && event.target.closest("a") !== null) {
		event.preventDefault();
		event.stopPropagation();
	}
};

type TextEditorProps = {
	objectId: string;
	/** The body being edited, draft included: drawn as its runs, and the styling the editor carries over as it is typed into */
	richText: RichText;
	cx: number;
	cy: number;
	/** Text region top-left X, in the coordinates the cx / cy / scale / rotation below carry to the canvas (ObjectPartKindRegistry.resolvePlacement) */
	x: number;
	/** Text region top-left Y, in the same coordinates as `x` */
	y: number;
	/** Text region width (ObjectPartKindRegistry.resolvePlacement) */
	width: number;
	/** Text region height (ObjectPartKindRegistry.resolvePlacement); a cap when `overflow` is "scroll", a minimum when it is "grow" */
	height: number;
	scaleX: number;
	scaleY: number;
	rotation: number;
	/** What happens when the typed text outgrows `height` (see ObjectTextEditOverflowRegistry) */
	overflow: TextEditOverflow;
	/** How far a "grow" editor may extend, in local px from the region's top edge (the shape's bottom edge); never negative, ignored when `overflow` is "scroll" */
	growLimit: number;
	/** Whether Enter / Shift+Enter / a paste may put a line break in the text (see TextEditLineBreaks for what "reject" does instead) */
	lineBreaks: TextEditLineBreaks;
	/** Horizontal alignment; resolved against the shape type's defaults by the caller, else TEXT_STYLE_FALLBACK. */
	textAlign?: TextAlign;
	verticalAlign?: VerticalAlign;
	fontColor?: string;
	fontSize?: number;
	fontFamily?: string;
	fontWeight?: string;
	fontStyle?: string;
	textDecoration?: string;
	/** The edited body, read back from the surface with its styling (readEditableRichText). */
	onChange: (text: RichText) => void;
	/** What the editor has selected, reported on every edit and caret move. */
	onSelectionChange?: (selection: TextSelection) => void;
	/** A text format's keystroke (findTextFormatByShortcut), the selection it acts on reported first; the browser's own formatting is already cancelled. */
	onToggleFormat?: (format: TextFormat) => void;
	/** The highlight command's keystroke, on the same terms as `onToggleFormat`. */
	onToggleHighlight?: () => void;
	/** The link command's keystroke, outside an IME composition, the selection it acts on reported first; the browser's own handling is already cancelled. */
	onEditLink?: () => void;
	onEscape?: () => void;
	/** Cmd+Enter on a Mac, Ctrl+Enter elsewhere (CommitTextEditCommand), and plain Enter when `lineBreaks` is "reject"; outside an IME composition, the browser's own handling already cancelled. Omitted = the keystroke is swallowed. */
	onCommit?: () => void;
	/** Tab (1) or Shift+Tab (-1), outside an IME composition; the browser's focus move is already cancelled. Omitted = the keystroke is swallowed. */
	onTab?: (step: 1 | -1) => void;
	/** Where the caret moved to, in world coordinates; reported on every edit and caret move. */
	onCaretMove?: (caretWorldBox: BoundingBox) => void;
};

const TextEditorComponent: React.FC<TextEditorProps> = ({
	richText,
	cx,
	cy,
	x,
	y,
	width,
	height,
	scaleX,
	scaleY,
	rotation,
	overflow,
	growLimit,
	lineBreaks,
	textAlign = TEXT_STYLE_FALLBACK.textAlign,
	verticalAlign = TEXT_STYLE_FALLBACK.verticalAlign,
	fontColor = TEXT_STYLE_FALLBACK.fontColor,
	fontSize = TEXT_STYLE_FALLBACK.fontSize,
	fontFamily = DEFAULT_FONT_FAMILY,
	fontWeight = TEXT_STYLE_FALLBACK.fontWeight,
	fontStyle = TEXT_STYLE_FALLBACK.fontStyle,
	textDecoration = TEXT_STYLE_FALLBACK.textDecoration,
	onChange,
	onSelectionChange,
	onToggleFormat,
	onToggleHighlight,
	onEditLink,
	onEscape,
	onCommit,
	onTab,
	onCaretMove,
}) => {
	// Resolve auto (theme-following) to the theme foreground (ink). Use the same
	// resolver as the rendering-side TextOverlay so the color matches (issue #38).
	const resolvedColor = resolveAutoColor(fontColor, "ink");

	// The caret rides the same transform as the wrapper, one region offset further
	// in, so its world box is the local segment put through the shape's matrix.
	const calcCaretWorldBox = useCallback(
		(caret: CaretLocalRect) => {
			const rotationRad = degreesToRadians(rotation);
			const toWorld = (localY: number) =>
				calcAffineTransformedPoint(
					x + caret.x,
					y + localY,
					scaleX,
					scaleY,
					rotationRad,
					cx,
					cy,
				);
			return calcPolyBoundingBox([
				toWorld(caret.y),
				toWorld(caret.y + caret.height),
			]);
		},
		[x, y, scaleX, scaleY, rotation, cx, cy],
	);

	// The body the surface is drawing. Null until the first layout effect fills it;
	// from then on it is this editor's prediction of what the editing state holds,
	// which is what tells the echo of a keystroke from a change made elsewhere.
	const shownRichText = useRef<RichText | null>(null);
	// The newest body, for the sync a composition postpones.
	const incomingRichText = useRef(richText);
	const isComposing = useRef(false);
	const isSyncDeferred = useRef(false);
	// Reported rather than read on demand, because the styling that applies to it
	// runs in the reducer, which cannot reach the DOM. Only changes are sent: this
	// also runs on every render, and a dispatch per render would not settle.
	const reportedSelection = useRef<TextSelection | null>(null);
	// The frame the focus is taken back on, held so it can be dropped when the
	// session ends before it runs.
	const refocusFrame = useRef<number | null>(null);

	const readCaretTarget = useCallback(
		(surface: HTMLDivElement): CaretTarget | null => {
			const selection = readEditableSelection(surface);
			if (!selection) {
				return null;
			}
			// The drawn body, not the incoming one: the caret has to be measured
			// against the runs the surface is laying out right now.
			return {
				caretIndex: selection.caretIndex,
				text: shownRichText.current ?? "",
			};
		},
		[],
	);

	const { surfaceRef, wrapperRef, reportCaret } = useCaretReporter({
		onCaretMove,
		calcCaretWorldBox,
		readCaretTarget,
	});

	const reportSelection = useCallback(() => {
		const surface = surfaceRef.current;
		if (
			!surface ||
			!onSelectionChange ||
			surface !== surface.ownerDocument.activeElement
		) {
			return;
		}
		const selection = readEditableSelection(surface);
		if (!selection) {
			return;
		}
		const previous = reportedSelection.current;
		if (
			previous !== null &&
			previous.start === selection.start &&
			previous.end === selection.end
		) {
			return;
		}
		const reported = { start: selection.start, end: selection.end };
		reportedSelection.current = reported;
		onSelectionChange(reported);
	}, [onSelectionChange, surfaceRef]);

	// The frame the document's selectionchange queues its reports on, so a
	// selection dragged with the mouse renders the controller tree once per frame
	// rather than once per pointer move.
	const queuedReportFrame = useRef<number | null>(null);

	/**
	 * Reports the selection now, running the queued frame's reports with it rather
	 * than leaving them to land after the edit that follows this call.
	 */
	const reportSelectionNow = useCallback(() => {
		const queuedFrame = queuedReportFrame.current;
		if (queuedFrame === null) {
			reportSelection();
			return;
		}
		cancelAnimationFrame(queuedFrame);
		queuedReportFrame.current = null;
		reportSelection();
		reportCaret();
	}, [reportSelection, reportCaret]);

	/** Draws a body on the surface and puts the selection back, since rebuilding drops it. */
	const drawOnSurface = useCallback(
		(
			surface: HTMLDivElement,
			text: RichText,
			selection: TextSelection | null,
		) => {
			renderEditableRichText(surface, text);
			shownRichText.current = text;
			if (selection && surface === surface.ownerDocument.activeElement) {
				setEditableSelection(surface, selection.start, selection.end);
			}
		},
		[],
	);

	// Uncontrolled while typing: the browser owns the surface, and it is redrawn
	// only when the arriving body differs from the one it shows. The echo of a
	// keystroke must not redraw it — that would drop the caret and cut an IME
	// composition short — while a change made elsewhere (a format toggle, the text
	// menus, an undo) has to land, and takes the reported selection with it.
	useLayoutEffect(() => {
		incomingRichText.current = richText;
		const surface = surfaceRef.current;
		if (!surface) {
			return;
		}
		if (isComposing.current) {
			isSyncDeferred.current = true;
			return;
		}
		const shown = shownRichText.current;
		if (shown !== null && isSameRichText(shown, richText)) {
			return;
		}
		drawOnSurface(surface, richText, reportedSelection.current);
	}, [richText, drawOnSurface, surfaceRef]);

	// After the content above, so the caret is measured against the laid-out box.
	useLayoutEffect(reportCaret);
	useLayoutEffect(reportSelection);

	// The menus that style the text being edited are focus scopes
	// (TextEditorFocusScope). A press on one of their controls is kept from taking
	// the focus: the selection it styles lives in this editor, and a blur would
	// also drop the caret the user types back into. Both events are prevented
	// (see PropertyNumberField's keepFocus for why).
	// The fields that are typed into do take the focus, until Enter blurs them or
	// the dropdown that holds them closes, and so do a notice's details until they
	// close. Focus then lands nowhere, leaving the open session without a caret, so
	// it is taken back here — with the stretch the styling landed on selected
	// again, so the next value styles the same characters and the user sees which.
	useEffect(() => {
		const surface = surfaceRef.current;
		if (!surface) {
			return;
		}
		const ownerDocument = surface.ownerDocument;
		const handlePress = (event: Event) => {
			const pressed = event.target;
			if (
				pressed instanceof Element &&
				pressed.closest(TEXT_EDITOR_FOCUS_SCOPE_SELECTOR) !== null &&
				pressed.closest(FOCUS_TAKING_SELECTOR) === null
			) {
				event.preventDefault();
			}
		};
		const handleFocusOut = (event: FocusEvent) => {
			const from = event.target;
			if (
				event.relatedTarget !== null ||
				!(from instanceof HTMLElement) ||
				from.closest(TEXT_EDITOR_FOCUS_SCOPE_SELECTOR) === null
			) {
				return;
			}
			if (refocusFrame.current !== null) {
				cancelAnimationFrame(refocusFrame.current);
			}
			// One frame later, not here: the keystroke that gave the control up still
			// has its default action to run, and that runs on whatever holds the focus
			// by then — an editable surface answers the Enter committing the font size
			// by replacing the selection with a newline.
			refocusFrame.current = requestAnimationFrame(() => {
				refocusFrame.current = null;
				// Anything else that took the focus in the meantime keeps it: the press
				// that ended the session is one of them. The canvas root is not one —
				// it reclaims whatever falls to the body to keep the shortcuts alive
				// (useCanvasFocusScope), and holding an ancestor is the state this is
				// here to resolve.
				const active = ownerDocument.activeElement;
				if (
					active === surface ||
					(active !== null &&
						active !== ownerDocument.body &&
						!active.contains(surface))
				) {
					return;
				}
				const selection = reportedSelection.current;
				if (selection !== null) {
					setEditableSelection(surface, selection.start, selection.end);
				}
				surface.focus({ preventScroll: true });
			});
		};
		ownerDocument.addEventListener("pointerdown", handlePress, true);
		ownerDocument.addEventListener("mousedown", handlePress, true);
		ownerDocument.addEventListener("focusout", handleFocusOut);
		return () => {
			ownerDocument.removeEventListener("pointerdown", handlePress, true);
			ownerDocument.removeEventListener("mousedown", handlePress, true);
			ownerDocument.removeEventListener("focusout", handleFocusOut);
			if (refocusFrame.current !== null) {
				cancelAnimationFrame(refocusFrame.current);
				refocusFrame.current = null;
			}
		};
	}, [surfaceRef]);

	const handleInput = useCallback(() => {
		const surface = surfaceRef.current;
		if (!surface) {
			return;
		}
		// The surface is the source of truth for what the edit did to the styling:
		// whichever span Chrome put the typed characters into is what they are
		// drawn with, so that is what the editing state has to hold. Predicting the
		// styling instead diverges wherever Chrome's rules differ from the
		// prediction, and every divergence is a commit that changes the text's look.
		const edited = readEditableRichText(surface);
		shownRichText.current = edited;
		// Chrome answers some edits with markup that draws something other than what
		// the surface reads back as, so it is redrawn from what was read (see
		// hasUnexpectedMarkup). Mid composition the redraw waits for
		// handleCompositionEnd.
		if (!isComposing.current && hasUnexpectedMarkup(surface)) {
			drawOnSurface(surface, edited, readEditableSelection(surface));
		} else {
			syncTrailingLineMarkers(surface);
		}
		onChange(edited);
	}, [onChange, drawOnSurface, surfaceRef]);

	const handleBeforeInput = useCallback(
		(event: InputEvent) => {
			const format = FORMAT_INPUT_TYPES[event.inputType];
			if (format !== undefined && onToggleFormat) {
				event.preventDefault();
				// As in handleKeyDown: the stretch being styled is whatever is selected
				// now, which the queued selectionchange may not have reported yet.
				reportSelectionNow();
				onToggleFormat(format);
				return;
			}
			if (
				lineBreaks === "reject" &&
				(event.inputType === "insertParagraph" ||
					event.inputType === "insertLineBreak")
			) {
				event.preventDefault();
				// The slot is one row tall, so Enter has nothing to add to it; it is
				// also what opened the slot from a pick, so it closes it the same way.
				if (event.inputType === "insertParagraph" && !isComposing.current) {
					onCommit?.();
				}
				return;
			}
			if (event.inputType === "insertParagraph") {
				// Enter has to put a "\n" in the text rather than split the surface into
				// blocks. Under `white-space: pre-wrap` insertLineBreak inserts the
				// newline as a character, and going through the browser keeps the edit
				// on its own undo stack.
				event.preventDefault();
				(event.target as HTMLElement).ownerDocument.execCommand(
					"insertLineBreak",
				);
				return;
			}
			if (
				event.inputType === "deleteByDrag" ||
				event.inputType === "insertFromDrop"
			) {
				// A drop lands where it was dropped rather than in the selection the
				// editing state tracks, and brings the dragged markup with it. The two
				// are cancelled as a pair because Chrome splits a drag-move into them,
				// deleteByDrag first: cancelling the insert alone leaves the delete to
				// run, and the dragged text is gone without being put back.
				event.preventDefault();
			}
		},
		[onToggleFormat, reportSelectionNow, lineBreaks, onCommit],
	);

	const handlePaste = useCallback(
		(event: ClipboardEvent) => {
			// Plain text only: what a body is styled in are its runs, not pasted
			// markup. execCommand keeps the insertion on the browser's undo stack.
			event.preventDefault();
			const pastedText = event.clipboardData?.getData("text/plain") ?? "";
			const text =
				lineBreaks === "reject"
					? pastedText.replace(/\r\n|\n|\r/g, " ")
					: pastedText;
			if (text === "") {
				return;
			}
			// Deferred to a task: VS Code's webview delivers a paste as
			// document.execCommand("paste"), so this event fires inside that call,
			// and Chrome refuses an execCommand nested in a running one. A microtask
			// is too early (it runs before the outer call returns).
			const ownerDocument = (event.target as HTMLElement).ownerDocument;
			setTimeout(() => {
				const surface = surfaceRef.current;
				if (!surface || !surface.contains(ownerDocument.activeElement)) {
					return;
				}
				ownerDocument.execCommand("insertText", false, text);
			}, 0);
		},
		[surfaceRef, lineBreaks],
	);

	const handleCompositionStart = useCallback(() => {
		isComposing.current = true;
	}, []);

	const handleCompositionEnd = useCallback(() => {
		isComposing.current = false;
		const surface = surfaceRef.current;
		if (!surface) {
			return;
		}
		const incoming = incomingRichText.current;
		const shown = shownRichText.current;
		if (
			isSyncDeferred.current &&
			(shown === null || !isSameRichText(shown, incoming))
		) {
			drawOnSurface(surface, incoming, reportedSelection.current);
		} else if (shown !== null && hasUnexpectedMarkup(surface)) {
			// The composition's last input comes before this event, so the markup
			// handleInput left alone for its sake is still there.
			drawOnSurface(surface, shown, readEditableSelection(surface));
		}
		isSyncDeferred.current = false;
	}, [drawOnSurface, surfaceRef]);

	// Attached natively: React's onBeforeInput is a synthetic event that does not
	// carry the inputType every decision above is made on, and the rest of the
	// editing path is kept beside it rather than split between the two models.
	useEffect(() => {
		const surface = surfaceRef.current;
		if (!surface) {
			return;
		}
		surface.addEventListener("beforeinput", handleBeforeInput);
		surface.addEventListener("input", handleInput);
		surface.addEventListener("paste", handlePaste);
		surface.addEventListener("compositionstart", handleCompositionStart);
		surface.addEventListener("compositionend", handleCompositionEnd);
		surface.addEventListener("click", suppressLinkClick);
		return () => {
			surface.removeEventListener("beforeinput", handleBeforeInput);
			surface.removeEventListener("input", handleInput);
			surface.removeEventListener("paste", handlePaste);
			surface.removeEventListener("compositionstart", handleCompositionStart);
			surface.removeEventListener("compositionend", handleCompositionEnd);
			surface.removeEventListener("click", suppressLinkClick);
		};
	}, [
		surfaceRef,
		handleBeforeInput,
		handleInput,
		handlePaste,
		handleCompositionStart,
		handleCompositionEnd,
	]);

	// A caret move that changes nothing else (Home, an arrow key, a click into the
	// text) renders nothing, and an editable div has no onSelect of its own: the
	// document-wide event is where those surface. It fires once per pointer move
	// while a selection is dragged, so the reports ride one frame: what is reported
	// is read in the frame's callback, which makes every event but the first one
	// per frame redundant. A report queued when this effect is torn down is dropped
	// rather than run: the render that tore it down reported both itself.
	useEffect(() => {
		const surface = surfaceRef.current;
		if (!surface) {
			return;
		}
		const ownerDocument = surface.ownerDocument;
		const handleSelectionChange = () => {
			if (
				surface !== ownerDocument.activeElement ||
				queuedReportFrame.current !== null
			) {
				return;
			}
			queuedReportFrame.current = requestAnimationFrame(() => {
				queuedReportFrame.current = null;
				reportSelection();
				reportCaret();
			});
		};
		ownerDocument.addEventListener("selectionchange", handleSelectionChange);
		return () => {
			ownerDocument.removeEventListener(
				"selectionchange",
				handleSelectionChange,
			);
			if (queuedReportFrame.current !== null) {
				cancelAnimationFrame(queuedReportFrame.current);
				queuedReportFrame.current = null;
			}
		};
	}, [surfaceRef, reportSelection, reportCaret]);

	const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
		if (e.key === "Escape" && onEscape) {
			e.preventDefault();
			e.stopPropagation();
			onEscape();
			return;
		}
		// Mid composition the keystroke belongs to the IME, and the draft has not
		// caught up with the surface yet (as for Tab below).
		if (
			isCommitTextEditShortcut(e.nativeEvent) &&
			!isComposing.current &&
			!e.nativeEvent.isComposing
		) {
			e.preventDefault();
			e.stopPropagation();
			onCommit?.();
			return;
		}
		// The browser's default would move the focus to the next control while the
		// session stays open, and from there the next Tab reaches the canvas
		// shortcuts, which refuse to walk the slots under an open edit. Mid
		// composition the keystroke belongs to the IME, and the draft has not
		// caught up with the surface yet.
		if (e.key === "Tab") {
			e.preventDefault();
			e.stopPropagation();
			if (onTab && !isComposing.current && !e.nativeEvent.isComposing) {
				onTab(e.shiftKey ? -1 : 1);
			}
			return;
		}
		// The surface has the focus, so these never reach the canvas-wide keyboard
		// handling; they are also the browser's own defaults on an editable element,
		// which writes markup of its own and has to be prevented. The selection is
		// reported first because the document's selectionchange is queued rather than
		// dispatched as the selection moves, and the report it drives is queued once
		// more onto a frame: a keystroke arriving before either runs would otherwise
		// style the stretch selected one keystroke ago.
		const format = findTextFormatByShortcut(e.nativeEvent);
		if (format !== undefined && onToggleFormat) {
			e.preventDefault();
			e.stopPropagation();
			reportSelectionNow();
			onToggleFormat(format);
			return;
		}
		if (isToggleHighlightShortcut(e.nativeEvent) && onToggleHighlight) {
			e.preventDefault();
			e.stopPropagation();
			reportSelectionNow();
			onToggleHighlight();
			return;
		}
		// Opening the field moves the focus, which would cut a composition short.
		if (
			isEditLinkShortcut(e.nativeEvent) &&
			onEditLink &&
			!isComposing.current &&
			!e.nativeEvent.isComposing
		) {
			e.preventDefault();
			e.stopPropagation();
			reportSelectionNow();
			onEditLink();
		}
	};

	// Prevent losing focus when clicking the margin outside the text.
	// Exclusion from the gesture system is handled by data-gesture="none".
	const handleWrapperPointerDown = useCallback(
		(e: React.PointerEvent<HTMLDivElement>) => {
			if (e.target === e.currentTarget) {
				e.preventDefault();
				surfaceRef.current?.focus({ preventScroll: true });
			}
		},
		[surfaceRef],
	);

	// The region offset (x/y) rides inside the transform, after the shape
	// matrix, mirroring TextOverlayFrame: left/top would be applied outside the
	// transform, which only agrees with the SVG side while the region is
	// centered on the shape's local origin.
	const transform = `${createSvgTransform(scaleX, scaleY, rotation, cx, cy)} translate(${x}px, ${y}px)`;

	return (
		<TextEditorWrapper
			ref={wrapperRef}
			data-testid="text-editor"
			data-gesture="none"
			style={{
				width,
				// "scroll" pins the box to the region and lets the surface's own
				// max-height clip it; "grow" takes the region as a floor and extends
				// downward from its top edge until `growLimit` (growth direction
				// independent of verticalAlign).
				height: overflow === "scroll" ? height : undefined,
				minHeight: overflow === "grow" ? height : undefined,
				transform,
				alignItems: verticalAlignToAlignItems[verticalAlign],
			}}
			onPointerDown={handleWrapperPointerDown}
		>
			<EditableTextSurface
				data-gesture="native-wheel"
				ref={surfaceRef}
				// The content is built and read back imperatively (editableTextDom), so
				// React renders the element empty and never reconciles what the browser
				// edits inside it.
				contentEditable
				suppressContentEditableWarning
				// Diagram labels are largely identifiers and abbreviations, which the
				// browser's dictionary underlines as misspellings on an editable element
				// (on by default there, unlike an ordinary element).
				spellCheck={false}
				role="textbox"
				aria-multiline
				style={{
					// Both modes cap the surface, at the region ("scroll") or at the
					// shape's bottom edge ("grow"); past the cap the text scrolls, which
					// is also what hands the wheel over (shouldUseNativeWheel tests
					// scrollability).
					maxHeight: overflow === "scroll" ? "100%" : growLimit,
					textAlign,
					color: resolvedColor,
					caretColor: resolvedColor,
					fontSize,
					fontFamily,
					fontWeight,
					fontStyle,
					textDecoration,
				}}
				onKeyDown={handleKeyDown}
				onFocus={() => {
					reportCaret();
					reportSelection();
				}}
			/>
		</TextEditorWrapper>
	);
};

/**
 * In-place overlay for editing an object's text, positioned and transformed to
 * match the object. The text is edited on a contenteditable div that draws the
 * body's runs itself, so the caret, the selection and the wrapping sit where the
 * styled text is drawn (issue #7).
 */
export const TextEditor = memo(TextEditorComponent);

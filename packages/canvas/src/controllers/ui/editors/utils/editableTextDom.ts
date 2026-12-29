import { isObject } from "@jiscribe/basic-validators";
import type {
	RichText,
	TextRun,
	TextRunMarks,
	TextRunStyle,
} from "@jiscribe/doc";
import {
	findTextRunStyleProblem,
	hasValidTextRunStyle,
	isTextLinkUrl,
	normalizeRichText,
	richTextEndsWithNewline,
	isEmptyRichText,
	pickDefinedTextRunStyle,
	TEXT_RUN_MARK_KEYS,
} from "@jiscribe/doc";

import type { TextRunCss } from "../../../../rendering/objects/utils/resolveTextRunCss";
import {
	resolveTextRunCss,
	TEXT_LINK_CSS,
} from "../../../../rendering/objects/utils/resolveTextRunCss";

/**
 * The DOM contract of the shape text editor's editable surface: how a body of
 * text is drawn into a `contenteditable` div, how the div reads back as the plain
 * text the editing state holds, and how the two address the same offsets.
 *
 * The surface is edited in place by the browser, so everything here has to survive
 * what Chrome leaves behind rather than assume the shape this module builds.
 */

/**
 * Marks the elements this module draws a run with, and carries the style of the
 * characters right inside them (TextRunStyle) as JSON. The marker is what tells an
 * editor-built span from the `<span style="font-size: 24px">` Chrome revives a
 * deleted run's typing style with; the JSON is what {@link readEditableRichText}
 * reads the style back from, exactly as it was authored — the inline `style`
 * cannot serve, because it holds resolved values (an "auto" color is drawn as the
 * theme ink).
 *
 * A linked run is two of them, the `<a>` with the whole style inside a `<span>`
 * with all of it but the link. Chrome puts what is typed at either end of an
 * `<a href>` outside it, so the span is where those characters land: off the
 * link, and still in the run's typography and on its ground.
 */
const RUN_ATTRIBUTE_NAME = "data-run";

/**
 * Carries the inline style a run's element was drawn with, as the browser wrote it
 * out then. Chrome clones the element with it, so a `style` differing from it is one
 * written over since (see {@link hasUnexpectedMarkup}).
 */
const DRAWN_STYLE_ATTRIBUTE_NAME = "data-drawn-style";

/**
 * Elements that lay out as a line of their own, so the text before them ends a
 * line. Chrome inserts one per line when several lines are inserted at once
 * (`insertText` with a newline in it, which a paste goes through).
 */
const LINE_BLOCK_TAG_NAMES = new Set(["DIV", "P"]);

/**
 * One piece of the surface's text in document order: a text node's characters, or
 * the single "\n" a line break stands for.
 */
type EditableTextUnit = {
	/** The node the piece comes from: the text node itself, or the `<br>` / block element the "\n" stands for. */
	node: Node;
	/** Which of the two the piece is; a "break" contributes one "\n" and holds no characters of its own. */
	kind: "text" | "break";
	/** Offset of the piece's first code unit in the raw serialization. */
	start: number;
	/** Code units the piece contributes: the text node's length (possibly 0), or 1 for a break. */
	length: number;
};

/** Writes the inline CSS of one of a run's elements, as React writes it on the display side. */
const applyCss = (
	element: HTMLElement,
	css: Partial<Pick<CSSStyleDeclaration, keyof TextRunCss | "font">>,
): void => {
	for (const property of Object.keys(css) as (keyof typeof css)[]) {
		const value = css[property];
		if (value !== undefined) {
			element.style[property] = value;
		}
	}
};

/** An element's inline style as the browser writes it out, empty when it has none. */
const readInlineStyle = (element: Element): string =>
	element.getAttribute("style") ?? "";

/**
 * One element of a run, drawn with `css` and marked with the style of the characters
 * right inside it.
 */
const createRunElement = <TagName extends "span" | "a">(
	ownerDocument: Document,
	tagName: TagName,
	runStyle: TextRunStyle,
	css: Parameters<typeof applyCss>[1],
): HTMLElementTagNameMap[TagName] => {
	const element = ownerDocument.createElement(tagName);
	element.setAttribute(
		RUN_ATTRIBUTE_NAME,
		JSON.stringify(pickDefinedTextRunStyle(runStyle)),
	);
	applyCss(element, css);
	element.setAttribute(DRAWN_STYLE_ATTRIBUTE_NAME, readInlineStyle(element));
	return element;
};

/**
 * The span one run is drawn in, its `<a>` inside it where the run links somewhere
 * (see {@link RUN_ATTRIBUTE_NAME}). A `link` that may not be opened (isTextLinkUrl)
 * is drawn as text alone, as on the display side, and gone once the text is edited.
 */
const createRunSpan = (ownerDocument: Document, run: TextRun): HTMLElement => {
	const { link: _link, ...unlinkedRun } = run;
	const span = createRunElement(
		ownerDocument,
		"span",
		unlinkedRun,
		resolveTextRunCss(run),
	);
	if (!isTextLinkUrl(run.link)) {
		span.textContent = run.text;
		return span;
	}
	const anchor = createRunElement(ownerDocument, "a", run, TEXT_LINK_CSS);
	anchor.href = run.link;
	// A drag started on it selects text, as anywhere else on the surface.
	anchor.draggable = false;
	anchor.textContent = run.text;
	span.append(anchor);
	return span;
};

/**
 * Draws a body of text into the editable surface, replacing whatever it held.
 *
 * The plain form becomes a single text node (`white-space: pre-wrap` draws its
 * newlines), the run form one `<span>` per run carrying only what that run
 * overrides or is marked with, a link as an `<a>` inside it — the same DOM the
 * display overlay builds, so the two draw one body identically, plus the marker
 * {@link hasUnexpectedMarkup} tells these elements by.
 *
 * A body whose last line is empty gets a trailing `<br>`: the line break that ends
 * the text has no line box of its own, and without one the caret cannot be put on
 * that last line at all. Chrome keeps the same padding on its own while editing,
 * which is why {@link readEditableText} drops one trailing break again. In the run
 * form the `<br>` goes inside the last run's span, where the display side puts it
 * too (RichTextContent) and where Enter at the end of that run leaves the line it
 * opens, so the empty line is drawn at that run's size.
 *
 * @param surface - The editable div; its children are replaced wholesale, so any
 *   selection inside it is lost and the caller has to restore it
 * @param text - The body to draw; "" draws the `<br>` alone, which is what gives an
 *   empty editor a line to type on
 */
export const renderEditableRichText = (
	surface: HTMLElement,
	text: RichText,
): void => {
	const ownerDocument = surface.ownerDocument;
	const children: Node[] = [];
	let lastSpan: HTMLElement | undefined;
	if (typeof text === "string") {
		if (text !== "") {
			children.push(ownerDocument.createTextNode(text));
		}
	} else {
		for (const run of text) {
			const span = createRunSpan(ownerDocument, run);
			children.push(span);
			lastSpan = span;
		}
	}
	if (isEmptyRichText(text) || richTextEndsWithNewline(text)) {
		const padding = ownerDocument.createElement("br");
		if (lastSpan === undefined) {
			children.push(padding);
		} else {
			lastSpan.append(padding);
		}
	}
	surface.replaceChildren(...children);
};

/**
 * Whether a `<br>` only gives its line a box instead of ending a line of its own.
 * Chrome puts one in every empty line it lays out as a block (`<div><br></div>`
 * per blank line of a multi-line insert), and there the next block's boundary is
 * what ends the line — counting the `<br>` as well would read one blank line as
 * two. Nothing follows the last line, so the `<br>` ending it is the padding break
 * {@link readUnits} drops again and stays a break here.
 */
const isLinePlaceholderBreak = (surface: HTMLElement, br: Node): boolean => {
	// The next node that starts a line, looked for past the end of every block the
	// `<br>` sits at the end of.
	let node: Node = br;
	while (node !== surface) {
		const next = node.nextSibling;
		if (next !== null) {
			return (
				next.nodeType === Node.ELEMENT_NODE &&
				LINE_BLOCK_TAG_NAMES.has((next as Element).tagName)
			);
		}
		const parent = node.parentNode;
		if (parent === null) {
			return false;
		}
		node = parent;
	}
	return false;
};

/** Walks the surface into its text pieces, in the order they are drawn. */
const collectUnits = (surface: HTMLElement): EditableTextUnit[] => {
	const units: EditableTextUnit[] = [];
	let offset = 0;
	// Whether a line has already been walked, which a block that opens after it
	// ends. Not `units.length > 0`: an empty first block contributes no piece at
	// all, and the block after it would then be read as the first one.
	let hasPrecedingLine = false;
	// Indexed rather than iterated: the VSCode extension compiles this file without
	// the DOM.Iterable lib, where a NodeList is array-like but not iterable.
	const visit = (parent: Node): void => {
		for (let index = 0; index < parent.childNodes.length; index += 1) {
			const child = parent.childNodes[index];
			if (child.nodeType === Node.TEXT_NODE) {
				const { length } = (child as Text).data;
				// Empty text nodes are kept: they carry no characters, but the browser
				// does leave the caret in one, and that position still has to map.
				units.push({ node: child, kind: "text", start: offset, length });
				offset += length;
				hasPrecedingLine = true;
				continue;
			}
			if (child.nodeType !== Node.ELEMENT_NODE) {
				continue;
			}
			const { tagName } = child as Element;
			if (tagName === "BR") {
				hasPrecedingLine = true;
				if (isLinePlaceholderBreak(surface, child)) {
					continue;
				}
				units.push({ node: child, kind: "break", start: offset, length: 1 });
				offset += 1;
				continue;
			}
			// A block that opens after a line was already drawn ends that line; the
			// first line in the surface starts no new one.
			if (LINE_BLOCK_TAG_NAMES.has(tagName)) {
				if (hasPrecedingLine) {
					units.push({ node: child, kind: "break", start: offset, length: 1 });
					offset += 1;
				}
				hasPrecedingLine = true;
			}
			visit(child);
		}
	};
	visit(surface);
	return units;
};

/** The characters of every piece, the padding break at the end included. */
const serializeUnits = (units: readonly EditableTextUnit[]): string =>
	units
		.map((unit) => (unit.kind === "text" ? (unit.node as Text).data : "\n"))
		.join("");

/** The surface read once, for the callers that need the offsets as well as the text. */
const readUnits = (
	surface: HTMLElement,
): { units: EditableTextUnit[]; plain: string } => {
	const units = collectUnits(surface);
	const raw = serializeUnits(units);
	// A text ending in a line break needs one more break behind it, or its empty
	// last line has no line box and the caret cannot be put on it. This module
	// draws that padding (see renderEditableRichText) and Chrome maintains it
	// through its own edits — as a `<br>` after a delete, as one more "\n" after
	// an Enter — so the final break is the padding rather than a character of the
	// text, whichever of the two forms it took.
	return { units, plain: raw.endsWith("\n") ? raw.slice(0, -1) : raw };
};

/**
 * The text the surface currently holds, in the UTF-16 code units the editing state
 * and the selection offsets count in.
 *
 * @param surface - The editable div, in whatever shape the browser left it: text
 *   nodes, `<br>`, `<span>`, and the `<div>` per line Chrome makes of a multi-line
 *   insert are all read
 * @returns The plain text, with the trailing padding break dropped
 */
export const readEditableText = (surface: HTMLElement): string =>
	readUnits(surface).plain;

/** The value a run element's marker holds, null when there is none or it is not JSON. */
const parseRunAttribute = (runElement: Element | null): unknown => {
	const serialized = runElement?.getAttribute(RUN_ATTRIBUTE_NAME) ?? null;
	if (serialized === null) {
		return null;
	}
	try {
		return JSON.parse(serialized);
	} catch {
		return null;
	}
};

/**
 * A run's style without the marks the parser refuses, a link that may not be opened
 * among them. By the parser's rules and no stricter: a highlight this browser does
 * not know as a color is still the document's, and an edit elsewhere keeps it.
 */
const omitRefusedMarks = (style: TextRunStyle): TextRunStyle => {
	const keptStyle = { ...style };
	for (const key of TEXT_RUN_MARK_KEYS) {
		const mark = { [key]: style[key] } as TextRunMarks;
		if (style[key] !== undefined && findTextRunStyleProblem(mark) !== null) {
			delete keptStyle[key];
		}
	}
	return keptStyle;
};

/**
 * The style a piece of the surface's text is drawn with: the fields carried by
 * the run element it sits right inside, or nothing for text outside every one. An
 * unreadable attribute (foreign markup renamed by an extension, a legacy empty
 * marker) reads as unstyled rather than failing the read, and a mark no document
 * may hold is left out.
 */
const readRunStyle = (runElement: Element | null): TextRunStyle => {
	const parsed = parseRunAttribute(runElement);
	return isObject(parsed) && hasValidTextRunStyle(parsed)
		? omitRefusedMarks(pickDefinedTextRunStyle(parsed))
		: {};
};

/** The run element a node sits right inside, a link's `<a>` before its span; null for one outside every one. */
const findRunElement = (surface: HTMLElement, node: Node): Element | null => {
	const element =
		node.nodeType === Node.ELEMENT_NODE
			? (node as Element)
			: node.parentElement;
	const runElement = element?.closest(`[${RUN_ATTRIBUTE_NAME}]`) ?? null;
	return runElement !== null && surface.contains(runElement)
		? runElement
		: null;
};

/** One piece of the surface's text, with the style it reads back with. */
type StyledPiece = {
	/** The piece's characters, never empty; "\n" for a line break. */
	text: string;
	style: TextRunStyle;
	/**
	 * Whether the piece is drawn off the link its style names, which is the one
	 * its neighbors carry (see {@link readStyledPieces}).
	 */
	isOutsideItsLink: boolean;
};

/**
 * The surface's text piece by piece, each with the style it is drawn with, but for
 * the characters Chrome left off a link they were put in the middle of: a link
 * styled in part is several `<a>` side by side, and what is typed where two meet
 * lands outside both. Such a stretch takes the link when the characters on both
 * sides of it carry the same one.
 *
 * Only what an edit can have put there is given it: characters beside an `<a>` in
 * a linked run's own span, and the boundary of a block Chrome made of a line. Text
 * drawn off a link keeps none, however alike the links around it are.
 */
const readStyledPieces = (surface: HTMLElement): StyledPiece[] => {
	const pieces: StyledPiece[] = [];
	let linkBefore: string | undefined;
	let offLinkPieces: StyledPiece[] = [];
	for (const unit of collectUnits(surface)) {
		const text = unit.kind === "text" ? (unit.node as Text).data : "\n";
		if (text === "") {
			continue;
		}
		const isBlockBoundary =
			unit.kind === "break" && unit.node.nodeName !== "BR";
		const runElement = findRunElement(surface, unit.node);
		const hasLinkInside = (runElement?.querySelector("a") ?? null) !== null;
		const piece: StyledPiece = {
			text,
			style: readRunStyle(runElement),
			isOutsideItsLink: false,
		};
		pieces.push(piece);
		const { link } = piece.style;
		if (link === undefined && (isBlockBoundary || hasLinkInside)) {
			offLinkPieces.push(piece);
			continue;
		}
		if (link !== undefined && link === linkBefore) {
			for (const offLinkPiece of offLinkPieces) {
				offLinkPiece.style = { ...offLinkPiece.style, link };
				offLinkPiece.isOutsideItsLink = true;
			}
		}
		linkBefore = link;
		offLinkPieces = [];
	}
	return pieces;
};

/**
 * The body the surface currently holds, style included: the characters of
 * {@link readEditableText}, each carrying the fields of the run it is drawn
 * as. This is what makes the browser's own edits the source of truth — a
 * character Chrome put into a run reads back styled, one it put outside reads
 * back unstyled, so what the editing state holds is exactly what is on screen,
 * whichever way Chrome resolved the edit. The exception is a character put
 * between two runs of one link, which reads back linked though it is drawn off
 * it; {@link hasUnexpectedMarkup} asks for the surface to be redrawn then.
 *
 * @param surface - The editable div, in whatever shape the browser left it
 * @returns The body in canonical form, a plain string when nothing is styled
 */
export const readEditableRichText = (surface: HTMLElement): RichText => {
	const runs: TextRun[] = readStyledPieces(surface).map(({ text, style }) => ({
		text,
		...style,
	}));
	// The trailing padding break is not a character of the text (see readUnits).
	const last = runs[runs.length - 1];
	if (last !== undefined && last.text.endsWith("\n")) {
		if (last.text.length === 1) {
			runs.pop();
		} else {
			runs[runs.length - 1] = { ...last, text: last.text.slice(0, -1) };
		}
	}
	return normalizeRichText(runs);
};

/**
 * Whether an element is one this module drew a run with — a run's span, or a link's
 * `<a>` right inside one — and is still styled as it was drawn. Asked of every run
 * at every keystroke, so it reads attributes and nothing more.
 */
const isIntactRunElement = (element: Element): boolean => {
	const { tagName, parentElement } = element;
	const isInPlace =
		tagName === "A"
			? parentElement?.tagName === "SPAN" &&
				parentElement.hasAttribute(RUN_ATTRIBUTE_NAME)
			: tagName === "SPAN";
	return (
		isInPlace &&
		element.hasAttribute(RUN_ATTRIBUTE_NAME) &&
		readInlineStyle(element) ===
			element.getAttribute(DRAWN_STYLE_ATTRIBUTE_NAME)
	);
};

/**
 * Whether anything but the padding break sits beside a link's `<a>` in the run's own
 * span, which this module never draws there: what is typed at either end of the link.
 */
const hasContentBesideLink = (surface: HTMLElement): boolean =>
	Array.from(surface.querySelectorAll("a")).some((anchor) =>
		[anchor.previousSibling, anchor.nextSibling].some(
			(sibling) => sibling !== null && sibling.nodeName !== "BR",
		),
	);

/**
 * Whether the surface draws something other than what it reads back as, so the
 * caller has to rebuild it. Three edits leave it that way:
 *
 * - An element the editor never built — one of the `<b>` / `<font>` /
 *   `<span style>` Chrome revives a deleted run's typing style with, or the
 *   `<div>` per line it makes of a multi-line insert. The characters still read
 *   back correctly, but the drawn styling is no longer the one the runs describe.
 * - That typing style written over a run's own: where the run beside the deleted
 *   one sets the same property, Chrome clones its element, marker included, and
 *   rewrites the clone's inline style.
 * - Characters typed between two runs of one link, which read back linked
 *   ({@link readEditableRichText}) and are drawn outside the `<a>`.
 *
 * An element Chrome clones from an editor-built one as it is (splitting a run
 * across the block it makes of a line) passes; what flags such an edit is the
 * `<div>` the clone was moved into.
 *
 * @param surface - The editable div
 * @returns True when a descendant element is neither a `<br>` nor one this module
 *   drew a run with, styled as it was drawn, or when a character reads back with a
 *   link it is drawn off
 */
export const hasUnexpectedMarkup = (surface: HTMLElement): boolean =>
	Array.from(surface.querySelectorAll("*")).some(
		(element) => element.tagName !== "BR" && !isIntactRunElement(element),
	) ||
	(hasContentBesideLink(surface) &&
		readStyledPieces(surface).some((piece) => piece.isOutsideItsLink));

/**
 * Marks a run span left holding only a `<br>`, its characters deleted. The span
 * still carries the run's size, but no character of the text is drawn in it, so
 * the editor draws it at the surface's own font (EditableTextSurface).
 */
export const EMPTIED_RUN_ATTRIBUTE_NAME = "data-emptied-run";

/**
 * Marks the run span holding the newline that opens the empty last line when the
 * padding break sits outside it. The editor puts a zero-width character after the
 * span's text (EditableTextSurface), which lands on that empty line and gives it
 * the run's size.
 */
export const OPENS_LAST_LINE_ATTRIBUTE_NAME = "data-opens-last-line";

/** The run span a node is drawn inside, a link's own included, or null for one outside every span. */
const findRunSpan = (surface: HTMLElement, node: Node): Element | null => {
	const runElement = findRunElement(surface, node);
	return runElement?.tagName === "A" ? runElement.parentElement : runElement;
};

/**
 * Keeps an empty last line drawn at the size of the run holding the newline that
 * opens it — the size the box is measured at (layoutVisualLines) and the display
 * draws it at (RichTextContent). renderEditableRichText builds that shape, but
 * Chrome's own edits move the padding break: a delete inside the last run leaves
 * its span around the `<br>` with no character left, and a delete after a run
 * ending in a newline puts the `<br>` outside that run. Both are corrected with
 * attributes rather than by rebuilding the surface, which would drop the
 * browser's undo history.
 *
 * @param surface - The editable div, in whatever shape the browser left it; only
 *   the marker attributes of its run spans are changed
 */
export const syncTrailingLineMarkers = (surface: HTMLElement): void => {
	const units = collectUnits(surface);
	const padding = units[units.length - 1];
	let opensLastLine: Element | null = null;
	if (padding?.kind === "break" && padding.node.nodeName === "BR") {
		const lastCharacter = units
			.slice(0, -1)
			.findLast((unit) => unit.length > 0);
		const endsWithNewline =
			lastCharacter !== undefined &&
			(lastCharacter.kind === "break" ||
				(lastCharacter.node as Text).data.endsWith("\n"));
		if (endsWithNewline) {
			const newlineSpan = findRunSpan(surface, lastCharacter.node);
			if (newlineSpan !== findRunSpan(surface, padding.node)) {
				opensLastLine = newlineSpan;
			}
		}
	}
	// Array.from: see collectUnits on NodeList iteration in the VSCode extension.
	for (const span of Array.from(
		surface.querySelectorAll(`span[${RUN_ATTRIBUTE_NAME}]`),
	)) {
		span.toggleAttribute(
			EMPTIED_RUN_ATTRIBUTE_NAME,
			span.textContent === "" && span.querySelector("br") !== null,
		);
		span.toggleAttribute(
			OPENS_LAST_LINE_ATTRIBUTE_NAME,
			span === opensLastLine,
		);
	}
};

/** What the surface has selected, in the offsets of {@link readEditableText}. */
export type EditableSelection = {
	/** First selected offset; never greater than `end`, as with a textarea. */
	start: number;
	/** First offset past the selection; equal to `start` for a plain caret. */
	end: number;
	/** The end the caret is drawn at: the moving end of the selection, i.e. `start` when it was extended backwards. */
	caretIndex: number;
};

/** Offset of a DOM position, mapped to the first piece that starts at or after it. */
const toPlainOffset = (
	surface: HTMLElement,
	units: readonly EditableTextUnit[],
	plainLength: number,
	node: Node,
	offset: number,
): number => {
	if (node.nodeType === Node.TEXT_NODE) {
		const unit = units.find((candidate) => candidate.node === node);
		if (unit) {
			return Math.min(unit.start + offset, plainLength);
		}
		return plainLength;
	}
	// A position in a container sits before its child at `offset`, so the piece it
	// addresses is the first one that does not start before it.
	const position = surface.ownerDocument.createRange();
	position.setStart(node, offset);
	for (const unit of units) {
		if (position.comparePoint(unit.node, 0) >= 0) {
			return Math.min(unit.start, plainLength);
		}
	}
	return plainLength;
};

/**
 * What the surface has selected, provided the selection is inside it.
 *
 * @param surface - The editable div; a selection outside it (another element has
 *   the focus, or nothing is selected) reads as null rather than as offset 0
 * @returns The selected range, or null when the surface holds no selection
 */
export const readEditableSelection = (
	surface: HTMLElement,
): EditableSelection | null => {
	const selection = surface.ownerDocument.getSelection();
	const { anchorNode, focusNode } = selection ?? {};
	if (!selection || !anchorNode || !focusNode) {
		return null;
	}
	if (!surface.contains(anchorNode) || !surface.contains(focusNode)) {
		return null;
	}
	const { units, plain } = readUnits(surface);
	const anchor = toPlainOffset(
		surface,
		units,
		plain.length,
		anchorNode,
		selection.anchorOffset,
	);
	const focus = toPlainOffset(
		surface,
		units,
		plain.length,
		focusNode,
		selection.focusOffset,
	);
	return {
		start: Math.min(anchor, focus),
		end: Math.max(anchor, focus),
		caretIndex: focus,
	};
};

/** DOM position an offset addresses: inside the piece holding it, or before the break standing at it. */
const toDomPosition = (
	units: readonly EditableTextUnit[],
	surface: HTMLElement,
	offset: number,
): { node: Node; offset: number } => {
	for (const unit of units) {
		if (offset < unit.start + unit.length) {
			if (unit.kind === "text") {
				return { node: unit.node, offset: offset - unit.start };
			}
			const parent = unit.node.parentNode ?? surface;
			return {
				node: parent,
				offset: Array.prototype.indexOf.call(parent.childNodes, unit.node),
			};
		}
	}
	// Past every piece: the end of the last text node, or the surface itself when
	// it holds none (an empty body, drawn as the padding break alone).
	for (let index = units.length - 1; index >= 0; index -= 1) {
		const unit = units[index];
		if (unit.kind === "text") {
			return { node: unit.node, offset: (unit.node as Text).data.length };
		}
	}
	return { node: surface, offset: surface.childNodes.length };
};

/**
 * Selects a range of the surface's text, the operation {@link readEditableSelection}
 * reads back. Used to restore what was selected after the surface is rebuilt, and
 * to put the caret at the end when editing starts.
 *
 * @param surface - The editable div; the document's selection is moved into it, so
 *   the focus is either already on it or taken right after (focusEditableAtEnd)
 * @param start - First selected offset; clamped to the text
 * @param end - First offset past the selection; equal to `start` collapses the
 *   selection into a caret, and a value below `start` is clamped up to it
 */
export const setEditableSelection = (
	surface: HTMLElement,
	start: number,
	end: number,
): void => {
	const { units, plain } = readUnits(surface);
	const from = Math.min(Math.max(start, 0), plain.length);
	const to = Math.min(Math.max(end, from), plain.length);
	const range = surface.ownerDocument.createRange();
	const startPosition = toDomPosition(units, surface, from);
	const endPosition = toDomPosition(units, surface, to);
	range.setStart(startPosition.node, startPosition.offset);
	range.setEnd(endPosition.node, endPosition.offset);
	const selection = surface.ownerDocument.getSelection();
	selection?.removeAllRanges();
	selection?.addRange(range);
};

/**
 * Puts the caret at the end of the surface's text and takes the focus, the state
 * an in-place editor opens in.
 *
 * @param surface - The editable div, already holding its text (the caret is placed
 *   before the focus, so the reveal that rides on the focus event already sees the
 *   end of the text)
 */
export const focusEditableAtEnd = (surface: HTMLElement): void => {
	const length = readEditableText(surface).length;
	setEditableSelection(surface, length, length);
	// preventScroll: the browser would otherwise reveal the surface by scrolling
	// the overflow-hidden ancestors, an offset the canvas camera knows nothing
	// about. Revealing is useRevealTextEditCaret's job.
	surface.focus({ preventScroll: true });
};

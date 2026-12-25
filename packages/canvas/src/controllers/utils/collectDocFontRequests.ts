import type {
	ObjectType,
	RichText,
	TextSlot,
	ObjectTextStyleDefaultsRegistry,
} from "@jiscribe/doc";
import {
	DEFAULT_FONT_FAMILY,
	isTextRows,
	resolveRunFontFamily,
	TEXT_STYLE_FALLBACK,
} from "@jiscribe/doc";

import type { NestedCanvasContentReader } from "../../rendering/objects/NestedCanvasContentReaderContext";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isTextStyleState } from "../../states/objects/base/TextStyleState";
import { isNestedCanvasState } from "../../states/objects/primitives/canvas/NestedCanvasState";

/** One face a document draws in, in the three fields the CSS font shorthand names it by. */
type DocFontFace = {
	/** CSS font-style the face is asked for ("normal" / "italic"). */
	fontStyle: string;
	/** CSS font-weight the face is asked for ("normal" / "bold" / "600" / …). */
	fontWeight: string;
	/** CSS font-family list, the whole stack as the document stores it. */
	fontFamily: string;
};

/**
 * One face plus the characters the document draws with it — the pair
 * `document.fonts.load` takes, which with unicode-range subsets is the only way
 * to say which subsets are actually needed.
 */
export type DocFontRequest = DocFontFace & {
	/**
	 * The characters that face has to draw, de-duplicated and in no particular
	 * order. Never empty and never whitespace alone.
	 */
	text: string;
};

/** Identity of a face, for merging the characters of every slot that resolves to it. */
const buildFaceKey = (face: DocFontFace): string =>
	`${face.fontStyle}\n${face.fontWeight}\n${face.fontFamily}`;

/**
 * The faces a document needs, with the characters each one draws.
 *
 * Content-derived boxes are measured in JS the moment the doc is mapped, so a
 * host that has not fetched the faces yet measures against the fallback. Handing
 * this to `document.fonts.load` is what makes the browser fetch exactly the
 * subsets the document draws from (see useDocFontsPreload).
 *
 * @param objects - The state's object map (`state.objects`); every entry is read, groups included, and children are entries of their own so nothing recurses
 * @param textStyleDefaults - The per-type text-style defaults, resolved into each slot the same way the drawing and the measuring sides resolve it
 * @param readNestedCanvasContent - Maps a nested canvas's document as the canvas
 *   draws it, so the faces its objects draw in are requested with the rest
 * @returns One request per distinct face, in first-seen order (a nested canvas's
 *   right after the objects before it); `[]` for a document that draws no text
 */
export const collectDocFontRequests = (
	objects: Record<string, ObjectState>,
	textStyleDefaults: Pick<
		ObjectTextStyleDefaultsRegistry,
		"resolveTextSlotStyle"
	>,
	readNestedCanvasContent: NestedCanvasContentReader,
): DocFontRequest[] => {
	const entryByFaceKey = new Map<
		string,
		{ face: DocFontFace; characters: Set<string> }
	>();

	const addText = (face: DocFontFace, text: string): void => {
		if (text.trim() === "") {
			return;
		}
		const key = buildFaceKey(face);
		let entry = entryByFaceKey.get(key);
		if (entry === undefined) {
			entry = { face, characters: new Set<string>() };
			entryByFaceKey.set(key, entry);
		}
		for (const character of text) {
			// Row separators are authored, not drawn, so no face has to cover them.
			if (character !== "\n" && character !== "\r") {
				entry.characters.add(character);
			}
		}
	};

	const addRichText = (face: DocFontFace, body: RichText): void => {
		if (typeof body === "string") {
			addText(face, body);
			return;
		}
		for (const run of body) {
			addText(
				{
					fontStyle: run.fontStyle ?? face.fontStyle,
					fontWeight: run.fontWeight ?? face.fontWeight,
					fontFamily: resolveRunFontFamily(run, face.fontFamily),
				},
				run.text,
			);
		}
	};

	const addSlot = (type: ObjectType, slotId: string, slot: TextSlot): void => {
		const style = textStyleDefaults.resolveTextSlotStyle(type, slotId, slot);
		const face: DocFontFace = {
			fontStyle: style.fontStyle ?? TEXT_STYLE_FALLBACK.fontStyle,
			fontWeight: style.fontWeight ?? TEXT_STYLE_FALLBACK.fontWeight,
			fontFamily: style.fontFamily ?? DEFAULT_FONT_FAMILY,
		};
		if (isTextRows(slot.text)) {
			for (const row of slot.text) {
				addRichText(face, row);
			}
			return;
		}
		addRichText(face, slot.text);
	};

	const addObjects = (drawnObjects: Record<string, ObjectState>): void => {
		for (const object of Object.values(drawnObjects)) {
			if (isNestedCanvasState(object)) {
				addObjects(readNestedCanvasContent(object.doc).objects);
				continue;
			}
			if (!isTextStyleState(object) || object.text === undefined) {
				continue;
			}
			for (const [slotId, slot] of Object.entries(object.text)) {
				addSlot(object.type, slotId, slot);
			}
		}
	};
	addObjects(objects);

	return [...entryByFaceKey.values()].map(({ face, characters }) => ({
		...face,
		text: [...characters].join(""),
	}));
};

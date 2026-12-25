import type { RichText } from "@jiscribe/doc";
import { resolveRunFontFamily } from "@jiscribe/doc";

/** One face a document draws in, in the three fields the CSS font shorthand names it by. */
export type DocFontFace = {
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

/** Merges the characters of every text drawn in the same face. */
export type DocFontRequestCollector = {
	/** Adds text all drawn in one face; whitespace alone asks for none. */
	addText: (face: DocFontFace, text: string) => void;
	/** Adds a body of text, drawn in `face` wherever its runs set nothing of their own. */
	addRichText: (face: DocFontFace, body: RichText) => void;
	/** One request per distinct face, in first-seen order; `[]` when no text was added. */
	readRequests: () => DocFontRequest[];
};

/** Identity of a face, for merging the characters of every text that resolves to it. */
const buildFaceKey = (face: DocFontFace): string =>
	`${face.fontStyle}\n${face.fontWeight}\n${face.fontFamily}`;

/** Makes an empty collector. */
export const createDocFontRequestCollector = (): DocFontRequestCollector => {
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

	return {
		addText,
		addRichText: (face, body) => {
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
		},
		readRequests: () =>
			[...entryByFaceKey.values()].map(({ face, characters }) => ({
				...face,
				text: [...characters].join(""),
			})),
	};
};

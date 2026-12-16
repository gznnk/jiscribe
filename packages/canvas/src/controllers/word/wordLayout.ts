// PROTOTYPE (word mode): paragraph kinds and the decorations a flow draws from
// them (list markers, chapter / figure / table numbers, indents, spacing). Kept
// free of heavy imports so the flow layout can read it without a cycle.
import { DEFAULT_FONT_FAMILY } from "@jiscribe/doc/model/objects/types/text/CanvasFontFamily";
import { measureTextWidth } from "@jiscribe/doc/rules/text/layout/measureTextWidth";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { resolveTextObjectFont } from "../../states/objects/primitives/text/resolveTextObjectFont";

type WordGlobal = {
	__JISCRIBE_WORD_MODE__?: boolean;
};

/** Whether the page turned word mode on (window.__JISCRIBE_WORD_MODE__). */
export const isWordMode = (): boolean =>
	(globalThis as WordGlobal).__JISCRIBE_WORD_MODE__ === true;

export const WORD_KINDS = [
	"title",
	"h1",
	"h2",
	"h3",
	"body",
	"bullet",
	"numbered",
	"quote",
	"code",
	"figCaption",
	"tableCaption",
] as const;

export type WordKind = (typeof WORD_KINDS)[number];

export const MONO_FONT_FAMILY = '"Source Code Pro", "Noto Sans JP", monospace';

/** The slot styling each kind is drawn with; the user cannot change it. */
export const WORD_KIND_STYLES: Record<
	WordKind,
	{
		fontSize: number;
		fontWeight: string;
		fontFamily: string;
		fontColor: string;
		fontStyle: string;
	}
> = {
	title: {
		fontSize: 28,
		fontWeight: "bold",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	h1: {
		fontSize: 22,
		fontWeight: "bold",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	h2: {
		fontSize: 18,
		fontWeight: "bold",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	h3: {
		fontSize: 16,
		fontWeight: "bold",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	body: {
		fontSize: 16,
		fontWeight: "normal",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	bullet: {
		fontSize: 16,
		fontWeight: "normal",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	numbered: {
		fontSize: 16,
		fontWeight: "normal",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	quote: {
		fontSize: 16,
		fontWeight: "normal",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "#4b5563",
		fontStyle: "normal",
	},
	code: {
		fontSize: 14,
		fontWeight: "normal",
		fontFamily: MONO_FONT_FAMILY,
		fontColor: "auto",
		fontStyle: "normal",
	},
	figCaption: {
		fontSize: 14,
		fontWeight: "normal",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "#4b5563",
		fontStyle: "normal",
	},
	tableCaption: {
		fontSize: 14,
		fontWeight: "normal",
		fontFamily: DEFAULT_FONT_FAMILY,
		fontColor: "#4b5563",
		fontStyle: "normal",
	},
};

type WordMeta = { wordKind?: string; wordLevel?: number };

const readMeta = (object: ObjectState | undefined): WordMeta =>
	((object as { meta?: WordMeta } | undefined)?.meta ?? {}) as WordMeta;

/** The kind a paragraph is stored as (meta.wordKind); body when unset. */
export const readWordKind = (object: ObjectState | undefined): WordKind => {
	const kind = readMeta(object).wordKind;
	return (WORD_KINDS as readonly string[]).includes(kind ?? "")
		? (kind as WordKind)
		: "body";
};

/** A list item's nesting (meta.wordLevel): 0 or 1. */
export const readWordLevel = (object: ObjectState | undefined): number =>
	readMeta(object).wordLevel === 1 ? 1 : 0;

export const isListKind = (kind: WordKind): boolean =>
	kind === "bullet" || kind === "numbered";

/** The meta a paragraph of `kind` at `level` is stored with. */
export const writeWordMeta = (
	object: ObjectState,
	kind: WordKind,
	level = 0,
): Record<string, unknown> | undefined => {
	const rest = {
		...((object as { meta?: Record<string, unknown> }).meta ?? {}),
	};
	delete rest.wordKind;
	delete rest.wordLevel;
	if (kind !== "body") {
		rest.wordKind = kind;
	}
	if (isListKind(kind) && level > 0) {
		rest.wordLevel = level;
	}
	return Object.keys(rest).length === 0 ? undefined : rest;
};

/** What the flow layout draws around one paragraph (stored on the state only, never saved). */
export type WordDecoration = {
	/** Text drawn before the paragraph, in its left margin. */
	wordLabel?: string;
	/** Where the label starts, from the inner left edge of the flow. */
	wordLabelX?: number;
	/** How far the paragraph's box is pushed right of the inner left edge. */
	wordIndent: number;
	/** The kind, so the renderer can draw a quote bar or a code background. */
	wordKind?: WordKind;
};

const LIST_STEP = 26;
const LABEL_GAP = 8;

const bodyFont = (object: ObjectState) => {
	const slot = (object as { text?: Record<string, Record<string, unknown>> })
		.text?.body;
	return resolveTextObjectFont({
		fontSize: slot?.fontSize as number | undefined,
		fontFamily: slot?.fontFamily as string | undefined,
		fontWeight: slot?.fontWeight as string | undefined,
	});
};

const safeWidth = (label: string, object: ObjectState): number => {
	try {
		return measureTextWidth(label, bodyFont(object));
	} catch {
		const font = bodyFont(object);
		return label.length * font.fontSize * 0.6;
	}
};

const toLetter = (n: number): string =>
	String.fromCharCode("a".charCodeAt(0) + ((n - 1) % 26));

/**
 * The decorations of every child of a flow, in order: null for a child that is
 * not a paragraph. The numbering runs over the whole flow: chapters on h1–h3,
 * figures and tables per chapter, list numbers over consecutive list items.
 */
export const calcWordDecorations = (
	children: readonly (ObjectState | undefined)[],
): (WordDecoration | null)[] => {
	const chapter = [0, 0, 0];
	let figure = 0;
	let table = 0;
	const listCounters = [0, 0];
	return children.map((child) => {
		if (child === undefined || child.type !== "text") {
			if (child !== undefined) {
				listCounters[0] = 0;
				listCounters[1] = 0;
			}
			return null;
		}
		const kind = readWordKind(child);
		const level = readWordLevel(child);
		if (!isListKind(kind)) {
			listCounters[0] = 0;
			listCounters[1] = 0;
		}
		const labelled = (label: string): WordDecoration => {
			const width = safeWidth(label, child);
			return {
				wordKind: kind,
				wordLabel: label,
				wordLabelX: 0,
				wordIndent: Math.ceil(width + LABEL_GAP),
			};
		};
		switch (kind) {
			case "h1": {
				chapter[0] += 1;
				chapter[1] = 0;
				chapter[2] = 0;
				figure = 0;
				table = 0;
				return labelled(`${chapter[0]}.`);
			}
			case "h2": {
				chapter[1] += 1;
				chapter[2] = 0;
				return labelled(`${chapter[0]}.${chapter[1]}`);
			}
			case "h3": {
				chapter[2] += 1;
				return labelled(`${chapter[0]}.${chapter[1]}.${chapter[2]}`);
			}
			case "figCaption": {
				figure += 1;
				return labelled(
					chapter[0] > 0 ? `図 ${chapter[0]}-${figure}` : `図 ${figure}`,
				);
			}
			case "tableCaption": {
				table += 1;
				return labelled(
					chapter[0] > 0 ? `表 ${chapter[0]}-${table}` : `表 ${table}`,
				);
			}
			case "bullet":
			case "numbered": {
				if (level === 0) {
					listCounters[1] = 0;
				}
				let label: string;
				if (kind === "bullet") {
					listCounters[level] = 0;
					label = level === 0 ? "•" : "◦";
				} else {
					listCounters[level] += 1;
					label =
						level === 0
							? `${listCounters[level]}.`
							: `${toLetter(listCounters[level])}.`;
				}
				const base = level * LIST_STEP;
				const width =
					kind === "bullet"
						? LIST_STEP - 6
						: Math.max(LIST_STEP - 6, safeWidth(label, child) + 6);
				return {
					wordKind: kind,
					wordLabel: label,
					wordLabelX: base + 4,
					wordIndent: Math.ceil(base + 4 + width),
				};
			}
			case "quote":
				return { wordKind: kind, wordIndent: 20 };
			case "code":
				return { wordKind: kind, wordIndent: 12 };
			default:
				return { wordKind: kind, wordIndent: 0 };
		}
	});
};

/** Room above a child, read from its kind and the one before it. */
export const calcWordMarginTop = (
	child: ObjectState | undefined,
	previous: ObjectState | undefined,
): number => {
	if (previous === undefined || child === undefined) {
		return 0;
	}
	if (child.type !== "text") {
		return 12;
	}
	const kind = readWordKind(child);
	const previousKind = previous.type === "text" ? readWordKind(previous) : null;
	switch (kind) {
		case "title":
			return 8;
		case "h1":
			return 30;
		case "h2":
			return 22;
		case "h3":
			return 16;
		case "figCaption":
		case "tableCaption":
			return 6;
		case "bullet":
		case "numbered":
			return previousKind !== null && isListKind(previousKind) ? 4 : 10;
		case "code":
			return previousKind === "code" ? 8 : 16;
		case "quote":
			return previousKind === "quote" ? 2 : 10;
		default:
			if (previousKind === "code") {
				return 16;
			}
			return previousKind !== null &&
				(previousKind === "h1" ||
					previousKind === "h2" ||
					previousKind === "h3")
				? 8
				: 10;
	}
};

/** Whether the decoration a state carries is the one given. */
export const isSameWordDecoration = (
	object: ObjectState,
	decoration: WordDecoration,
): boolean => {
	const current = object as Partial<WordDecoration>;
	return (
		current.wordLabel === decoration.wordLabel &&
		current.wordLabelX === decoration.wordLabelX &&
		(current.wordIndent ?? 0) === decoration.wordIndent &&
		current.wordKind === decoration.wordKind
	);
};

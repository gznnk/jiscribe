// PROTOTYPE (word mode): a crude word-processor layer over a root flow. Not
// production code — module-level state, a window flag, and shortcuts throughout.
import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { TextFeatures } from "@jiscribe/doc/model/objects/primitives/TextDoc";
import type { InlineTextStyle } from "@jiscribe/doc/model/objects/types/text/InlineTextStyle";
import type {
	RichText,
	TextRun,
} from "@jiscribe/doc/model/objects/types/text/RichText";
import {
	mapRichTextRangeStyle,
	normalizeRichText,
	readRichTextRangeStyle,
	richTextLength,
	richTextToPlain,
	sliceRichText,
} from "@jiscribe/doc/rules/text/rich/richText";
import { convertFrameToRect, isFrame } from "@jiscribe/geometry";
import type { Rect } from "@jiscribe/geometry";

import {
	packWordFigures,
	replaceFigureContents,
	type WordFigureExtract,
} from "./wordFigureEdit";
import {
	isListKind,
	isWordMode,
	readWordKind,
	readWordLevel,
	WORD_KIND_STYLES,
	writeWordMeta,
	type WordKind,
} from "./wordLayout";
import { canvasToState } from "../../states/canvas/CanvasMapper";
import type { ObjectState } from "../../states/objects/base/ObjectState";
import {
	readWordFigureCanvas,
	type WordFigureView,
} from "../../states/objects/primitives/figure/wordFigurePack";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../states/objects/types/TextSlots";
import type { CanvasControllerState } from "../CanvasTypes";
import { RedoCommand } from "../commands/history/RedoCommand";
import { UndoCommand } from "../commands/history/UndoCommand";
import { StartTextEditCommand } from "../commands/text/StartTextEditCommand";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { commitTextEditIfNeeded } from "../utils/commitTextEditIfNeeded";
import { layoutStateFlows } from "../utils/layoutStateFlows";
import { NORMAL_MODE } from "../utils/normalMode";
import { readOpenTextEdit } from "../utils/readOpenTextEdit";

export { isWordMode } from "./wordLayout";
export type { WordKind } from "./wordLayout";

/** Where the next editor opened on `objectId` puts its caret. */
export type WordCaretRequest = {
	objectId: string;
	/** Character offset; wins over the point. */
	offset?: number;
	/** With offset: the end of a selection starting at offset. */
	end?: number;
	/** A client point to put the caret nearest to (clamped into the editor). */
	clientX?: number;
	clientY?: number;
	/** With clientX only: which line of the editor the point is on. */
	line?: "first" | "last";
	/** With clientX / clientY: where a text selection starts (a drag's press point). */
	anchorClientX?: number;
	anchorClientY?: number;
};

let pendingCaret: WordCaretRequest | null = null;

export const requestWordCaret = (request: WordCaretRequest): void => {
	pendingCaret = request;
};

export const takeWordCaret = (objectId: string): WordCaretRequest | null => {
	if (pendingCaret?.objectId !== objectId) {
		return null;
	}
	const request = pendingCaret;
	// Cleared a task later: StrictMode runs the mount effects twice, and the
	// second run's focus-at-end has to be overridden again.
	setTimeout(() => {
		if (pendingCaret === request) {
			pendingCaret = null;
		}
	}, 0);
	return request;
};

/** An inline mark the toolbar toggles over the editor's selection. */
export type WordInlineMark =
	| { mark: "code" }
	| { mark: "highlight"; color: string }
	| { mark: "color"; color: string }
	| { mark: "link"; url: string };

/** A block copied out of the flow: its object and everything it holds. */
export type WordClipboardBlock = {
	topId: string;
	objects: Record<string, ObjectState>;
	/** Connectors between what the block holds; they sit at the root. */
	connectors?: Record<string, ObjectState>;
};

export type WordOp =
	| { kind: "split"; text: RichText; start: number; end: number }
	| { kind: "mergeBackward"; text: RichText }
	| { kind: "mergeForward"; text: RichText }
	| {
			kind: "move";
			dir: -1 | 1;
			text: RichText;
			/** Keep this x on the new line; absent = end (up) / start (down). */
			clientX?: number;
	  }
	| {
			kind: "setKind";
			wordKind: WordKind;
			stripPrefix?: number;
			toggle?: boolean;
	  }
	| { kind: "indent"; dir: -1 | 1 }
	| { kind: "inline"; mark: WordInlineMark }
	| { kind: "insertFigure" }
	| { kind: "insertTable" }
	| { kind: "insertImage"; src: string; width: number; height: number }
	| { kind: "relayout" }
	/** Puts a figure's contents back after it was edited on its own canvas. */
	| {
			kind: "replaceFigure";
			figureId: string;
			doc: CanvasDoc;
			/** Whether the figure is selected after (default true); false while it is edited in place. */
			select?: boolean;
	  }
	| { kind: "removeBlocks"; ids: string[] }
	| {
			kind: "insertBlocks";
			blocks: WordClipboardBlock[];
			/** Insert after this child; absent = after the open / selected paragraph. */
			afterId?: string;
	  }
	| {
			kind: "openAt";
			objectId: string;
			clientX: number;
			clientY: number;
			/** A drag's press point: selects the text from it to clientX / clientY. */
			anchorClientX?: number;
			anchorClientY?: number;
	  }
	/** Opens a paragraph with the caret at its start or end. */
	| { kind: "openOffset"; objectId: string; at: "start" | "end" }
	/** Replaces flow blocks with one body paragraph holding `text`, opened with the caret after it. */
	| { kind: "replaceBlocks"; ids: string[]; text: string }
	/**
	 * Undo / redo that keeps writing: reopens an editor on the paragraph the step
	 * touched. Any open edit has to be ended (committed) by an earlier action.
	 */
	| { kind: "historyStep"; redo: boolean }
	| {
			kind: "clickFlow";
			flowId: string;
			clientX: number;
			clientY: number;
			worldY: number;
	  };

type Slots = Record<string, { text: RichText } & Record<string, unknown>>;

const toRuns = (rich: RichText): TextRun[] =>
	typeof rich === "string" ? [{ text: rich }] : rich;

const concatRichText = (a: RichText, b: RichText): RichText =>
	normalizeRichText([...toRuns(a), ...toRuns(b)]);

const isFlowParagraph = (
	object: ObjectState | undefined,
	objects: Record<string, ObjectState>,
): boolean =>
	object !== undefined &&
	object.type === TextFeatures.type &&
	object.parentId !== undefined &&
	isFlowState(objects[object.parentId]);

const readBodyText = (object: ObjectState): RichText =>
	readRichTextSlot(
		(object as unknown as { text: Slots }).text as never,
		"body",
	);

/** The flow paragraph the open edit is on, with where it sits. */
const readParagraph = (state: CanvasControllerState) => {
	const edit = readOpenTextEdit(state);
	if (edit === null || !isFlowParagraph(edit.object, state.objects)) {
		return null;
	}
	const flow = state.objects[edit.object.parentId as string] as FlowState;
	return {
		edit,
		object: edit.object,
		flow,
		index: flow.childIds.indexOf(edit.object.id),
	};
};

/** The flow child the selection names (editing or merely selected). */
const readTargetChild = (state: CanvasControllerState) => {
	const id = state.selection.objectIds[0];
	const object = id === undefined ? undefined : state.objects[id];
	if (
		state.selection.objectIds.length !== 1 ||
		object?.parentId === undefined ||
		!isFlowState(state.objects[object.parentId])
	) {
		return null;
	}
	return object;
};

/** The paragraph the selection names (editing or merely selected). */
const readTargetParagraph = (state: CanvasControllerState) => {
	const object = readTargetChild(state);
	if (object === null || !isFlowParagraph(object, state.objects)) {
		return null;
	}
	return object as ObjectState & { text: Slots };
};

/** Opens an edit on a paragraph, the caret where `caret` says. */
export const openWordEdit = (
	state: CanvasControllerState,
	objectId: string,
	caret: Omit<WordCaretRequest, "objectId">,
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const selected: CanvasControllerState = {
		...state,
		mode: NORMAL_MODE,
		selection: { objectIds: [objectId], part: null },
		multiSelectGroup: null,
		objectMenuOpenId: null,
	};
	const opened = StartTextEditCommand.execute(selected, registries);
	requestWordCaret({ objectId, ...caret });
	return opened;
};

/** A paragraph's object restyled and re-tagged as `kind`. */
const withKind = (
	object: ObjectState,
	kind: WordKind,
	level: number,
	text?: RichText,
): ObjectState => {
	const slots = (object as unknown as { text: Slots }).text;
	const body = slots.body;
	const meta = writeWordMeta(object, kind, level);
	const next: Record<string, unknown> = {
		...object,
		text: {
			...slots,
			body: { ...body, ...WORD_KIND_STYLES[kind], text: text ?? body.text },
		},
	};
	if (meta === undefined) {
		delete next.meta;
	} else {
		next.meta = meta;
	}
	return next as ObjectState;
};

const createParagraph = (
	flow: FlowState,
	text: RichText,
	kind: WordKind,
	level: number,
	registries: ICanvasRegistries,
): ObjectState => {
	const width = (flow as unknown as { width: number }).width;
	const padding = flow.padding ?? 24;
	const doc = registries.objectFactory.createDoc(
		TextFeatures.type,
		{ x: 0, y: 0 },
		{ textLayout: "block", width: width - 2 * padding },
	);
	const created = registries.objectMapper.toState(doc);
	const base = {
		...created,
		text: { body: { text: "" } },
		parentId: flow.id,
	} as ObjectState;
	return withKind(base, kind, level, text);
};

const withChildIds = (flow: FlowState, childIds: string[]): FlowState => ({
	...flow,
	childIds,
});

const bump = (state: CanvasControllerState): CanvasControllerState => ({
	...state,
	commitVersion: state.commitVersion + 1,
});

const adjacentParagraphId = (
	state: CanvasControllerState,
	flow: FlowState,
	index: number,
	dir: -1 | 1,
): string | null => {
	for (let i = index + dir; i >= 0 && i < flow.childIds.length; i += dir) {
		const id = flow.childIds[i];
		if (isFlowParagraph(state.objects[id], state.objects)) {
			return id;
		}
	}
	return null;
};

/** Removes an object and everything it holds, and connectors left hanging. */
const deleteSubtree = (
	objects: Record<string, ObjectState>,
	objectId: string,
): string[] => {
	const removed: string[] = [];
	const visit = (id: string) => {
		const object = objects[id];
		if (object === undefined) {
			return;
		}
		removed.push(id);
		const childIds = (object as { childIds?: string[] }).childIds ?? [];
		childIds.forEach(visit);
		delete objects[id];
	};
	visit(objectId);
	return removed;
};

const dropHangingConnectors = (
	state: CanvasControllerState,
	objects: Record<string, ObjectState>,
): string[] => {
	const rootIds = state.rootIds.filter((id) => {
		const object = objects[id];
		if (object === undefined) {
			return false;
		}
		if (object.type !== "connector") {
			return true;
		}
		const connector = object as unknown as {
			source?: { owner?: { id?: string } };
			target?: { owner?: { id?: string } };
		};
		const ends = [connector.source?.owner?.id, connector.target?.owner?.id];
		if (ends.some((end) => end !== undefined && objects[end] === undefined)) {
			delete objects[id];
			return false;
		}
		return true;
	});
	return rootIds;
};

const removeChild = (
	state: CanvasControllerState,
	flow: FlowState,
	objectId: string,
): CanvasControllerState => {
	const objects = { ...state.objects };
	deleteSubtree(objects, objectId);
	objects[flow.id] = withChildIds(
		flow,
		flow.childIds.filter((id) => id !== objectId),
	);
	return { ...state, objects, rootIds: dropHangingConnectors(state, objects) };
};

let idCounter = 0;
const freshSuffix = (): string =>
	`${Date.now().toString(36)}-${(idCounter++).toString(36)}`;

/** A small three-step diagram, written against the figure's own 0. */
const buildFigureDoc = (): CanvasDoc => {
	const suffix = freshSuffix();
	const id = (name: string) => `${name}-${suffix}`;
	const box = (name: string, x: number, label: string) => ({
		id: id(name),
		type: "rect",
		x,
		y: 50,
		width: 140,
		height: 56,
		text: label,
	});
	const link = (from: string, to: string) => ({
		id: id(`${from}-${to}`),
		type: "connector",
		endArrow: "FilledTriangle",
		source: {
			owner: { id: id(from) },
			anchor: { kind: "edge", side: "right", t: 0.5 },
		},
		target: {
			owner: { id: id(to) },
			anchor: { kind: "edge", side: "left", t: 0.5 },
		},
	});
	return {
		version: 1,
		root: [
			{
				id: id("figure"),
				type: "figure",
				x: 0,
				y: 0,
				width: 720,
				height: 160,
				children: [
					box("idea", 60, "Idea"),
					box("draft", 290, "Draft"),
					box("review", 520, "Review"),
				],
			},
			link("idea", "draft"),
			link("draft", "review"),
		],
	} as unknown as CanvasDoc;
};

/** The default look of a table written into the document. */
export const WORD_TABLE_STYLE = {
	strokeWidth: 1,
	stroke: "#8a94a3",
	fill: "#ffffff",
};
export const WORD_TABLE_HEADER_CELL = { fill: "#e8edf4", fontWeight: "bold" };

const buildTableDoc = (innerWidth: number): CanvasDoc => {
	const columnWidth = Math.floor(innerWidth / 3);
	const header = () => ({ text: "", ...WORD_TABLE_HEADER_CELL });
	return {
		version: 1,
		root: [
			{
				id: `table-${freshSuffix()}`,
				type: "table",
				x: 0,
				y: 0,
				...WORD_TABLE_STYLE,
				columns: [0, 1, 2].map(() => ({ width: columnWidth })),
				rows: [0, 1, 2].map(() => ({ height: 36 })),
				cells: [
					[header(), header(), header()],
					["", "", ""],
					["", "", ""],
				],
			},
		],
	} as unknown as CanvasDoc;
};

const buildImageDoc = (src: string, width: number, height: number): CanvasDoc =>
	({
		version: 1,
		root: [
			{
				id: `image-${freshSuffix()}`,
				type: "image",
				x: 0,
				y: 0,
				width,
				height,
				src,
			},
		],
	}) as unknown as CanvasDoc;

const innerWidthOf = (flow: FlowState): number =>
	(flow as unknown as { width: number }).width - 2 * (flow.padding ?? 24);

/** Where a block goes: the flow, and the index after the target child. */
const readInsertPoint = (
	state: CanvasControllerState,
	committed: CanvasControllerState,
	afterId?: string,
) => {
	const target =
		afterId !== undefined ? committed.objects[afterId] : readTargetChild(state);
	const flowId =
		target?.parentId ??
		committed.rootIds.find((id) => isFlowState(committed.objects[id]));
	const flow = flowId === undefined ? undefined : committed.objects[flowId];
	if (!isFlowState(flow)) {
		return null;
	}
	const at =
		target != null && committed.objects[target.id] !== undefined
			? flow.childIds.indexOf(target.id) + 1
			: flow.childIds.length;
	return { flow, at };
};

/**
 * Puts a mapped mini document (its first root object) into the flow at the
 * insert point, with a paragraph after it when none follows.
 */
const insertMiniDoc = (
	state: CanvasControllerState,
	mini: CanvasDoc,
	registries: ICanvasRegistries,
): CanvasControllerState | null => {
	const committed = commitTextEditIfNeeded(state, registries);
	const point = readInsertPoint(state, committed);
	if (point === null) {
		return null;
	}
	const { flow, at } = point;
	const mapped = canvasToState(
		mini,
		registries.objectMapper as never,
		registries.objectContentResizer as never,
	);
	const blockId = mapped.rootIds[0];
	const objects: Record<string, ObjectState> = {
		...committed.objects,
		...mapped.objects,
		[blockId]: { ...mapped.objects[blockId], parentId: flow.id },
	};
	const childIds = [...flow.childIds];
	const needsParagraphAfter = !isFlowParagraph(
		committed.objects[childIds[at]],
		committed.objects,
	);
	const after = createParagraph(flow, "", "body", 0, registries);
	childIds.splice(at, 0, blockId, ...(needsParagraphAfter ? [after.id] : []));
	if (needsParagraphAfter) {
		objects[after.id] = after;
	}
	objects[flow.id] = withChildIds(flow, childIds);
	return bump({
		...committed,
		objects,
		rootIds: [...committed.rootIds, ...mapped.rootIds.slice(1)],
		mode: NORMAL_MODE,
		selection: { objectIds: [], part: null },
		multiSelectGroup: null,
	});
};

/** Whether every character of a range carries a mark. */
const hasMark = (
	text: RichText,
	start: number,
	end: number,
	key: keyof InlineTextStyle,
	value?: string,
): boolean => {
	const shared = readRichTextRangeStyle(text, start, end, {});
	return value === undefined
		? shared[key] !== undefined
		: shared[key] === value;
};

/**
 * Writes `objects` and puts the caret on `targetId`: in the editor already open
 * on it when there is one (so keystrokes typed meanwhile are not lost to a
 * reopening editor), otherwise in a newly opened one.
 */
const updateInPlaceOrOpen = (
	state: CanvasControllerState,
	objects: Record<string, ObjectState>,
	targetId: string,
	text: RichText,
	caret: { offset: number; end?: number },
	registries: ICanvasRegistries,
): CanvasControllerState => {
	const edit = readOpenTextEdit(state);
	if (edit !== null && edit.object.id === targetId) {
		requestWordCaret({ objectId: targetId, ...caret });
		return bump({
			...state,
			objects,
			mode: {
				kind: "textEdit",
				draft: {
					...edit.draft,
					text,
					selection: { start: caret.offset, end: caret.end ?? caret.offset },
				},
			},
		} as CanvasControllerState);
	}
	return openWordEdit(bump({ ...state, objects }), targetId, caret, registries);
};

/** Each flow paragraph's plain text, in document order. */
const readParagraphTexts = (
	state: CanvasControllerState,
): Map<string, string> => {
	const texts = new Map<string, string>();
	for (const flowId of state.rootIds) {
		const flow = state.objects[flowId];
		if (!isFlowState(flow)) {
			continue;
		}
		for (const id of flow.childIds) {
			const child = state.objects[id];
			if (isFlowParagraph(child, state.objects)) {
				texts.set(id, richTextToPlain(readBodyText(child)));
			}
		}
	}
	return texts;
};

/**
 * Where the caret goes after an undo / redo: the start of a paragraph the step
 * brought back, else where a paragraph's text changed, else the paragraph that
 * was being edited.
 */
const findHistoryCaret = (
	before: CanvasControllerState,
	after: CanvasControllerState,
	editedId: string | undefined,
): { id: string; offset: number } | null => {
	const oldTexts = readParagraphTexts(before);
	const newTexts = readParagraphTexts(after);
	const wasRemoved = [...oldTexts.keys()].some((id) => !newTexts.has(id));
	for (const id of newTexts.keys()) {
		if (!oldTexts.has(id)) {
			return { id, offset: 0 };
		}
	}
	for (const [id, newText] of newTexts) {
		const oldText = oldTexts.get(id) as string;
		if (oldText === newText) {
			continue;
		}
		// A paragraph joined back (an undone split): the caret at the seam.
		if (wasRemoved && newText.startsWith(oldText)) {
			return { id, offset: oldText.length };
		}
		let prefix = 0;
		while (
			prefix < oldText.length &&
			prefix < newText.length &&
			oldText[prefix] === newText[prefix]
		) {
			prefix++;
		}
		let suffix = 0;
		while (
			suffix < Math.min(oldText.length, newText.length) - prefix &&
			oldText[oldText.length - 1 - suffix] ===
				newText[newText.length - 1 - suffix]
		) {
			suffix++;
		}
		// After what the step put back, or where it took text out.
		return { id, offset: newText.length - suffix };
	}
	// Only paragraphs taken out: the end of the one before the first of them.
	const oldIds = [...oldTexts.keys()];
	const firstRemoved = oldIds.findIndex((id) => !newTexts.has(id));
	if (firstRemoved >= 0) {
		const kept =
			oldIds
				.slice(0, firstRemoved)
				.reverse()
				.find((id) => newTexts.has(id)) ??
			oldIds.slice(firstRemoved).find((id) => newTexts.has(id));
		if (kept !== undefined) {
			return { id: kept, offset: (newTexts.get(kept) as string).length };
		}
	}
	if (editedId !== undefined && newTexts.has(editedId)) {
		return { id: editedId, offset: (newTexts.get(editedId) as string).length };
	}
	return null;
};

/**
 * Applies one word-mode operation. Returns null when it does not apply, which
 * leaves the state untouched.
 */
export const applyWordOp = (
	state: CanvasControllerState,
	op: WordOp,
	registries: ICanvasRegistries,
): CanvasControllerState | null => {
	switch (op.kind) {
		case "split": {
			const paragraph = readParagraph(state);
			if (paragraph === null) {
				return null;
			}
			const { object, flow, index, edit } = paragraph;
			const kind = readWordKind(object);
			const level = readWordLevel(object);
			const length = richTextLength(op.text);
			// Enter on an empty list item or quote ends it.
			if (length === 0 && (isListKind(kind) || kind === "quote")) {
				const objects = {
					...state.objects,
					[object.id]: withKind(object, "body", 0, ""),
				};
				return updateInPlaceOrOpen(
					state,
					objects,
					object.id,
					"",
					{ offset: 0 },
					registries,
				);
			}
			const start = Math.max(op.start, 0);
			const left = sliceRichText(op.text, 0, start);
			const right = sliceRichText(op.text, op.end, length);
			// A list or quote continues; anything else continues as body text.
			const nextKind: WordKind =
				isListKind(kind) || kind === "quote" ? kind : "body";
			const created = createParagraph(flow, right, nextKind, level, registries);
			const childIds = [...flow.childIds];
			childIds.splice(index + 1, 0, created.id);
			const objects = {
				...state.objects,
				[object.id]: {
					...object,
					text: writeRichTextSlot(object.text, edit.textSlotId, left),
				} as ObjectState,
				[created.id]: created,
				[flow.id]: withChildIds(flow, childIds),
			};
			return openWordEdit(
				bump({ ...state, objects }),
				created.id,
				{ offset: 0 },
				registries,
			);
		}

		case "mergeBackward": {
			const paragraph = readParagraph(state);
			if (paragraph === null) {
				return null;
			}
			const { object, flow, index } = paragraph;
			const kind = readWordKind(object);
			// Backspace at the start of a nested item outdents it, of any other
			// kind turns it into body text, before it merges anything.
			if (isListKind(kind) && readWordLevel(object) > 0) {
				const objects = {
					...state.objects,
					[object.id]: withKind(object, kind, 0, op.text),
				};
				return updateInPlaceOrOpen(
					state,
					objects,
					object.id,
					op.text,
					{ offset: 0 },
					registries,
				);
			}
			if (kind !== "body") {
				const objects = {
					...state.objects,
					[object.id]: withKind(object, "body", 0, op.text),
				};
				return updateInPlaceOrOpen(
					state,
					objects,
					object.id,
					op.text,
					{ offset: 0 },
					registries,
				);
			}
			const previousId = index > 0 ? flow.childIds[index - 1] : undefined;
			const previous =
				previousId === undefined ? undefined : state.objects[previousId];
			if (previous === undefined) {
				return null;
			}
			if (!isFlowParagraph(previous, state.objects)) {
				// A block above: an empty paragraph goes, a full one stays.
				if (richTextLength(op.text) !== 0) {
					return null;
				}
				const removed = removeChild(state, flow, object.id);
				const above = adjacentParagraphId(state, flow, index, -1);
				if (above === null) {
					return bump({
						...removed,
						mode: NORMAL_MODE,
						selection: { objectIds: [previous.id], part: null },
					});
				}
				return openWordEdit(
					bump(removed),
					above,
					{ offset: richTextLength(readBodyText(state.objects[above])) },
					registries,
				);
			}
			const previousSlots = (previous as unknown as { text: Slots }).text;
			const previousText = readBodyText(previous);
			const joinAt = richTextLength(previousText);
			const merged = concatRichText(previousText, op.text);
			const removed = removeChild(state, flow, object.id);
			const objects = {
				...removed.objects,
				[previous.id]: {
					...previous,
					text: writeRichTextSlot(previousSlots as never, "body", merged),
				} as ObjectState,
			};
			return openWordEdit(
				bump({ ...removed, objects }),
				previous.id,
				{ offset: joinAt },
				registries,
			);
		}

		case "mergeForward": {
			const paragraph = readParagraph(state);
			if (paragraph === null) {
				return null;
			}
			const { object, flow, index, edit } = paragraph;
			const nextId = flow.childIds[index + 1];
			const next = nextId === undefined ? undefined : state.objects[nextId];
			if (next === undefined || !isFlowParagraph(next, state.objects)) {
				return null;
			}
			const nextText = readBodyText(next);
			const joinAt = richTextLength(op.text);
			const merged = concatRichText(op.text, nextText);
			const removed = removeChild(state, flow, next.id);
			const objects = {
				...removed.objects,
				[object.id]: {
					...object,
					text: writeRichTextSlot(object.text, edit.textSlotId, merged),
				} as ObjectState,
			};
			return openWordEdit(
				bump({ ...removed, objects }),
				object.id,
				{ offset: joinAt },
				registries,
			);
		}

		case "move": {
			const paragraph = readParagraph(state);
			if (paragraph === null) {
				return null;
			}
			const { flow, index } = paragraph;
			const targetId = adjacentParagraphId(state, flow, index, op.dir);
			if (targetId === null) {
				return null;
			}
			const committed = commitTextEditIfNeeded(state, registries);
			if (committed.objects[targetId] === undefined) {
				return null;
			}
			const targetText = readBodyText(committed.objects[targetId]);
			const caret: Omit<WordCaretRequest, "objectId"> =
				op.clientX === undefined
					? { offset: op.dir === -1 ? richTextLength(targetText) : 0 }
					: { clientX: op.clientX, line: op.dir === -1 ? "last" : "first" };
			return openWordEdit(committed, targetId, caret, registries);
		}

		case "setKind": {
			const target = readTargetParagraph(state);
			if (target === null) {
				return null;
			}
			const edit = readOpenTextEdit(state);
			let text: RichText =
				edit !== null ? edit.draft.text : readBodyText(target);
			const strip = op.stripPrefix ?? 0;
			if (strip > 0) {
				text = sliceRichText(text, strip, richTextLength(text));
			}
			const current = readWordKind(target);
			const kind: WordKind =
				op.toggle === true && current === op.wordKind ? "body" : op.wordKind;
			const objects = {
				...state.objects,
				[target.id]: withKind(
					target,
					kind,
					isListKind(kind) ? readWordLevel(target) : 0,
					text,
				),
			};
			const selection = edit?.draft.selection;
			return updateInPlaceOrOpen(
				state,
				objects,
				target.id,
				text,
				strip > 0
					? { offset: 0 }
					: {
							offset: selection?.start ?? richTextLength(text),
							end: selection?.end,
						},
				registries,
			);
		}

		case "indent": {
			const target = readTargetParagraph(state);
			if (target === null) {
				return null;
			}
			const kind = readWordKind(target);
			if (!isListKind(kind)) {
				return null;
			}
			const level = Math.min(1, Math.max(0, readWordLevel(target) + op.dir));
			if (level === readWordLevel(target)) {
				return null;
			}
			const edit = readOpenTextEdit(state);
			const text: RichText =
				edit !== null ? edit.draft.text : readBodyText(target);
			const objects = {
				...state.objects,
				[target.id]: withKind(target, kind, level, text),
			};
			const selection = edit?.draft.selection;
			return updateInPlaceOrOpen(
				state,
				objects,
				target.id,
				text,
				{ offset: selection?.start ?? 0, end: selection?.end },
				registries,
			);
		}

		case "inline": {
			const paragraph = readParagraph(state);
			if (paragraph === null) {
				return null;
			}
			const { object, edit } = paragraph;
			const selection = edit.draft.selection;
			if (selection === undefined || selection.start === selection.end) {
				return null;
			}
			const { start, end } = selection;
			const text = edit.draft.text;
			const { mark } = op;
			let styled: RichText;
			if (mark.mark === "code") {
				const on = !hasMark(text, start, end, "code");
				styled = mapRichTextRangeStyle(text, start, end, (run) => {
					const next = { ...run };
					if (on) {
						next.code = "true";
						next.fontFamily = WORD_KIND_STYLES.code.fontFamily;
					} else {
						delete next.code;
						delete next.fontFamily;
					}
					return next;
				});
			} else {
				const key: keyof InlineTextStyle =
					mark.mark === "color" ? "fontColor" : mark.mark;
				const value = mark.mark === "link" ? mark.url : mark.color;
				const on = !hasMark(text, start, end, key, value);
				styled = mapRichTextRangeStyle(text, start, end, (run) => {
					const next: Record<string, unknown> = { ...run };
					if (on && value !== "") {
						next[key] = value;
					} else {
						delete next[key];
					}
					return next as InlineTextStyle;
				});
			}
			// The editor stays open: only the draft (and the slot) take the marks,
			// so the selection the editor reported is kept.
			const objects = {
				...state.objects,
				[object.id]: {
					...object,
					text: writeRichTextSlot(object.text, edit.textSlotId, styled),
				} as ObjectState,
			};
			const draft = edit.draft;
			return bump({
				...state,
				objects,
				// A pick from a dropdown of the text menu (WordTextMenu) closes it.
				objectMenuOpenId: null,
				mode: { kind: "textEdit", draft: { ...draft, text: styled } },
			} as CanvasControllerState);
		}

		case "insertFigure": {
			const inserted = insertMiniDoc(state, buildFigureDoc(), registries);
			if (inserted === null) {
				return null;
			}
			// The starter drawing is held as the figure's drawing (wordFigurePack).
			const packed = packWordFigures(inserted, registries);
			const flowIds = packed.rootIds.filter((id) =>
				isFlowState(packed.objects[id]),
			);
			return {
				...packed,
				objects: layoutStateFlows(
					packed.objects,
					flowIds,
					packed.objects,
					registries,
				),
			};
		}

		case "insertTable": {
			const flowId = state.rootIds.find((id) => isFlowState(state.objects[id]));
			const flow = flowId === undefined ? undefined : state.objects[flowId];
			if (!isFlowState(flow)) {
				return null;
			}
			return insertMiniDoc(
				state,
				buildTableDoc(innerWidthOf(flow)),
				registries,
			);
		}

		case "insertImage": {
			const flowId = state.rootIds.find((id) => isFlowState(state.objects[id]));
			const flow = flowId === undefined ? undefined : state.objects[flowId];
			if (!isFlowState(flow)) {
				return null;
			}
			const maxWidth = innerWidthOf(flow);
			const scale = Math.min(1, maxWidth / Math.max(1, op.width));
			return insertMiniDoc(
				state,
				buildImageDoc(
					op.src,
					Math.round(op.width * scale),
					Math.round(op.height * scale),
				),
				registries,
			);
		}

		case "replaceFigure": {
			// Back from the figure's canvas with nothing changed: no step to undo.
			const current = state.objects[op.figureId];
			if (
				current !== undefined &&
				(current as { childIds?: string[] }).childIds?.length === 0 &&
				JSON.stringify(readWordFigureCanvas(current)?.doc ?? null) ===
					JSON.stringify(op.doc)
			) {
				return null;
			}
			const committed = commitTextEditIfNeeded(state, registries);
			const replaced = replaceFigureContents(
				{ ...committed, mode: NORMAL_MODE },
				op.figureId,
				op.doc,
				registries,
				op.select ?? true,
			);
			if (replaced === null) {
				return null;
			}
			const flowIds = replaced.rootIds.filter((id) =>
				isFlowState(replaced.objects[id]),
			);
			return {
				...replaced,
				objects: layoutStateFlows(
					replaced.objects,
					flowIds,
					replaced.objects,
					registries,
				),
			};
		}

		case "relayout": {
			// A figure still holding its shapes as children holds them as its drawing.
			const original = state;
			state = packWordFigures(state, registries);
			const flowIds = state.rootIds.filter((id) =>
				isFlowState(state.objects[id]),
			);
			// Every paragraph is drawn the way its kind says, whatever the file holds.
			let restyled: Record<string, ObjectState> | null = null;
			for (const flowId of flowIds) {
				for (const childId of (state.objects[flowId] as FlowState).childIds) {
					const child = state.objects[childId];
					if (!isFlowParagraph(child, state.objects)) {
						continue;
					}
					const kind = readWordKind(child);
					const body = (child as unknown as { text: Slots }).text.body;
					const style = WORD_KIND_STYLES[kind];
					if (
						(Object.keys(style) as (keyof typeof style)[]).some(
							(key) => body[key] !== style[key],
						)
					) {
						restyled ??= { ...state.objects };
						restyled[childId] = withKind(child, kind, readWordLevel(child));
					}
				}
			}
			const base = restyled ?? state.objects;
			const objects = layoutStateFlows(base, flowIds, base, registries);
			return objects === original.objects && state === original
				? null
				: { ...state, objects };
		}

		case "removeBlocks": {
			const committed = commitTextEditIfNeeded(state, registries);
			const objects = { ...committed.objects };
			const flowIds = new Set<string>();
			for (const id of op.ids) {
				const object = objects[id];
				if (
					object?.parentId !== undefined &&
					isFlowState(objects[object.parentId])
				) {
					flowIds.add(object.parentId);
					deleteSubtree(objects, id);
				}
			}
			if (flowIds.size === 0) {
				return null;
			}
			let firstFlow: FlowState | undefined;
			for (const flowId of flowIds) {
				const flow = objects[flowId] as FlowState;
				const childIds = flow.childIds.filter(
					(id) => objects[id] !== undefined,
				);
				const kept = withChildIds(flow, childIds);
				objects[flowId] = kept;
				firstFlow ??= kept;
			}
			let next: CanvasControllerState = {
				...committed,
				objects,
				rootIds: dropHangingConnectors(committed, objects),
				mode: NORMAL_MODE,
				selection: { objectIds: [], part: null },
				multiSelectGroup: null,
			};
			// An empty sheet keeps one paragraph to type in.
			if (firstFlow !== undefined && firstFlow.childIds.length === 0) {
				const created = createParagraph(firstFlow, "", "body", 0, registries);
				next = {
					...next,
					objects: {
						...next.objects,
						[created.id]: created,
						[firstFlow.id]: withChildIds(firstFlow, [created.id]),
					},
				};
			}
			return bump(next);
		}

		case "insertBlocks": {
			const committed = commitTextEditIfNeeded(state, registries);
			const point = readInsertPoint(state, committed, op.afterId);
			if (point === null || op.blocks.length === 0) {
				return null;
			}
			const { flow, at } = point;
			const objects: Record<string, ObjectState> = { ...committed.objects };
			const topIds: string[] = [];
			const connectorIds: string[] = [];
			for (const block of op.blocks) {
				Object.assign(objects, block.objects);
				Object.assign(objects, block.connectors ?? {});
				connectorIds.push(...Object.keys(block.connectors ?? {}));
				objects[block.topId] = {
					...block.objects[block.topId],
					parentId: flow.id,
				} as ObjectState;
				topIds.push(block.topId);
			}
			const childIds = [...flow.childIds];
			childIds.splice(at, 0, ...topIds);
			objects[flow.id] = withChildIds(flow, childIds);
			return bump({
				...committed,
				objects,
				rootIds: [...committed.rootIds, ...connectorIds],
				mode: NORMAL_MODE,
				selection: { objectIds: [], part: null },
				multiSelectGroup: null,
			});
		}

		case "openAt": {
			return openWordEdit(
				state,
				op.objectId,
				{
					clientX: op.clientX,
					clientY: op.clientY,
					anchorClientX: op.anchorClientX,
					anchorClientY: op.anchorClientY,
				},
				registries,
			);
		}

		case "openOffset": {
			const committed = commitTextEditIfNeeded(state, registries);
			const target = committed.objects[op.objectId];
			if (!isFlowParagraph(target, committed.objects)) {
				return null;
			}
			const length = richTextLength(readBodyText(target));
			return openWordEdit(
				committed,
				op.objectId,
				{ offset: op.at === "end" ? length : 0 },
				registries,
			);
		}

		case "replaceBlocks": {
			const committed = commitTextEditIfNeeded(state, registries);
			const first = committed.objects[op.ids[0]];
			const flow =
				first?.parentId === undefined
					? undefined
					: committed.objects[first.parentId];
			if (!isFlowState(flow)) {
				return null;
			}
			const firstIndex = flow.childIds.indexOf(first.id);
			const objects = { ...committed.objects };
			for (const id of op.ids) {
				if (objects[id]?.parentId === flow.id) {
					deleteSubtree(objects, id);
				}
			}
			const kept = flow.childIds.filter((id) => objects[id] !== undefined);
			const at = flow.childIds
				.slice(0, firstIndex)
				.filter((id) => objects[id] !== undefined).length;
			const created = createParagraph(flow, op.text, "body", 0, registries);
			kept.splice(at, 0, created.id);
			objects[created.id] = created;
			objects[flow.id] = withChildIds(flow, kept);
			return openWordEdit(
				bump({
					...committed,
					objects,
					rootIds: dropHangingConnectors(committed, objects),
				}),
				created.id,
				{ offset: op.text.length },
				registries,
			);
		}

		case "historyStep": {
			if (state.mode.kind === "textEdit") {
				return null;
			}
			const command = op.redo ? RedoCommand : UndoCommand;
			const stack = op.redo ? state.history.future : state.history.past;
			if (stack.length === 0) {
				return null;
			}
			const editedId = state.selection.objectIds[0];
			const after = command.execute(state, registries);
			if (after === state) {
				return null;
			}
			const target = findHistoryCaret(state, after, editedId);
			const cleared: CanvasControllerState = {
				...after,
				mode: NORMAL_MODE,
				selection: { objectIds: [], part: null },
				multiSelectGroup: null,
			};
			if (target === null) {
				return cleared;
			}
			return openWordEdit(
				cleared,
				target.id,
				{ offset: target.offset },
				registries,
			);
		}

		case "clickFlow": {
			const flow = state.objects[op.flowId];
			if (!isFlowState(flow)) {
				return null;
			}
			// The child whose band holds the click, or the nearest one.
			let best: { id: string; distance: number; bottom: number } | null = null;
			let lastBottom = -Infinity;
			for (const id of flow.childIds) {
				const child = state.objects[id];
				if (child === undefined || !isFrame(child)) {
					continue;
				}
				const rect = convertFrameToRect(child);
				const bottom = rect.y + rect.height;
				lastBottom = Math.max(lastBottom, bottom);
				const distance =
					op.worldY < rect.y
						? rect.y - op.worldY
						: op.worldY > bottom
							? op.worldY - bottom
							: 0;
				if (best === null || distance < best.distance) {
					best = { id, distance, bottom };
				}
			}
			const lastId = flow.childIds[flow.childIds.length - 1];
			const last = lastId === undefined ? undefined : state.objects[lastId];
			if (op.worldY > lastBottom + 8 || last === undefined) {
				// Below everything: type into an empty last paragraph, or add one.
				if (
					last !== undefined &&
					isFlowParagraph(last, state.objects) &&
					richTextLength(readBodyText(last)) === 0
				) {
					return openWordEdit(state, last.id, { offset: 0 }, registries);
				}
				const created = createParagraph(flow, "", "body", 0, registries);
				const objects = {
					...state.objects,
					[created.id]: created,
					[flow.id]: withChildIds(flow, [...flow.childIds, created.id]),
				};
				return openWordEdit(
					bump({ ...state, objects }),
					created.id,
					{ offset: 0 },
					registries,
				);
			}
			if (
				best !== null &&
				isFlowParagraph(state.objects[best.id], state.objects)
			) {
				return openWordEdit(
					state,
					best.id,
					{ clientX: op.clientX, clientY: op.clientY },
					registries,
				);
			}
			// A click beside a figure selects the figure, the way into opening it.
			return {
				...state,
				selection: { objectIds: best === null ? [] : [best.id], part: null },
				multiSelectGroup: null,
			};
		}
	}
};

/** Whether a state's object is a flow paragraph (for the editor's keys). */
export const isWordParagraph = (
	objectId: string,
	objects: Record<string, ObjectState>,
): boolean => isWordMode() && isFlowParagraph(objects[objectId], objects);

/** The kind of a paragraph, for the editor's keys. */
export const readWordParagraphKind = (
	objectId: string,
	objects: Record<string, ObjectState>,
): WordKind => readWordKind(objects[objectId]);

/**
 * Keeps the page horizontally centred on the root flow and the vertical scroll
 * within the sheet.
 */
export const clampWordViewport = (
	state: CanvasControllerState,
): CanvasControllerState => {
	const flowId = state.rootIds.find((id) => isFlowState(state.objects[id]));
	const flow = flowId === undefined ? undefined : state.objects[flowId];
	if (flow === undefined || !isFrame(flow)) {
		return state;
	}
	if (
		state.selection.objectIds.length === 1 &&
		state.selection.objectIds[0] === flowId &&
		state.drag === null
	) {
		// The sheet itself is never the selection in word mode.
		state = {
			...state,
			selection: { objectIds: [], part: null },
			multiSelectGroup: null,
		};
	}
	const rect = convertFrameToRect(flow);
	const { viewport } = state;
	if (viewport.width === 0 || viewport.height === 0) {
		return state;
	}
	const viewWidth = viewport.width / viewport.zoom;
	const viewHeight = viewport.height / viewport.zoom;
	const minX = rect.x + rect.width / 2 - viewWidth / 2;
	const top = rect.y - 48 / viewport.zoom;
	const bottom = Math.max(
		top,
		rect.y + rect.height + 240 / viewport.zoom - viewHeight,
	);
	const minY = Math.min(Math.max(viewport.minY, top), bottom);
	if (minX === viewport.minX && minY === viewport.minY) {
		return state;
	}
	return { ...state, viewport: { ...viewport, minX, minY } };
};

/** The one canvas on the page, reachable from the editor and the host page. */
export type WordBridge = {
	dispatch: (action: import("../reducer/CanvasActions").CanvasAction) => void;
	getState: () => CanvasControllerState;
	/** A figure's contents as a document of their own (wordFigureEdit). */
	extractFigure?: (figureId: string) => WordFigureExtract | null;
	/** Where a figure's drawing sits on the page (calcWordFigureView); null when the id is not a figure. */
	/** A drawing's bounds in its own coordinates, measured as the page measures it; null when empty. */
	measureFigureDoc?: (doc: CanvasDoc) => Rect | null;
	figureView?: (
		figureId: string,
	) => (WordFigureView & { x: number; y: number; width: number }) | null;
};

export const setWordBridge = (bridge: WordBridge): void => {
	(globalThis as { __jiscribeWord?: WordBridge }).__jiscribeWord = bridge;
};

export const getWordBridge = (): WordBridge | undefined =>
	(globalThis as { __jiscribeWord?: WordBridge }).__jiscribeWord;

/** Whether the selection is the sheet or one of its paragraphs (drawn bare in word mode). */
export const isWordWritingSelection = (
	selectedIds: readonly string[],
	objects: Record<string, ObjectState>,
): boolean =>
	isWordMode() &&
	selectedIds.length === 1 &&
	(isFlowState(objects[selectedIds[0]]) ||
		isFlowParagraph(objects[selectedIds[0]], objects));

/** Drops a caret request once the user types or clicks: it was for the opening only. */
export const clearWordCaret = (): void => {
	pendingCaret = null;
};

// PROTOTYPE (word mode): a crude word-processor layer over a root flow. Not
// production code — module-level state, a window flag, and shortcuts throughout.
import type { CanvasDoc } from "@jiscribe/doc/model/canvas/CanvasDoc";
import { TextFeatures } from "@jiscribe/doc/model/objects/primitives/TextDoc";
import type {
	RichText,
	TextRun,
} from "@jiscribe/doc/model/objects/types/text/RichText";
import {
	normalizeRichText,
	richTextLength,
	richTextToPlain,
	sliceRichText,
} from "@jiscribe/doc/rules/text/rich/richText";
import { convertFrameToRect, isFrame } from "@jiscribe/geometry";

import type { ObjectState } from "../../states/objects/base/ObjectState";
import { isFlowState } from "../../states/objects/primitives/flow/FlowState";
import type { FlowState } from "../../states/objects/primitives/flow/FlowState";
import {
	readRichTextSlot,
	writeRichTextSlot,
} from "../../states/objects/types/TextSlots";
import { canvasToState } from "../../states/canvas/CanvasMapper";
import type { CanvasControllerState } from "../CanvasTypes";
import { StartTextEditCommand } from "../commands/text/StartTextEditCommand";
import type { ICanvasRegistries } from "../registries/ICanvasRegistries";
import { commitTextEditIfNeeded } from "../utils/commitTextEditIfNeeded";
import { NORMAL_MODE } from "../utils/normalMode";
import { readOpenTextEdit } from "../utils/readOpenTextEdit";

type WordGlobal = {
	__JISCRIBE_WORD_MODE__?: boolean;
};

/** Whether the page turned word mode on (window.__JISCRIBE_WORD_MODE__). */
export const isWordMode = (): boolean =>
	(globalThis as WordGlobal).__JISCRIBE_WORD_MODE__ === true;

/** Where the next editor opened on `objectId` puts its caret. */
export type WordCaretRequest = {
	objectId: string;
	/** Character offset; wins over the point. */
	offset?: number;
	/** A client point to put the caret nearest to (clamped into the editor). */
	clientX?: number;
	clientY?: number;
	/** With clientX only: which line of the editor the point is on. */
	line?: "first" | "last";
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

export type WordParagraphStyle = "title" | "h1" | "h2" | "body";

export const WORD_STYLES: Record<
	WordParagraphStyle,
	{ fontSize: number; fontWeight: string }
> = {
	title: { fontSize: 32, fontWeight: "bold" },
	h1: { fontSize: 24, fontWeight: "bold" },
	h2: { fontSize: 19, fontWeight: "bold" },
	body: { fontSize: 16, fontWeight: "normal" },
};

export const BULLET_PREFIX = "•  ";

export const readWordStyle = (object: ObjectState): WordParagraphStyle => {
	const slot = (object as { text?: Record<string, { fontSize?: number }> })
		.text?.body;
	const size = slot?.fontSize ?? 16;
	if (size >= 30) {
		return "title";
	}
	if (size >= 22) {
		return "h1";
	}
	if (size >= 18) {
		return "h2";
	}
	return "body";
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
	| { kind: "setStyle"; style: WordParagraphStyle; stripPrefix?: number; caret?: number }
	| { kind: "toggleBullet"; stripPrefix?: number; caret?: number }
	| { kind: "insertFigure" }
	| { kind: "openAt"; objectId: string; clientX: number; clientY: number }
	| { kind: "clickFlow"; flowId: string; clientX: number; clientY: number; worldY: number };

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

/** The paragraph the selection names (editing or merely selected). */
const readTargetParagraph = (state: CanvasControllerState) => {
	const id = state.selection.objectIds[0];
	const object = id === undefined ? undefined : state.objects[id];
	if (state.selection.objectIds.length !== 1 || !isFlowParagraph(object, state.objects)) {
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

const createParagraph = (
	_state: CanvasControllerState,
	flow: FlowState,
	slots: Slots,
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
	return { ...created, text: slots, parentId: flow.id } as ObjectState;
};

const withChildIds = (flow: FlowState, childIds: string[]): FlowState => ({
	...flow,
	childIds,
});

const bump = (state: CanvasControllerState): CanvasControllerState => ({
	...state,
	commitVersion: state.commitVersion + 1,
});

const prefixLength = (text: RichText): number =>
	richTextToPlain(text).startsWith(BULLET_PREFIX) ? BULLET_PREFIX.length : 0;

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

const removeChild = (
	state: CanvasControllerState,
	flow: FlowState,
	objectId: string,
): CanvasControllerState => {
	const objects = { ...state.objects };
	delete objects[objectId];
	objects[flow.id] = withChildIds(
		flow,
		flow.childIds.filter((id) => id !== objectId),
	);
	return { ...state, objects };
};

let figureCounter = 0;

/** A small three-step diagram, written against the figure's own 0. */
const buildFigureDoc = (): CanvasDoc => {
	const suffix = `${Date.now().toString(36)}-${(figureCounter++).toString(36)}`;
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
			const length = richTextLength(op.text);
			const prefix = prefixLength(op.text);
			// Enter on an empty bullet ends the list.
			if (prefix > 0 && length === prefix) {
				const slots = writeRichTextSlot(object.text, edit.textSlotId, "");
				const objects = {
					...state.objects,
					[object.id]: { ...object, text: slots } as ObjectState,
				};
				return openWordEdit(
					bump({ ...state, objects }),
					object.id,
					{ offset: 0 },
					registries,
				);
			}
			const start = Math.max(op.start, 0);
			const left = sliceRichText(op.text, 0, start);
			let right = sliceRichText(op.text, op.end, length);
			if (prefix > 0) {
				right = concatRichText(BULLET_PREFIX, right);
			}
			const slots = object.text as unknown as Slots;
			const slot = slots[edit.textSlotId];
			const isHeading = readWordStyle(object) !== "body";
			const newSlot: Slots[string] = {
				...slot,
				text: right,
				// Enter at the end of a heading continues with body text.
				...(isHeading && richTextLength(right) === 0 ? WORD_STYLES.body : {}),
			};
			const created = createParagraph(
				state,
				flow,
				{ ...slots, [edit.textSlotId]: newSlot },
				registries,
			);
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
				{ offset: prefix },
				registries,
			);
		}

		case "mergeBackward": {
			const paragraph = readParagraph(state);
			if (paragraph === null) {
				return null;
			}
			const { object, flow, index, edit } = paragraph;
			// Backspace at the start of a bullet drops the bullet first.
			const prefix = prefixLength(op.text);
			if (prefix > 0) {
				const stripped = sliceRichText(op.text, prefix, richTextLength(op.text));
				const objects = {
					...state.objects,
					[object.id]: {
						...object,
						text: writeRichTextSlot(object.text, edit.textSlotId, stripped),
					} as ObjectState,
				};
				return openWordEdit(bump({ ...state, objects }), object.id, { offset: 0 }, registries);
			}
			// Backspace at the start of a heading turns it into body text first.
			if (readWordStyle(object) !== "body" && index > 0) {
				// fall through to merge, as editors do — keeps it simple
			}
			const previousId = index > 0 ? flow.childIds[index - 1] : undefined;
			const previous =
				previousId === undefined ? undefined : state.objects[previousId];
			if (previous === undefined) {
				return null;
			}
			if (!isFlowParagraph(previous, state.objects)) {
				// A figure above: an empty paragraph goes, a full one stays.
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
				const aboveText = readRichTextSlot(
					(state.objects[above] as unknown as { text: Slots }).text as never,
					"body",
				);
				return openWordEdit(
					bump(removed),
					above,
					{ offset: richTextLength(aboveText) },
					registries,
				);
			}
			const previousSlots = (previous as unknown as { text: Slots }).text;
			const previousText = readRichTextSlot(previousSlots as never, "body");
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
			const nextSlots = (next as unknown as { text: Slots }).text;
			const nextText = readRichTextSlot(nextSlots as never, "body");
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
			const targetText = readRichTextSlot(
				(committed.objects[targetId] as unknown as { text: Slots })
					.text as never,
				"body",
			);
			const caret: Omit<WordCaretRequest, "objectId"> =
				op.clientX === undefined
					? { offset: op.dir === -1 ? richTextLength(targetText) : 0 }
					: { clientX: op.clientX, line: op.dir === -1 ? "last" : "first" };
			return openWordEdit(committed, targetId, caret, registries);
		}

		case "setStyle":
		case "toggleBullet": {
			const target = readTargetParagraph(state);
			if (target === null) {
				return null;
			}
			const edit = readOpenTextEdit(state);
			const slots = target.text;
			let text: RichText =
				edit !== null ? edit.draft.text : readRichTextSlot(slots as never, "body");
			const strip = op.stripPrefix ?? 0;
			if (strip > 0) {
				text = sliceRichText(text, strip, richTextLength(text));
			}
			let caretShift = -strip;
			let slot: Slots[string] = { ...slots.body, text };
			if (op.kind === "setStyle") {
				slot = { ...slot, ...WORD_STYLES[op.style] };
			} else {
				const prefix = prefixLength(text);
				if (prefix > 0) {
					slot.text = sliceRichText(text, prefix, richTextLength(text));
					caretShift -= prefix;
				} else {
					slot.text = concatRichText(BULLET_PREFIX, text);
					caretShift += BULLET_PREFIX.length;
				}
				slot = { ...slot, ...WORD_STYLES.body };
			}
			const objects = {
				...state.objects,
				[target.id]: {
					...target,
					text: { ...slots, body: slot },
				} as ObjectState,
			};
			const selectionEnd = edit?.draft.selection?.end ?? richTextLength(text);
			return openWordEdit(
				bump({ ...state, objects }),
				target.id,
				{
					offset:
						op.caret !== undefined
							? Math.max(0, op.caret + (op.kind === "toggleBullet" ? caretShift + strip : 0))
							: Math.max(0, selectionEnd + caretShift),
				},
				registries,
			);
		}

		case "insertFigure": {
			const target = readTargetParagraph(state);
			const committed = commitTextEditIfNeeded(state, registries);
			const flowId =
				target?.parentId ??
				committed.rootIds.find((id) => isFlowState(committed.objects[id]));
			const flow = flowId === undefined ? undefined : committed.objects[flowId];
			if (!isFlowState(flow)) {
				return null;
			}
			const at =
				target !== null && committed.objects[target.id] !== undefined
					? flow.childIds.indexOf(target.id) + 1
					: flow.childIds.length;
			const mini = canvasToState(
				buildFigureDoc(),
				registries.objectMapper as never,
				registries.objectContentResizer as never,
			);
			const figureId = mini.rootIds[0];
			const objects: Record<string, ObjectState> = {
				...committed.objects,
				...mini.objects,
				[figureId]: { ...mini.objects[figureId], parentId: flow.id },
			};
			// A paragraph after the figure, so there is always somewhere to type.
			const after = createParagraph(
				committed,
				flow,
				{ body: { text: "", ...WORD_STYLES.body } } as Slots,
				registries,
			);
			const childIds = [...flow.childIds];
			const needsParagraphAfter = !isFlowParagraph(
				committed.objects[childIds[at]],
				committed.objects,
			);
			childIds.splice(at, 0, figureId, ...(needsParagraphAfter ? [after.id] : []));
			if (needsParagraphAfter) {
				objects[after.id] = after;
			}
			objects[flow.id] = withChildIds(flow, childIds);
			return bump({
				...committed,
				objects,
				rootIds: [...committed.rootIds, ...mini.rootIds.slice(1)],
				mode: NORMAL_MODE,
				selection: { objectIds: [], part: null },
				multiSelectGroup: null,
			});
		}

		case "openAt": {
			return openWordEdit(
				state,
				op.objectId,
				{ clientX: op.clientX, clientY: op.clientY },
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
					richTextLength(
						readRichTextSlot(
							(last as unknown as { text: Slots }).text as never,
							"body",
						),
					) === 0
				) {
					return openWordEdit(state, last.id, { offset: 0 }, registries);
				}
				const created = createParagraph(
					state,
					flow,
					{ body: { text: "", ...WORD_STYLES.body } } as Slots,
					registries,
				);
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
			if (best !== null && isFlowParagraph(state.objects[best.id], state.objects)) {
				return openWordEdit(
					state,
					best.id,
					{ clientX: op.clientX, clientY: op.clientY },
					registries,
				);
			}
			// A click in a figure's empty room selects the figure (its height handle).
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
		state = { ...state, selection: { objectIds: [], part: null }, multiSelectGroup: null };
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
	const bottom = Math.max(top, rect.y + rect.height + 240 / viewport.zoom - viewHeight);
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

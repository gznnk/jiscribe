// PROTOTYPE: "word mode" — writing a document whose root is a single flow, as on
// a page: between Word and Markdown. Paragraphs have kinds instead of free
// formatting; figures and tables are real canvas objects. Throwaway code to judge
// which features are worth building properly.
import {
	Canvas,
	DEFAULT_TOOLBAR_SECTIONS,
	lightCanvasTheme,
	WordToolbarContent,
} from "@jiscribe/canvas";
import type { CanvasDoc } from "@jiscribe/canvas";
import { tablePlugin } from "@jiscribe/plugin-table-shape";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { WordHeader } from "./word-header";
import { createSampleDoc, SAMPLE_DOC_NAME } from "./word-sample";

const STORAGE_KEY = "jiscribe-word-hybrid-doc";
const NAME_KEY = "jiscribe-word-hybrid-name";

(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
	false;

const PAGE = {
	id: "page",
	type: "flow",
	x: 0,
	y: 0,
	width: 840,
	padding: 60,
	gap: 14,
	fill: "#ffffff",
};

const createBlankDoc = (): CanvasDoc =>
	({
		version: 1,
		background: "#eef0f3",
		root: [
			{
				...PAGE,
				children: [
					{
						id: "first",
						type: "text",
						x: 0,
						y: 0,
						textLayout: "block",
						width: 720,
						text: "",
					},
				],
			},
		],
	}) as unknown as CanvasDoc;

const loadDoc = (): CanvasDoc => {
	try {
		const saved = localStorage.getItem(STORAGE_KEY);
		if (saved) {
			return JSON.parse(saved) as CanvasDoc;
		}
	} catch {
		// fall through to the sample
	}
	return createSampleDoc();
};

// ── the bridge, as the host sees it ────────────────────────────────────────

type Obj = {
	id: string;
	type: string;
	parentId?: string;
	childIds?: string[];
	cx?: number;
	cy?: number;
	width?: number;
	height?: number;
	text?: Record<string, { text: unknown }> & { body?: { text: unknown } };
	source?: { owner?: { id?: string } };
	target?: { owner?: { id?: string } };
	[key: string]: unknown;
};
type HostState = {
	objects: Record<string, Obj>;
	rootIds: string[];
	selection: { objectIds: string[] };
	viewport: { minX: number; minY: number; zoom: number };
	mode: { kind: string; draft?: { text: unknown } };
};
type HostBridge = {
	dispatch: (action: unknown) => void;
	getState: () => HostState;
};

const bridge = (): HostBridge | undefined =>
	(globalThis as { __jiscribeWord?: HostBridge }).__jiscribeWord;
const word = (op: Record<string, unknown>) =>
	bridge()?.dispatch({ type: "WORD", op });

const findFlow = (state: HostState): Obj | undefined =>
	state.rootIds.map((id) => state.objects[id]).find((o) => o?.type === "flow");

const rectOf = (object: Obj) => ({
	x: (object.cx ?? 0) - (object.width ?? 0) / 2,
	y: (object.cy ?? 0) - (object.height ?? 0) / 2,
	width: object.width ?? 0,
	height: object.height ?? 0,
});

const plainOf = (text: unknown): string =>
	typeof text === "string"
		? text
		: Array.isArray(text)
			? text.map((run: { text: string }) => run.text).join("")
			: "";

/** The flow child under a client point, by its band (nearest when between). */
const childAtClient = (clientY: number): string | null => {
	const state = bridge()?.getState();
	const host = document.querySelector(".word-page");
	if (!state || !host) {
		return null;
	}
	const flow = findFlow(state);
	if (!flow) {
		return null;
	}
	const worldY =
		state.viewport.minY +
		(clientY - host.getBoundingClientRect().top) / state.viewport.zoom;
	let best: { id: string; distance: number } | null = null;
	for (const id of flow.childIds ?? []) {
		const child = state.objects[id];
		if (!child) {
			continue;
		}
		const rect = rectOf(child);
		const distance =
			worldY < rect.y
				? rect.y - worldY
				: worldY > rect.y + rect.height
					? worldY - rect.y - rect.height
					: 0;
		if (best === null || distance < best.distance) {
			best = { id, distance };
		}
	}
	return best?.id ?? null;
};

const rangeBetween = (fromId: string, toId: string): string[] => {
	const state = bridge()?.getState();
	const flow = state && findFlow(state);
	const ids = flow?.childIds ?? [];
	const a = ids.indexOf(fromId);
	const b = ids.indexOf(toId);
	if (a < 0 || b < 0) {
		return [];
	}
	return ids.slice(Math.min(a, b), Math.max(a, b) + 1);
};

// ── block clipboard ────────────────────────────────────────────────────────

type Block = {
	topId: string;
	objects: Record<string, Obj>;
	connectors: Record<string, Obj>;
};

let copyCounter = 0;

/** The blocks with every id made fresh, ready to be inserted again. */
const cloneBlocks = (blocks: Block[]): Block[] => {
	const suffix = `-c${Date.now().toString(36)}${(copyCounter++).toString(36)}`;
	const remap = (id: string) => `${id}${suffix}`;
	return blocks.map((block) => {
		const objects: Record<string, Obj> = {};
		for (const object of Object.values(block.objects)) {
			const copy = structuredClone(object);
			copy.id = remap(object.id);
			if (object.parentId && block.objects[object.parentId]) {
				copy.parentId = remap(object.parentId);
			}
			if (object.childIds) {
				copy.childIds = object.childIds.map(remap);
			}
			objects[copy.id] = copy;
		}
		const connectors: Record<string, Obj> = {};
		for (const connector of Object.values(block.connectors)) {
			const copy = structuredClone(connector);
			copy.id = remap(connector.id);
			if (copy.source?.owner?.id) {
				copy.source.owner.id = remap(copy.source.owner.id);
			}
			if (copy.target?.owner?.id) {
				copy.target.owner.id = remap(copy.target.owner.id);
			}
			connectors[copy.id] = copy;
		}
		return { topId: remap(block.topId), objects, connectors };
	});
};

const collectBlocks = (ids: string[]): Block[] => {
	const state = bridge()?.getState();
	if (!state) {
		return [];
	}
	return ids.map((topId) => {
		const objects: Record<string, Obj> = {};
		const visit = (id: string) => {
			const object = state.objects[id];
			if (!object) {
				return;
			}
			objects[id] = object;
			(object.childIds ?? []).forEach(visit);
		};
		visit(topId);
		const connectors: Record<string, Obj> = {};
		for (const id of state.rootIds) {
			const object = state.objects[id];
			if (
				object?.type === "connector" &&
				object.source?.owner?.id &&
				object.target?.owner?.id &&
				objects[object.source.owner.id] &&
				objects[object.target.owner.id]
			) {
				connectors[id] = object;
			}
		}
		return { topId, objects, connectors };
	});
};

const blocksToPlain = (blocks: Block[]): string =>
	blocks
		.map((block) => {
			const top = block.objects[block.topId];
			if (top.type === "text") {
				return plainOf(top.text?.body?.text);
			}
			if (top.type === "table") {
				const cells = (top.cells ?? []) as unknown[][];
				return cells
					.map((row) =>
						row
							.map((cell) =>
								typeof cell === "string"
									? cell
									: plainOf((cell as { text?: unknown }).text),
							)
							.join("\t"),
					)
					.join("\n");
			}
			return top.type === "image" ? "[画像]" : "[図]";
		})
		.join("\n");

/** What the last block copy put on the clipboard; null once text was copied instead. */
let blockClipboard: Block[] | null = null;

/** Images are stored in the document as data URLs (the prototype has no file store). */
const resolveDataUrlImage = async (src: string): Promise<Blob> =>
	(await fetch(src)).blob();

// ── a figure on a canvas of its own ────────────────────────────────────────

const FIGURE_KEY = "jiscribe-word-hybrid-figure";

/** A figure taken out of the page to be edited on a plain canvas. */
type FigureSession = {
	figureId: string;
	/** Its shapes and inner connectors, in the page's world coordinates; the latest edit. */
	doc: CanvasDoc;
	/** Where the figure sits on the page, in the same coordinates. */
	frame: { x: number; y: number; width: number; height: number };
	/** "図 2-1 システム構成…", for the header. */
	label: string;
};

type FigureBridge = {
	extractFigure?: (figureId: string) => {
		doc: CanvasDoc;
		frame: FigureSession["frame"];
	} | null;
};

/** Where the figure's canvas opens: its box near the top left, at 100%. */
const initialFigureCamera = (session: FigureSession) => ({
	minX: session.frame.x - 120,
	minY: session.frame.y - 120,
	zoom: 1,
});

/** The figure left open by the last visit, so a reload lands back in it. */
const loadFigureSession = (): FigureSession | null => {
	try {
		const saved = localStorage.getItem(FIGURE_KEY);
		return saved ? (JSON.parse(saved) as FigureSession) : null;
	} catch {
		return null;
	}
};

/** The figure's caption ("図 2-1 …") when it has one, else "図 N" by its place. */
const readFigureLabel = (figureId: string): string => {
	const state = bridge()?.getState();
	const flow = state && findFlow(state);
	if (!state || !flow) {
		return "図";
	}
	const ids = flow.childIds ?? [];
	const next = state.objects[ids[ids.indexOf(figureId) + 1]];
	const meta = next?.meta as { wordKind?: string } | undefined;
	if (next && meta?.wordKind === "figCaption") {
		const label = typeof next.wordLabel === "string" ? next.wordLabel : "図";
		return `${label}  ${plainOf(next.text?.body?.text)}`;
	}
	const figures = ids.filter((id) => state.objects[id]?.type === "figure");
	return `図 ${figures.indexOf(figureId) + 1}`;
};

// ── the page ───────────────────────────────────────────────────────────────

/** The word-mode prototype: a page you write in, with diagrams and tables between the paragraphs. */
export function WordExample() {
	// ── a figure opened on a canvas of its own ──
	// PROTOTYPE: the word-mode flag is global, so it is off while the figure's
	// plain canvas is up; the page's canvas stays mounted (hidden) meanwhile, to
	// keep its undo history.
	const [figure, setFigure] = useState<FigureSession | null>(loadFigureSession);
	const figureRef = useRef(figure);
	figureRef.current = figure;
	/** The figure canvas's latest edit; the doc prop stays what it was opened with. */
	const figureDocRef = useRef<CanvasDoc | null>(figure?.doc ?? null);
	(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
		figure === null;
	useEffect(() => {
		(
			globalThis as { __JISCRIBE_WORD_MODE__?: boolean }
		).__JISCRIBE_WORD_MODE__ = figure === null;
	}, [figure]);
	useEffect(
		() => () => {
			(
				globalThis as { __JISCRIBE_WORD_MODE__?: boolean }
			).__JISCRIBE_WORD_MODE__ = false;
		},
		[],
	);

	const [doc, setDoc] = useState<CanvasDoc>(loadDoc);
	const [docKey, setDocKey] = useState(0);
	const [docName, setDocName] = useState(
		() => localStorage.getItem(NAME_KEY) ?? SAMPLE_DOC_NAME,
	);
	const [saveState, setSaveState] = useState<"saved" | "saving">("saved");
	const [figureActive, setFigureActive] = useState(false);
	const latestDoc = useRef(doc);
	const saveTimer = useRef<number | undefined>(undefined);

	const save = (next: CanvasDoc) => {
		latestDoc.current = next;
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
		setSaveState("saving");
		window.clearTimeout(saveTimer.current);
		saveTimer.current = window.setTimeout(() => setSaveState("saved"), 500);
	};

	const renameDoc = (name: string) => {
		setDocName(name);
		localStorage.setItem(NAME_KEY, name);
	};

	const replaceDoc = (next: CanvasDoc, name: string) => {
		save(next);
		setDoc(next);
		setDocKey((key) => key + 1);
		renameDoc(name);
	};

	const [figureCamera, setFigureCamera] = useState<{
		minX: number;
		minY: number;
		zoom: number;
	} | null>(() => (figure === null ? null : initialFigureCamera(figure)));
	const pendingReplace = useRef<FigureSession | null>(null);

	const openFigure = useCallback((figureId: string) => {
		const b = bridge() as (HostBridge & FigureBridge) | undefined;
		if (!b?.extractFigure) {
			return;
		}
		if (b.getState().mode.kind === "textEdit") {
			b.dispatch({ type: "END_TEXT_EDIT", commit: true });
		}
		const extract = b.extractFigure(figureId);
		if (extract === null) {
			return;
		}
		const session: FigureSession = {
			figureId,
			doc: extract.doc,
			frame: extract.frame,
			label: readFigureLabel(figureId),
		};
		localStorage.setItem(FIGURE_KEY, JSON.stringify(session));
		figureDocRef.current = session.doc;
		setFigureCamera(initialFigureCamera(session));
		setFigure(session);
	}, []);

	useEffect(() => {
		(
			globalThis as { __jiscribeWordOpenFigure?: (id: string) => void }
		).__jiscribeWordOpenFigure = openFigure;
	}, [openFigure]);

	const saveFigure = (next: CanvasDoc) => {
		const session = figureRef.current;
		if (session === null) {
			return;
		}
		figureDocRef.current = next;
		localStorage.setItem(
			FIGURE_KEY,
			JSON.stringify({ ...session, doc: next } satisfies FigureSession),
		);
		setSaveState("saving");
		window.clearTimeout(saveTimer.current);
		saveTimer.current = window.setTimeout(() => setSaveState("saved"), 500);
	};

	const closeFigure = () => {
		const session = figureRef.current;
		if (session === null) {
			return;
		}
		pendingReplace.current = {
			...session,
			doc: figureDocRef.current ?? session.doc,
		};
		localStorage.removeItem(FIGURE_KEY);
		setFigure(null);
	};

	// Back on the page (the flag is on again): put the edit in, as one step of
	// the page's history.
	useEffect(() => {
		const session = pendingReplace.current;
		if (figure !== null || session === null) {
			return;
		}
		pendingReplace.current = null;
		// A reload with the figure open laid the page out without the flag.
		word({ kind: "relayout" });
		bridge()?.dispatch({
			type: "WORD",
			op: {
				kind: "replaceFigure",
				figureId: session.figureId,
				doc: session.doc,
			},
		});
	}, [figure]);

	const download = () => {
		const blob = new Blob([JSON.stringify(latestDoc.current, null, "\t")], {
			type: "application/json",
		});
		const link = document.createElement("a");
		link.href = URL.createObjectURL(blob);
		link.download = `${docName || "document"}.jis`;
		link.click();
		URL.revokeObjectURL(link.href);
	};

	// The kinds are drawn (numbers, markers, indents) by a layout the canvas runs
	// on an edit; a loaded document asks for it once, and again once the fonts
	// the labels are measured in have arrived.
	useEffect(() => {
		const timers = [60, 600, 1500].map((delay) =>
			window.setTimeout(() => word({ kind: "relayout" }), delay),
		);
		void document.fonts?.ready.then(() => word({ kind: "relayout" }));
		return () => timers.forEach((timer) => window.clearTimeout(timer));
	}, [docKey]);

	// ── image insert ──
	const fileInput = useRef<HTMLInputElement>(null);
	const onImageFile = (file: File) => {
		const reader = new FileReader();
		reader.onload = () => {
			const src = String(reader.result);
			const image = new Image();
			image.onload = () =>
				word({
					kind: "insertImage",
					src,
					width: image.naturalWidth,
					height: image.naturalHeight,
				});
			image.src = src;
		};
		reader.readAsDataURL(file);
	};

	// ── block selection ──
	const [blockIds, setBlockIds] = useState<string[]>([]);
	const blockIdsRef = useRef<string[]>([]);
	blockIdsRef.current = blockIds;
	const anchorRef = useRef<string | null>(null);
	const dragRef = useRef<{ startId: string; active: boolean } | null>(null);
	const [, setTick] = useState(0);

	const selectBlocks = useCallback((ids: string[]) => {
		const b = bridge();
		if (ids.length > 0 && b) {
			if (b.getState().mode.kind === "textEdit") {
				b.dispatch({ type: "END_TEXT_EDIT", commit: true });
			}
			b.dispatch({ type: "SET_SELECTION", ids: [] });
			window.getSelection()?.removeAllRanges();
		}
		setBlockIds((previous) =>
			previous.join() === ids.join() ? previous : ids,
		);
	}, []);

	useEffect(() => {
		const host = document.querySelector(".word-page");
		if (!host) {
			return;
		}
		const currentParagraph = (): string | null => {
			const state = bridge()?.getState();
			const id = state?.selection.objectIds[0];
			const object = id ? state?.objects[id] : undefined;
			return object &&
				object.parentId &&
				state?.objects[object.parentId]?.type === "flow"
				? object.id
				: null;
		};
		const onPointerDown = (event: Event) => {
			const pointer = event as PointerEvent;
			if (pointer.button !== 0) {
				return;
			}
			const hit = childAtClient(pointer.clientY);
			if (pointer.shiftKey && hit) {
				const anchor = anchorRef.current ?? currentParagraph();
				if (anchor && anchor !== hit) {
					event.preventDefault();
					event.stopPropagation();
					selectBlocks(rangeBetween(anchor, hit));
					return;
				}
			}
			setBlockIds((previous) => (previous.length === 0 ? previous : []));
			const state = bridge()?.getState();
			const isParagraph = hit ? state?.objects[hit]?.type === "text" : false;
			anchorRef.current = hit;
			dragRef.current =
				hit && isParagraph ? { startId: hit, active: false } : null;
		};
		const onPointerMove = (event: Event) => {
			const pointer = event as PointerEvent;
			const drag = dragRef.current;
			if (!drag || (pointer.buttons & 1) === 0) {
				return;
			}
			const hit = childAtClient(pointer.clientY);
			if (hit && (drag.active || hit !== drag.startId)) {
				drag.active = true;
				selectBlocks(rangeBetween(drag.startId, hit));
			}
		};
		const onPointerUp = () => {
			dragRef.current = null;
		};
		host.addEventListener("pointerdown", onPointerDown, true);
		window.addEventListener("pointermove", onPointerMove, true);
		window.addEventListener("pointerup", onPointerUp, true);
		return () => {
			host.removeEventListener("pointerdown", onPointerDown, true);
			window.removeEventListener("pointermove", onPointerMove, true);
			window.removeEventListener("pointerup", onPointerUp, true);
		};
	}, [selectBlocks, docKey]);

	useEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (figureRef.current !== null) {
				return;
			}
			const mod = event.ctrlKey || event.metaKey;
			const ids = blockIdsRef.current;
			const key = event.key.toLowerCase();
			if (ids.length > 0) {
				const take = () => {
					event.preventDefault();
					event.stopPropagation();
				};
				if (mod && (key === "c" || key === "x")) {
					take();
					const blocks = collectBlocks(ids);
					blockClipboard = blocks;
					void navigator.clipboard
						?.writeText(blocksToPlain(blocks))
						.catch(() => {});
					if (key === "x") {
						word({ kind: "removeBlocks", ids });
						setBlockIds([]);
					}
					return;
				}
				if (event.key === "Delete" || event.key === "Backspace") {
					take();
					word({ kind: "removeBlocks", ids });
					setBlockIds([]);
					return;
				}
				if (event.key === "Escape") {
					take();
					setBlockIds([]);
					return;
				}
				if (mod && key === "v" && blockClipboard) {
					take();
					word({
						kind: "insertBlocks",
						blocks: cloneBlocks(blockClipboard),
						afterId: ids[ids.length - 1],
					});
					setBlockIds([]);
					return;
				}
				if (!mod && event.key.length === 1) {
					// Typing over a block range is not supported in the prototype.
					take();
				}
				return;
			}
			// Text copied inside a paragraph replaces the block clipboard.
			if (mod && (key === "c" || key === "x")) {
				blockClipboard = null;
				return;
			}
			if (mod && key === "v" && blockClipboard) {
				event.preventDefault();
				event.stopPropagation();
				word({ kind: "insertBlocks", blocks: cloneBlocks(blockClipboard) });
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, []);

	// Redraw the block highlight while the page scrolls.
	useEffect(() => {
		if (blockIds.length === 0) {
			return;
		}
		const timer = window.setInterval(() => setTick((tick) => tick + 1), 60);
		return () => window.clearInterval(timer);
	}, [blockIds]);

	const blockRects = (() => {
		const state = bridge()?.getState();
		const host = document.querySelector(".word-page");
		if (!state || !host || blockIds.length === 0) {
			return [];
		}
		const flow = findFlow(state);
		const pageLeft = flow ? rectOf(flow).x + 60 : 0;
		const { minX, minY, zoom } = state.viewport;
		return blockIds
			.map((id) => state.objects[id])
			.filter((object): object is Obj => object !== undefined)
			.map((object) => {
				const rect = rectOf(object);
				return {
					id: object.id,
					left: (pageLeft - 8 - minX) * zoom,
					top: (rect.y - 3 - minY) * zoom,
					width: (720 + 16) * zoom,
					height: (rect.height + 6) * zoom,
				};
			});
	})();

	// Placeholder for an empty document: one empty paragraph, drawn over it.
	const [placeholder, setPlaceholder] = useState<{
		left: number;
		top: number;
	} | null>(null);
	useEffect(() => {
		const timer = window.setInterval(() => {
			const state = bridge()?.getState();
			const flow = state && findFlow(state);
			const only =
				flow?.childIds?.length === 1
					? state?.objects[flow.childIds[0]]
					: undefined;
			const text =
				state?.mode.kind === "textEdit"
					? state.mode.draft?.text
					: only?.text?.body?.text;
			const isEmpty = text === "" || (Array.isArray(text) && text.length === 0);
			if (!state || !only || only.type !== "text" || !isEmpty) {
				setPlaceholder((previous) => (previous === null ? previous : null));
				return;
			}
			const sheet = document.querySelector('.word-page [data-id="page"]');
			const host = document.querySelector(".word-page");
			if (!sheet || !host) {
				return;
			}
			const sheetRect = sheet.getBoundingClientRect();
			const hostRect = host.getBoundingClientRect();
			const padding = 60 * state.viewport.zoom;
			const left =
				sheetRect.left - hostRect.left + padding + 6 * state.viewport.zoom;
			const top = sheetRect.top - hostRect.top + padding;
			setPlaceholder((previous) =>
				previous?.left === left && previous.top === top
					? previous
					: { left, top },
			);
		}, 150);
		return () => window.clearInterval(timer);
	}, []);

	const stencilBar = useMemo(() => ({ show: figureActive }), [figureActive]);
	// The canvas's own toolbar, holding only the page's tools: it floats as the
	// canvas's start pill, where the shape tools sit on an ordinary canvas.
	const toolbar = useMemo(
		() => ({
			sections: [
				{
					id: "word",
					items: [
						{
							type: "slot" as const,
							id: "word",
							node: (
								<WordToolbarContent
									onInsertImage={() => fileInput.current?.click()}
								/>
							),
						},
					],
				},
			],
		}),
		[],
	);

	// The figure's canvas: the way back sits left of undo / redo.
	const closeFigureRef = useRef(closeFigure);
	closeFigureRef.current = closeFigure;
	const figureToolbar = useMemo(
		() => ({
			sections: [
				{
					id: "word-back",
					items: [
						{
							type: "slot" as const,
							id: "word-back",
							node: (
								<button
									type="button"
									title="文書に戻る"
									data-testid="word-back"
									onClick={() => closeFigureRef.current()}
									style={{
										height: 28,
										padding: "0 10px",
										border: "none",
										borderRadius: lightCanvasTheme.tokens.radius,
										background: "transparent",
										color: lightCanvasTheme.tokens.foreground,
										font: "13px system-ui, sans-serif",
										cursor: "pointer",
										whiteSpace: "nowrap",
									}}
								>
									← 文書に戻る
								</button>
							),
						},
					],
				},
				...DEFAULT_TOOLBAR_SECTIONS,
			],
		}),
		[],
	);

	return (
		<div
			style={{
				height: "100%",
				display: "flex",
				flexDirection: "column",
				background: "#eef0f3",
			}}
		>
			<style>{`
				.word-page [data-id="page"] { filter: drop-shadow(0 1px 3px rgba(15, 23, 42, 0.12)) drop-shadow(0 8px 24px rgba(15, 23, 42, 0.06)); }
			`}</style>
			<WordHeader
				docName={docName}
				onDocNameChange={renameDoc}
				saveState={saveState}
				onNew={() => replaceDoc(createBlankDoc(), "無題の文書")}
				onReset={() => replaceDoc(createSampleDoc(), SAMPLE_DOC_NAME)}
				onDownload={download}
				onFigureActiveChange={setFigureActive}
				figureOpen={figure !== null}
			/>
			<input
				ref={fileInput}
				type="file"
				accept="image/*"
				style={{ display: "none" }}
				data-testid="word-image-input"
				onChange={(event) => {
					const file = event.target.files?.[0];
					if (file) {
						onImageFile(file);
					}
					event.target.value = "";
				}}
			/>
			<div style={{ flex: 1, minHeight: 0, position: "relative" }}>
				<div
					className="word-page"
					style={{
						position: "absolute",
						inset: 0,
						// PROTOTYPE: kept mounted under the figure's canvas, for its history.
						visibility: figure === null ? undefined : "hidden",
					}}
				>
					<Canvas
						key={docKey}
						doc={doc}
						docLoadId={String(docKey)}
						theme={lightCanvasTheme}
						toolbar={toolbar}
						stencilBar={stencilBar}
						initialConfig={{
							viewport: { minX: -200, minY: -48, zoom: 1 },
							plugins: [tablePlugin],
						}}
						onCommit={save}
						resolveImage={resolveDataUrlImage}
					/>
					{blockRects.map((rect) => (
						<div
							key={rect.id}
							data-testid="word-block-selected"
							style={{
								position: "absolute",
								left: rect.left,
								top: rect.top,
								width: rect.width,
								height: rect.height,
								background: "rgba(31, 111, 209, 0.12)",
								border: "1px solid rgba(31, 111, 209, 0.35)",
								borderRadius: 3,
								pointerEvents: "none",
							}}
						/>
					))}
					{placeholder && (
						<div
							style={{
								position: "absolute",
								left: placeholder.left,
								top: placeholder.top,
								pointerEvents: "none",
								color: "#9aa3ad",
								font: '16px "Source Sans 3", "Noto Sans JP", sans-serif',
								lineHeight: 1.5,
							}}
						>
							ここに入力を開始してください… 「# 」で見出し、「- 」で箇条書き
						</div>
					)}
				</div>
				{figure !== null && (
					<div
						className="word-figure"
						style={{ position: "absolute", inset: 0 }}
						data-testid="word-figure-canvas"
					>
						<Canvas
							key={figure.figureId}
							doc={figure.doc}
							docLoadId={`figure-${figure.figureId}`}
							theme={lightCanvasTheme}
							toolbar={figureToolbar}
							initialConfig={{
								viewport: initialFigureCamera(figure),
								plugins: [tablePlugin],
							}}
							onCommit={saveFigure}
							onViewportChange={setFigureCamera}
							resolveImage={resolveDataUrlImage}
						/>
						{figureCamera && (
							<div
								data-testid="word-figure-frame"
								style={{
									position: "absolute",
									left:
										(figure.frame.x - figureCamera.minX) * figureCamera.zoom,
									top: (figure.frame.y - figureCamera.minY) * figureCamera.zoom,
									width: figure.frame.width * figureCamera.zoom,
									height: figure.frame.height * figureCamera.zoom,
									border: "1px dashed rgba(0, 95, 184, 0.45)",
									borderRadius: 2,
									pointerEvents: "none",
								}}
							>
								<span
									style={{
										position: "absolute",
										left: 0,
										top: -20,
										font: "11px system-ui, sans-serif",
										color: "rgba(0, 95, 184, 0.8)",
										whiteSpace: "nowrap",
									}}
								>
									文書での範囲（幅 {figure.frame.width}
									、戻ると高さは中身に合わせる）
								</span>
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

// PROTOTYPE: "word mode" — writing a document whose root is a single flow, as on
// a page: between Word and Markdown. Paragraphs have kinds instead of free
// formatting; figures and tables are real canvas objects. Throwaway code to judge
// which features are worth building properly.
import {
	Canvas,
	DEFAULT_TOOLBAR_SECTIONS,
	lightCanvasTheme,
	WordBackButton,
	WordOpenFigureIcon,
	WordToolbarContent,
} from "@jiscribe/canvas";
import type { CanvasDoc, CanvasHandle } from "@jiscribe/canvas";
import { awsShapesPlugin } from "@jiscribe/plugin-aws-shapes";
import { flowchartPlugin } from "@jiscribe/plugin-flowchart-shapes";
import { tablePlugin } from "@jiscribe/plugin-table-shape";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { createSampleDoc, SAMPLE_DOC_NAME } from "./word-sample";

const STORAGE_KEY = "jiscribe-word-hybrid-doc";

(globalThis as { __JISCRIBE_WORD_MODE__?: boolean }).__JISCRIBE_WORD_MODE__ =
	false;

/**
 * `?reset` in the address (`/?bare&reset#word`) starts from the sample again: the
 * prototype has no menu for it any more.
 */
const resetIfAsked = (): void => {
	if (new URLSearchParams(window.location.search).has("reset")) {
		localStorage.removeItem(STORAGE_KEY);
		localStorage.removeItem(FIGURE_KEY);
	}
};

const loadDoc = (): CanvasDoc => {
	resetIfAsked();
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
	/** Its drawing, in the drawing's own coordinates; the latest edit. */
	doc: CanvasDoc;
	/** What of the drawing the page shows when it was opened, in the same coordinates. */
	frame: { x: number; y: number; width: number; height: number };
	/** The width of the page's column the figure sits in (page px); missing in sessions saved before it. */
	columnWidth?: number;
};

type FigureBridge = {
	measureFigureDoc?: (doc: CanvasDoc) => {
		x: number;
		y: number;
		width: number;
		height: number;
	} | null;
	extractFigure?: (figureId: string) => {
		doc: CanvasDoc;
		frame: FigureSession["frame"];
	} | null;
	figureView?: (figureId: string) => {
		x: number;
		y: number;
		width: number;
		height: number;
		scale: number;
		contentLeft: number;
		contentTop: number;
		origin: { x: number; y: number };
	} | null;
};

/** A figure of the page edited in place (see WordExample). */
type InlineFigure = {
	figureId: string;
	/** Its drawing when it was entered; the figure's canvas holds the edits since. */
	doc: CanvasDoc;
	/** The click that entered it, landed again on the figure's canvas (screen px). */
	client: { x: number; y: number } | null;
	/** Counts the entries, so each mounts a fresh canvas. */
	nonce: number;
};

/** Tells the page's canvas which figure it leaves to the canvas laid over it (WordFigureDrawings). */
const setInlineFigureId = (figureId: string | null) => {
	(
		globalThis as { __jiscribeWordInlineFigureId?: string | null }
	).__jiscribeWordInlineFigureId = figureId;
	window.dispatchEvent(new Event("jiscribe-word-inline-figure"));
};

/** A box in screen px. */
type ScreenRect = { left: number; top: number; width: number; height: number };

/** The page's theme with a see-through ground, for the canvas laid over a figure. */
const inlineTheme = {
	...lightCanvasTheme,
	tokens: { ...lightCanvasTheme.tokens, canvasBg: "transparent" },
};

/** Matches the page's figure margin above and below (WORD_FIGURE_MARGIN) and its least height (FIGURE_MIN_HEIGHT). */
const FIGURE_MARGIN = 16;
const FIGURE_MIN_HEIGHT = 40;
/** A column width for sessions saved before it was kept: the sample's page column. */
const FALLBACK_COLUMN_WIDTH = 720;

/** The figure canvas's theme: its ground left to the region and the gray around it (FigureRegion). */
const figureTheme = {
	...lightCanvasTheme,
	tokens: { ...lightCanvasTheme.tokens, canvasBg: "transparent" },
};

/**
 * What of a drawing the page shows (calcWordFigureView), in the drawing's own
 * coordinates: the column's width or the drawing's, whichever is wider, centered
 * on it, with the page's margin above and below scaled back up.
 */
const calcFigureRegion = (
	bounds: FigureSession["frame"] | null,
	columnWidth: number,
	emptyAt: { x: number; y: number },
): FigureSession["frame"] => {
	if (bounds === null) {
		return { ...emptyAt, width: columnWidth, height: FIGURE_MIN_HEIGHT };
	}
	const scale = Math.min(1, columnWidth / Math.max(1, bounds.width));
	const width = Math.max(bounds.width, columnWidth);
	const pageHeight = Math.max(
		FIGURE_MIN_HEIGHT,
		Math.ceil(bounds.height * scale + 2 * FIGURE_MARGIN),
	);
	return {
		x: bounds.x + bounds.width / 2 - width / 2,
		y: bounds.y - FIGURE_MARGIN / scale,
		width,
		height: pageHeight / scale,
	};
};

/** Where the figure's canvas opens: its drawing near the top left, at 100%. */
const initialFigureCamera = (session: FigureSession) => ({
	minX: session.frame.x - 120,
	minY: session.frame.y - 120,
	zoom: 1,
});

/** The figure left open by the last visit, so a reload lands back in it. */
const loadFigureSession = (): FigureSession | null => {
	resetIfAsked();
	try {
		const saved = localStorage.getItem(FIGURE_KEY);
		return saved ? (JSON.parse(saved) as FigureSession) : null;
	} catch {
		return null;
	}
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

	const [doc] = useState<CanvasDoc>(loadDoc);
	// Paragraphs selected as blocks (see "block selection" below).
	const [blockIds, setBlockIds] = useState<string[]>([]);
	// The document's name has no place on screen in the prototype.
	useEffect(() => {
		document.title = SAMPLE_DOC_NAME;
	}, []);

	const save = (next: CanvasDoc) => {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
	};

	const pendingReplace = useRef<FigureSession | null>(null);

	// ── a figure edited in place ──
	// PROTOTYPE: a canvas of the figure's own, as big as the page's and see-through,
	// laid over it with its camera put where the figure's drawing is drawn, so the
	// pointer lands on the shapes as drawn. What is pressed on its bare ground
	// outside the figure, and the wheel, go on to the page's canvas.
	const [inline, setInline] = useState<InlineFigure | null>(null);
	const inlineRef = useRef(inline);
	inlineRef.current = inline;
	const nestedRef = useRef<CanvasHandle>(null);
	const overlayRef = useRef<HTMLDivElement>(null);
	const [inlineRect, setInlineRect] = useState<ScreenRect | null>(null);

	/** Where the page draws the figure now, and the camera that puts the figure's canvas on it. */
	const readInlinePlacement = (figureId: string) => {
		const b = bridge() as (HostBridge & FigureBridge) | undefined;
		const view = b?.figureView?.(figureId);
		const mainSvg = document.querySelector<SVGSVGElement>(
			'.word-page [data-id="canvas"] svg',
		);
		if (!b || !view || !mainSvg) {
			return null;
		}
		const nestedSvg = overlayRef.current?.querySelector<SVGSVGElement>(
			'[data-id="canvas"] svg',
		);
		const main = b.getState().viewport;
		const mainBox = mainSvg.getBoundingClientRect();
		const nestedBox = nestedSvg?.getBoundingClientRect() ?? mainBox;
		const zoom = view.scale * main.zoom;
		const camera = {
			minX:
				view.origin.x +
				(nestedBox.left - mainBox.left) / zoom -
				(view.contentLeft - main.minX) / view.scale,
			minY:
				view.origin.y +
				(nestedBox.top - mainBox.top) / zoom -
				(view.contentTop - main.minY) / view.scale,
			zoom,
		};
		const rect: ScreenRect = {
			left: mainBox.left + (view.x - main.minX) * main.zoom,
			top: mainBox.top + (view.y - main.minY) * main.zoom,
			width: view.width * main.zoom,
			height: view.height * main.zoom,
		};
		return { camera, rect };
	};

	/** Keeps the figure's canvas on the figure as the page scrolls, zooms or relays it out. */
	const syncInline = () => {
		const current = inlineRef.current;
		if (current === null) {
			return;
		}
		const placement = readInlinePlacement(current.figureId);
		if (placement === null) {
			return;
		}
		nestedRef.current?.viewport.setViewport(placement.camera);
		setInlineRect((previous) =>
			previous !== null &&
			previous.left === placement.rect.left &&
			previous.top === placement.rect.top &&
			previous.width === placement.rect.width &&
			previous.height === placement.rect.height
				? previous
				: placement.rect,
		);
	};
	const syncInlineRef = useRef(syncInline);
	syncInlineRef.current = syncInline;

	const exitInline = useCallback(() => {
		if (inlineRef.current === null) {
			return;
		}
		inlineRef.current = null;
		setInlineFigureId(null);
		setInline(null);
		setInlineRect(null);
	}, []);

	const enterInline = useCallback(
		(figureId: string, client: { x: number; y: number }) => {
			if (figureRef.current !== null) {
				return;
			}
			const b = bridge() as (HostBridge & FigureBridge) | undefined;
			const extract = b?.extractFigure?.(figureId);
			if (!extract) {
				return;
			}
			setBlockIds([]);
			setInlineFigureId(figureId);
			setInline((previous) => ({
				figureId,
				doc: extract.doc,
				client,
				nonce: (previous?.nonce ?? 0) + 1,
			}));
		},
		[],
	);

	useEffect(() => {
		(
			globalThis as {
				__jiscribeWordInlineFigure?: typeof enterInline;
			}
		).__jiscribeWordInlineFigure = enterInline;
	}, [enterInline]);

	// Once the figure's canvas is up: put its camera on the figure, then let the
	// click that opened it land again, on the shape under it.
	useEffect(() => {
		if (inline === null) {
			return;
		}
		let frame = 0;
		let tries = 0;
		// Waits for the shapes to be drawn (the faces load first), at most ~1 s.
		const land = () => {
			syncInlineRef.current();
			const client = inline.client;
			const target = client
				? document.elementFromPoint(client.x, client.y)
				: null;
			const ready =
				target !== null &&
				overlayRef.current?.contains(target) === true &&
				target.closest("[data-kind]")?.getAttribute("data-kind") !== "canvas";
			if (!ready && tries++ < 60) {
				frame = requestAnimationFrame(land);
				return;
			}
			overlayRef.current
				?.querySelector<HTMLElement>('[data-id="canvas"]')
				?.focus({ preventScroll: true });
			if (client && target && overlayRef.current?.contains(target)) {
				const init = {
					clientX: client.x,
					clientY: client.y,
					button: 0,
					pointerId: 1,
					pointerType: "mouse",
					isPrimary: true,
					bubbles: true,
					cancelable: true,
					composed: true,
				};
				target.dispatchEvent(
					new PointerEvent("pointerdown", { ...init, buttons: 1 }),
				);
				target.dispatchEvent(
					new PointerEvent("pointerup", { ...init, buttons: 0 }),
				);
			}
		};
		frame = requestAnimationFrame(land);
		return () => cancelAnimationFrame(frame);
		// Only when a figure is entered, not on each of its edits.
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [inline?.nonce]);

	// What the figure's canvas does not keep for itself.
	useEffect(() => {
		const overlay = overlayRef.current;
		if (inline === null || overlay === null) {
			return;
		}
		const isBareGround = (target: EventTarget | null): boolean =>
			target instanceof Element &&
			target.closest("[data-kind]")?.getAttribute("data-kind") === "canvas";
		const isInFigure = (x: number, y: number): boolean => {
			const rect = readInlinePlacement(inline.figureId)?.rect;
			return (
				rect !== undefined &&
				x >= rect.left &&
				x <= rect.left + rect.width &&
				y >= rect.top &&
				y <= rect.top + rect.height
			);
		};
		// A press outside the figure ends editing in place and goes on to the page,
		// after a moment: the figure's canvas commits an open text edit first.
		const onPointerDown = (event: PointerEvent) => {
			if (
				event.button !== 0 ||
				!isBareGround(event.target) ||
				isInFigure(event.clientX, event.clientY)
			) {
				return;
			}
			// Left to the figure's canvas as well, which ends an open text edit on it.
			const init: PointerEventInit = {
				clientX: event.clientX,
				clientY: event.clientY,
				button: 0,
				pointerId: event.pointerId,
				pointerType: event.pointerType,
				isPrimary: event.isPrimary,
				shiftKey: event.shiftKey,
				ctrlKey: event.ctrlKey,
				metaKey: event.metaKey,
				altKey: event.altKey,
				bubbles: true,
				cancelable: true,
				composed: true,
			};
			let released = false;
			let forwardedTo: Element | null = null;
			const finish = (target: Element) => {
				target.dispatchEvent(
					new PointerEvent("pointerup", { ...init, buttons: 0 }),
				);
				target.dispatchEvent(new MouseEvent("click", init));
			};
			const onRelease = (up: PointerEvent) => {
				window.removeEventListener("pointerup", onRelease, true);
				up.stopPropagation();
				released = true;
				if (forwardedTo !== null) {
					finish(forwardedTo);
				}
			};
			window.addEventListener("pointerup", onRelease, true);
			window.setTimeout(() => {
				flushSync(() => exitInline());
				const target = document.elementFromPoint(init.clientX!, init.clientY!);
				if (target === null) {
					window.removeEventListener("pointerup", onRelease, true);
					return;
				}
				forwardedTo = target;
				target.dispatchEvent(
					new PointerEvent("pointerdown", { ...init, buttons: 1 }),
				);
				if (released) {
					finish(target);
				}
			}, 60);
		};
		// The wheel scrolls and zooms the page; the figure's canvas follows.
		const onWheel = (event: WheelEvent) => {
			event.preventDefault();
			event.stopPropagation();
			document.querySelector('.word-page [data-id="canvas"]')?.dispatchEvent(
				new WheelEvent("wheel", {
					deltaX: event.deltaX,
					deltaY: event.deltaY,
					deltaMode: event.deltaMode,
					clientX: event.clientX,
					clientY: event.clientY,
					ctrlKey: event.ctrlKey,
					metaKey: event.metaKey,
					shiftKey: event.shiftKey,
					bubbles: true,
					cancelable: true,
				}),
			);
		};
		// A double click on the figure's bare ground opens it on a canvas of its own.
		const onDoubleClick = (event: MouseEvent) => {
			if (
				!isBareGround(event.target) ||
				!isInFigure(event.clientX, event.clientY)
			) {
				return;
			}
			const figureId = inline.figureId;
			window.setTimeout(() => {
				exitInline();
				(
					globalThis as { __jiscribeWordOpenFigure?: (id: string) => void }
				).__jiscribeWordOpenFigure?.(figureId);
			}, 60);
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key !== "Escape") {
				return;
			}
			const tag = (event.target as HTMLElement | null)?.getAttribute?.(
				"contenteditable",
			);
			if (tag === null || tag === undefined) {
				exitInline();
			}
		};
		overlay.addEventListener("pointerdown", onPointerDown, true);
		overlay.addEventListener("wheel", onWheel, {
			capture: true,
			passive: false,
		});
		overlay.addEventListener("dblclick", onDoubleClick, true);
		overlay.addEventListener("keydown", onKeyDown);
		return () => {
			overlay.removeEventListener("pointerdown", onPointerDown, true);
			overlay.removeEventListener("wheel", onWheel, true);
			overlay.removeEventListener("dblclick", onDoubleClick, true);
			overlay.removeEventListener("keydown", onKeyDown);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [inline?.nonce, exitInline]);

	/** Each committed edit of the figure's canvas, as one step of the page's history. */
	const saveInline = (next: CanvasDoc) => {
		const current = inlineRef.current;
		if (current === null) {
			return;
		}
		bridge()?.dispatch({
			type: "WORD",
			op: {
				kind: "replaceFigure",
				figureId: current.figureId,
				doc: next,
				select: false,
			},
		});
	};

	const openFigure = useCallback(
		(figureId: string) => {
			exitInline();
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
				columnWidth: b.figureView?.(figureId)?.width,
			};
			localStorage.setItem(FIGURE_KEY, JSON.stringify(session));
			figureDocRef.current = session.doc;
			setFigure(session);
		},
		[exitInline],
	);

	useEffect(() => {
		(
			globalThis as { __jiscribeWordOpenFigure?: (id: string) => void }
		).__jiscribeWordOpenFigure = openFigure;
	}, [openFigure]);

	// The region the page shows, white on the gray around it; measured on each
	// commit, not while a shape is dragged.
	const figureBoxRef = useRef<HTMLDivElement>(null);
	const lastRegionRef = useRef<FigureSession["frame"] | null>(null);
	/** PROTOTYPE: after a reload with the figure open the page's canvas offers no bridge, so the region stays the one it opened with. */
	const readFigureRegion = (session: FigureSession, doc: CanvasDoc) => {
		const b = bridge() as (HostBridge & FigureBridge) | undefined;
		const columnWidth = session.columnWidth ?? FALLBACK_COLUMN_WIDTH;
		const previous = lastRegionRef.current;
		// Without the bridge: the frame it opened with, its margin taken off again.
		const openedBounds =
			session.frame.height <= FIGURE_MIN_HEIGHT
				? null
				: {
						x: session.frame.x + FIGURE_MARGIN,
						y: session.frame.y + FIGURE_MARGIN,
						width: session.frame.width - 2 * FIGURE_MARGIN,
						height: session.frame.height - 2 * FIGURE_MARGIN,
					};
		const region = b?.measureFigureDoc
			? calcFigureRegion(
					b.measureFigureDoc(doc),
					columnWidth,
					previous ?? { x: session.frame.x, y: session.frame.y },
				)
			: (previous ??
				calcFigureRegion(openedBounds, columnWidth, session.frame));
		lastRegionRef.current = region;
		return region;
	};
	const [figureRegion, setFigureRegion] = useState<
		FigureSession["frame"] | null
	>(null);
	const [figureCamera, setFigureCamera] = useState<{
		minX: number;
		minY: number;
		zoom: number;
	} | null>(null);
	// Each opening measures afresh.
	const openedFigureId = figure?.figureId ?? null;
	useEffect(() => {
		const session = figureRef.current;
		lastRegionRef.current = null;
		if (session === null) {
			setFigureRegion(null);
			setFigureCamera(null);
			return;
		}
		setFigureCamera(initialFigureCamera(session));
		setFigureRegion(
			readFigureRegion(session, figureDocRef.current ?? session.doc),
		);
	}, [openedFigureId]);

	const saveFigure = (next: CanvasDoc) => {
		const session = figureRef.current;
		if (session === null) {
			return;
		}
		figureDocRef.current = next;
		setFigureRegion(readFigureRegion(session, next));
		localStorage.setItem(
			FIGURE_KEY,
			JSON.stringify({ ...session, doc: next } satisfies FigureSession),
		);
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

	// The kinds are drawn (numbers, markers, indents) by a layout the canvas runs
	// on an edit; a loaded document asks for it once, and again once the fonts
	// the labels are measured in have arrived.
	useEffect(() => {
		const timers = [60, 600, 1500].map((delay) =>
			window.setTimeout(() => word({ kind: "relayout" }), delay),
		);
		void document.fonts?.ready.then(() => word({ kind: "relayout" }));
		return () => timers.forEach((timer) => window.clearTimeout(timer));
	}, []);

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
	const blockIdsRef = useRef<string[]>([]);
	blockIdsRef.current = blockIds;
	const anchorRef = useRef<string | null>(null);
	/** The block the selection's moving end is on (Shift+Up / Down move it). */
	const blockFocusRef = useRef<string | null>(null);
	/**
	 * A press on a paragraph, driven here rather than by the canvas: inside the
	 * paragraph it selects text, across blocks it selects blocks.
	 */
	const dragRef = useRef<{
		startId: string;
		startX: number;
		startY: number;
		pointerId: number;
		target: EventTarget | null;
		/** Past the threshold: the canvas's own press was cancelled. */
		active: boolean;
		/** What the drag selects now. */
		mode: "none" | "text" | "blocks";
		/** Pressed inside the open editor: its own text selection until it leaves the paragraph. */
		native: boolean;
	} | null>(null);
	const [, setTick] = useState(0);
	const imeRef = useRef<HTMLTextAreaElement>(null);
	const [imeComposing, setImeComposing] = useState(false);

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

	/** Selects the blocks from `anchorId` to `focusId`, both kept for Shift+Up / Down. */
	const selectBlockRange = useCallback(
		(anchorId: string, focusId: string) => {
			anchorRef.current = anchorId;
			blockFocusRef.current = focusId;
			selectBlocks(rangeBetween(anchorId, focusId));
		},
		[selectBlocks],
	);

	// What the paragraph editor hands over (wordEditorKeys).
	useEffect(() => {
		(
			globalThis as {
				__jiscribeWordBlocks?: {
					extendFrom: (objectId: string, dir: -1 | 1) => void;
					selectAll: () => void;
				};
			}
		).__jiscribeWordBlocks = {
			extendFrom: (objectId, dir) => {
				const state = bridge()?.getState();
				const ids = (state && findFlow(state)?.childIds) ?? [];
				const index = ids.indexOf(objectId);
				const next = ids[index + dir] ?? objectId;
				selectBlockRange(objectId, next);
			},
			selectAll: () => {
				const state = bridge()?.getState();
				const ids = (state && findFlow(state)?.childIds) ?? [];
				if (ids.length > 0) {
					selectBlockRange(ids[0], ids[ids.length - 1]);
				}
			},
		};
	}, [selectBlockRange]);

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
		const openEditor = (): HTMLElement | null =>
			document.querySelector<HTMLElement>(
				'.word-page [contenteditable="true"]',
			);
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
					selectBlockRange(anchor, hit);
					return;
				}
			}
			setBlockIds((previous) => (previous.length === 0 ? previous : []));
			const state = bridge()?.getState();
			const isParagraph = hit ? state?.objects[hit]?.type === "text" : false;
			anchorRef.current = hit;
			blockFocusRef.current = hit;
			// A press inside the open editor is the editor's own (native selection).
			const editor = openEditor();
			const inEditor =
				editor !== null &&
				event.target instanceof Node &&
				editor.contains(event.target);
			dragRef.current =
				hit && isParagraph
					? {
							startId: hit,
							startX: pointer.clientX,
							startY: pointer.clientY,
							pointerId: pointer.pointerId,
							target: event.target,
							active: false,
							mode: "none",
							native: inEditor,
						}
					: null;
		};
		const onPointerMove = (event: Event) => {
			const pointer = event as PointerEvent;
			const drag = dragRef.current;
			if (!drag || (pointer.buttons & 1) === 0) {
				return;
			}
			if (drag.native) {
				const hit = childAtClient(pointer.clientY);
				if (hit && (drag.mode === "blocks" || hit !== drag.startId)) {
					drag.mode = "blocks";
					selectBlockRange(drag.startId, hit);
				}
				return;
			}
			// The canvas does not see the drag: its own would move nothing here.
			event.stopPropagation();
			if (!drag.active) {
				if (
					Math.hypot(
						pointer.clientX - drag.startX,
						pointer.clientY - drag.startY,
					) < 4
				) {
					return;
				}
				drag.active = true;
				drag.target?.dispatchEvent(
					new PointerEvent("pointercancel", {
						pointerId: drag.pointerId,
						pointerType: "mouse",
						isPrimary: true,
						bubbles: true,
					}),
				);
			}
			const hit = childAtClient(pointer.clientY);
			if (!hit) {
				return;
			}
			if (hit === drag.startId) {
				// Inside the paragraph pressed: its text from the press to here.
				const editor = openEditor();
				const editedId = bridge()?.getState().selection.objectIds[0];
				if (drag.mode === "text" && editor && editedId === drag.startId) {
					(
						globalThis as {
							__jiscribeWordSelectBetween?: (
								surface: HTMLElement,
								ax: number,
								ay: number,
								fx: number,
								fy: number,
							) => void;
						}
					).__jiscribeWordSelectBetween?.(
						editor,
						drag.startX,
						drag.startY,
						pointer.clientX,
						pointer.clientY,
					);
					return;
				}
				if (drag.mode !== "text") {
					drag.mode = "text";
					setBlockIds((previous) => (previous.length === 0 ? previous : []));
					anchorRef.current = drag.startId;
					blockFocusRef.current = drag.startId;
					// After the canvas has taken the cancel (its drag guard refuses ops).
					const x = pointer.clientX;
					const y = pointer.clientY;
					window.setTimeout(
						() =>
							word({
								kind: "openAt",
								objectId: drag.startId,
								clientX: x,
								clientY: y,
								anchorClientX: drag.startX,
								anchorClientY: drag.startY,
							}),
						0,
					);
				}
				return;
			}
			drag.mode = "blocks";
			selectBlockRange(drag.startId, hit);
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
	}, [selectBlockRange]);

	useEffect(() => {
		const clearBlocks = () => {
			setBlockIds([]);
			anchorRef.current = null;
			blockFocusRef.current = null;
		};
		const flowChildIds = (): string[] => {
			const state = bridge()?.getState();
			return (state && findFlow(state)?.childIds) ?? [];
		};
		const isTextBlock = (id: string | undefined): id is string =>
			id !== undefined && bridge()?.getState().objects[id]?.type === "text";
		const onKeyDown = (event: KeyboardEvent) => {
			if (figureRef.current !== null || inlineRef.current !== null) {
				return;
			}
			// Left to the IME and the textarea that catches it.
			if (
				event.isComposing ||
				event.key === "Process" ||
				event.keyCode === 229
			) {
				return;
			}
			const mod = event.ctrlKey || event.metaKey;
			const ids = blockIdsRef.current;
			const key = event.key.toLowerCase();
			const take = () => {
				event.preventDefault();
				event.stopPropagation();
			};
			const isEditing = bridge()?.getState().mode.kind === "textEdit";
			const inOtherField =
				(event.target instanceof HTMLInputElement ||
					event.target instanceof HTMLTextAreaElement) &&
				event.target !== imeRef.current;
			// Undo / redo outside the editor (the editor does its own): back to writing.
			if (
				mod &&
				!event.altKey &&
				!isEditing &&
				!inOtherField &&
				(key === "z" || key === "y")
			) {
				take();
				clearBlocks();
				word({ kind: "historyStep", redo: key === "y" || event.shiftKey });
				return;
			}
			if (ids.length > 0) {
				const childIds = flowChildIds();
				if (mod && key === "a") {
					take();
					if (childIds.length > 0) {
						selectBlockRange(childIds[0], childIds[childIds.length - 1]);
					}
					return;
				}
				if (mod && (key === "c" || key === "x")) {
					take();
					const blocks = collectBlocks(ids);
					blockClipboard = blocks;
					void navigator.clipboard
						?.writeText(blocksToPlain(blocks))
						.catch(() => {});
					if (key === "x") {
						word({ kind: "removeBlocks", ids });
						clearBlocks();
					}
					return;
				}
				if (event.key === "Delete" || event.key === "Backspace") {
					take();
					word({ kind: "removeBlocks", ids });
					clearBlocks();
					return;
				}
				if (event.key === "Escape") {
					take();
					clearBlocks();
					return;
				}
				if (mod && key === "v" && blockClipboard) {
					take();
					word({
						kind: "insertBlocks",
						blocks: cloneBlocks(blockClipboard),
						afterId: ids[ids.length - 1],
					});
					clearBlocks();
					return;
				}
				if (
					(event.key === "ArrowUp" || event.key === "ArrowDown") &&
					!mod &&
					!event.altKey
				) {
					take();
					const down = event.key === "ArrowDown";
					if (event.shiftKey) {
						const anchor = anchorRef.current ?? ids[0];
						const focus =
							blockFocusRef.current ?? (down ? ids[ids.length - 1] : ids[0]);
						const index = childIds.indexOf(focus);
						const next = childIds[index + (down ? 1 : -1)] ?? focus;
						selectBlockRange(anchor, next);
						return;
					}
					const first = childIds.indexOf(ids[0]);
					const last = childIds.indexOf(ids[ids.length - 1]);
					// The paragraph beyond the selection, else the selection's own edge paragraph.
					let target: string | undefined;
					let at: "start" | "end" = down ? "start" : "end";
					for (
						let i = down ? last + 1 : first - 1;
						i >= 0 && i < childIds.length;
						i += down ? 1 : -1
					) {
						if (isTextBlock(childIds[i])) {
							target = childIds[i];
							break;
						}
					}
					if (target === undefined) {
						const inside = down ? [...ids].reverse() : ids;
						target = inside.find((id) => isTextBlock(id));
						at = down ? "end" : "start";
					}
					clearBlocks();
					if (target !== undefined) {
						word({ kind: "openOffset", objectId: target, at });
					}
					return;
				}
				if (event.key === "Enter" && !mod && !event.altKey) {
					take();
					if (isTextBlock(ids[0])) {
						clearBlocks();
						word({ kind: "openOffset", objectId: ids[0], at: "end" });
					}
					return;
				}
				if (!mod && !event.altKey && event.key.length === 1) {
					take();
					clearBlocks();
					word({ kind: "replaceBlocks", ids, text: event.key });
					return;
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
	}, [selectBlockRange]);

	// While blocks are selected, a textarea over the first one holds the focus so
	// an IME composition has somewhere to start; what it commits replaces them.
	useEffect(() => {
		const ime = imeRef.current;
		if (!ime) {
			return;
		}
		if (blockIds.length > 0) {
			ime.value = "";
			ime.focus({ preventScroll: true });
		} else if (document.activeElement === ime) {
			ime.blur();
			setImeComposing(false);
		}
	}, [blockIds]);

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

	// Shapes are added from the stencil bar of a figure's own canvas (in place or
	// opened), not the page's.
	const stencilBar = useMemo(() => ({ show: false }), []);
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

	// The canvas laid over a figure shows no bars of its own but the stencil bar.
	const inlineToolbar = useMemo(() => ({ show: false }), []);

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
							node: <WordBackButton onBack={() => closeFigureRef.current()} />,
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
						doc={doc}
						docLoadId="page"
						theme={lightCanvasTheme}
						toolbar={toolbar}
						stencilBar={stencilBar}
						initialConfig={{
							viewport: { minX: -200, minY: -48, zoom: 1 },
							plugins: [tablePlugin, awsShapesPlugin, flowchartPlugin],
						}}
						onCommit={(next) => {
							save(next);
							syncInlineRef.current();
						}}
						onViewportChange={() => syncInlineRef.current()}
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
					<textarea
						ref={imeRef}
						aria-hidden
						tabIndex={-1}
						data-testid="word-block-ime"
						onCompositionStart={() => setImeComposing(true)}
						onCompositionEnd={(event) => {
							const text = event.data;
							const ids = blockIdsRef.current;
							setImeComposing(false);
							event.currentTarget.value = "";
							if (text !== "" && ids.length > 0) {
								setBlockIds([]);
								anchorRef.current = null;
								blockFocusRef.current = null;
								word({ kind: "replaceBlocks", ids, text });
							}
						}}
						style={{
							position: "absolute",
							left: blockRects[0]?.left ?? -9999,
							top: blockRects[0]?.top ?? 0,
							width: blockRects[0]?.width ?? 10,
							// Composing, it covers the blocks it is about to replace.
							height: imeComposing
								? (blockRects[blockRects.length - 1]?.top ?? 0) +
									(blockRects[blockRects.length - 1]?.height ?? 0) -
									(blockRects[0]?.top ?? 0)
								: 28,
							padding: "2px 8px",
							margin: 0,
							border: 0,
							outline: "none",
							resize: "none",
							overflow: "hidden",
							font: '16px "Source Sans 3", "Noto Sans JP", sans-serif',
							lineHeight: 1.5,
							color: imeComposing ? "#1f2328" : "transparent",
							caretColor: "transparent",
							background: imeComposing ? "#ffffff" : "transparent",
							pointerEvents: "none",
							zIndex: 2,
						}}
					/>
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
				{inline !== null && figure === null && (
					<div
						ref={overlayRef}
						className="word-inline"
						style={{ position: "absolute", inset: 0 }}
						data-testid="word-inline-figure"
					>
						<Canvas
							key={`inline-${inline.nonce}`}
							ref={nestedRef}
							doc={inline.doc}
							docLoadId={`inline-${inline.nonce}`}
							theme={inlineTheme}
							toolbar={inlineToolbar}
							initialConfig={{
								viewport: readInlinePlacement(inline.figureId)?.camera ?? {
									minX: 0,
									minY: 0,
									zoom: 1,
								},
								plugins: [tablePlugin, awsShapesPlugin, flowchartPlugin],
							}}
							onCommit={saveInline}
							resolveImage={resolveDataUrlImage}
						/>
						{inlineRect && overlayRef.current && (
							<button
								type="button"
								data-testid="word-inline-open"
								title="canvas で開く"
								aria-label="canvas で開く"
								onClick={() => openFigure(inline.figureId)}
								style={{
									position: "absolute",
									left:
										inlineRect.left +
										inlineRect.width -
										overlayRef.current.getBoundingClientRect().left -
										36,
									top:
										inlineRect.top -
										overlayRef.current.getBoundingClientRect().top -
										36,
									width: 30,
									height: 30,
									padding: 0,
									display: "flex",
									alignItems: "center",
									justifyContent: "center",
									border: `1px solid ${lightCanvasTheme.tokens.border}`,
									borderRadius: lightCanvasTheme.tokens.radius,
									background: lightCanvasTheme.tokens.surface,
									color: lightCanvasTheme.tokens.foreground,
									cursor: "pointer",
								}}
							>
								<WordOpenFigureIcon
									width={20}
									height={20}
									title="canvas で開く"
								/>
							</button>
						)}
						{inlineRect && overlayRef.current && (
							<div
								data-testid="word-inline-frame"
								style={{
									position: "absolute",
									left:
										inlineRect.left -
										overlayRef.current.getBoundingClientRect().left,
									top:
										inlineRect.top -
										overlayRef.current.getBoundingClientRect().top,
									width: inlineRect.width,
									height: inlineRect.height,
									outline: "1px dashed rgba(0, 95, 184, 0.45)",
									pointerEvents: "none",
								}}
							/>
						)}
					</div>
				)}
				{figure !== null && (
					<div
						ref={figureBoxRef}
						className="word-figure"
						style={{ position: "absolute", inset: 0, background: "#eef0f3" }}
						data-testid="word-figure-canvas"
					>
						{figureRegion && figureCamera && (
							<FigureRegion
								region={figureRegion}
								camera={figureCamera}
								box={figureBoxRef.current}
							/>
						)}
						<Canvas
							key={figure.figureId}
							doc={figure.doc}
							docLoadId={`figure-${figure.figureId}`}
							theme={figureTheme}
							onViewportChange={setFigureCamera}
							toolbar={figureToolbar}
							initialConfig={{
								viewport: initialFigureCamera(figure),
								plugins: [tablePlugin, awsShapesPlugin, flowchartPlugin],
							}}
							onCommit={saveFigure}
							resolveImage={resolveDataUrlImage}
						/>
					</div>
				)}
			</div>
		</div>
	);
}

/**
 * What of the figure the page shows, as white ground under the figure's canvas
 * (see-through, over the gray around it). Only a color: it takes no pointer and
 * holds nothing in.
 */
function FigureRegion({
	region,
	camera,
	box,
}: {
	region: FigureSession["frame"];
	camera: { minX: number; minY: number; zoom: number };
	box: HTMLDivElement | null;
}) {
	// The canvas's svg may sit below its own bars; place against it, not the box.
	const svg = box?.querySelector<SVGSVGElement>('[data-id="canvas"] svg');
	const boxRect = box?.getBoundingClientRect();
	const svgRect = svg?.getBoundingClientRect();
	const offsetX = svgRect && boxRect ? svgRect.left - boxRect.left : 0;
	const offsetY = svgRect && boxRect ? svgRect.top - boxRect.top : 0;
	return (
		<div
			data-testid="word-figure-region"
			style={{
				position: "absolute",
				left: offsetX + (region.x - camera.minX) * camera.zoom,
				top: offsetY + (region.y - camera.minY) * camera.zoom,
				width: region.width * camera.zoom,
				height: region.height * camera.zoom,
				background: "#ffffff",
				pointerEvents: "none",
			}}
		/>
	);
}

import type {
	CanvasConfig,
	CanvasDoc,
	CanvasHandle,
	CanvasSidebarsState,
	StencilBarOptions,
	StencilCategory,
	ToolbarSection,
} from "@jiscribe/canvas";
import { Canvas } from "@jiscribe/canvas";
import type { ReactNode, Ref } from "react";
import {
	useCallback,
	useEffect,
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { readNestedDoc, replaceNestedDoc } from "./nestedDocs";
import "./drilldown.css";

/**
 * PROTOTYPE, to be thrown away. Editing a `canvas` object on a Canvas of its own.
 *
 * Two ordinary Canvases: the page's stays mounted (hidden while a figure is open), the
 * figure's is mounted over it. The page's history is the only one a person moves: what is
 * committed in the figure goes into the page as an external edit, which records an entry
 * there, and undo inside the figure is handed to the page (`onUndo`), whose result comes
 * back through the figure's `doc`.
 */
type DrilldownCanvasProps = {
	doc: CanvasDoc;
	onCommit?: (doc: CanvasDoc) => void;
	initialConfig: CanvasConfig;
	/** The bar without a history section: this component adds one covering both canvases. */
	toolbarSections: ToolbarSection[];
	stencilBar: StencilBarOptions;
	stencilLibrarySections: StencilCategory[];
	/** The handle of the canvas the person is on, which changes as a figure opens or closes. */
	ref?: Ref<CanvasHandle | null>;
};

type FileState = {
	doc: CanvasDoc;
	/** Nonce of the page's own commit `doc` came from; undefined when it came from the figure. */
	pageNonce?: string;
	/** Nonce of the figure's own commit `doc` came from. */
	figureNonce?: string;
};

const isSameDoc = (first: CanvasDoc, second: CanvasDoc) =>
	first === second || JSON.stringify(first) === JSON.stringify(second);

const BarButton = ({
	label,
	isDisabled = false,
	onPress,
	children,
}: {
	label: string;
	isDisabled?: boolean;
	onPress: () => void;
	children: ReactNode;
}) => (
	<button
		type="button"
		className="drilldown-button"
		title={label}
		aria-label={label}
		disabled={isDisabled}
		onClick={onPress}
	>
		<svg
			width={24}
			height={24}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth={2}
			strokeLinecap="round"
			strokeLinejoin="round"
		>
			{children}
		</svg>
	</button>
);

const isTypingTarget = (target: EventTarget | null) =>
	target instanceof HTMLElement &&
	target.closest("input, textarea, button, [contenteditable]") !== null;

export const DrilldownCanvas = ({
	doc,
	onCommit,
	initialConfig,
	toolbarSections,
	stencilBar,
	stencilLibrarySections,
	ref,
}: DrilldownCanvasProps) => {
	const [file, setFile] = useState<FileState>({ doc });
	const [openId, setOpenId] = useState<string | null>(null);
	// The page stays in view until the figure is framed, so no unframed frame is painted.
	const [isFigureFramed, setIsFigureFramed] = useState(false);
	const [undoState, setUndoState] = useState({
		canUndo: false,
		canRedo: false,
	});

	const fileDocRef = useRef(doc);
	const openIdRef = useRef<string | null>(null);
	const pageRef = useRef<CanvasHandle>(null);
	const figureRef = useRef<CanvasHandle>(null);
	const pageWrapperRef = useRef<HTMLDivElement>(null);
	const figureWrapperRef = useRef<HTMLDivElement>(null);
	const sidebarsRef = useRef<CanvasSidebarsState | null>(null);
	const reselectIdsRef = useRef<string[] | null>(null);

	useImperativeHandle<CanvasHandle | null, CanvasHandle | null>(
		ref,
		() => (openId === null ? pageRef.current : figureRef.current),
		[openId],
	);

	const applyFile = useCallback(
		(next: FileState) => {
			fileDocRef.current = next.doc;
			setFile(next);
			onCommit?.(next.doc);
		},
		[onCommit],
	);

	const close = useCallback(() => {
		openIdRef.current = null;
		setOpenId(null);
		setIsFigureFramed(false);
	}, []);

	// Leaving from the bar with a text editor open: the handle has no way to commit it, so
	// the key that does is pressed for the person.
	const commitTextAndClose = useCallback(() => {
		const isEditingText =
			(figureRef.current?.interaction.getStatus().editingTextId ?? null) !==
			null;
		if (!isEditingText) {
			close();
			return;
		}
		figureWrapperRef.current
			?.querySelector(
				'textarea, [contenteditable]:not([contenteditable="false"])',
			)
			?.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Enter",
					code: "Enter",
					ctrlKey: true,
					metaKey: /Mac/.test(navigator.platform),
					bubbles: true,
					cancelable: true,
				}),
			);
		requestAnimationFrame(close);
	}, [close]);

	const open = useCallback((id: string) => {
		openIdRef.current = id;
		setOpenId(id);
	}, []);

	// While a figure is open the page commits only by an undo or redo handed to it. One that
	// left the figure as it was changed something the person cannot see from inside, so it
	// takes them out to where it shows.
	const handlePageCommit = useCallback(
		(nextDoc: CanvasDoc, pageNonce: string) => {
			const id = openIdRef.current;
			if (id !== null) {
				const before = readNestedDoc(fileDocRef.current, id);
				const after = readNestedDoc(nextDoc, id);
				if (after === null || (before && isSameDoc(before, after))) {
					close();
				}
			}
			applyFile({ doc: nextDoc, pageNonce });
		},
		[applyFile, close],
	);

	// Another version of the file from the host (an AI, another editor): the page adopts it,
	// and the figure with it, the person staying inside for as long as the figure is there.
	const [adoptedDoc, setAdoptedDoc] = useState(doc);
	if (adoptedDoc !== doc) {
		setAdoptedDoc(doc);
		setFile({ doc });
		if (openId !== null && readNestedDoc(doc, openId) === null) {
			setOpenId(null);
			setIsFigureFramed(false);
		}
	}
	useLayoutEffect(() => {
		fileDocRef.current = file.doc;
		openIdRef.current = openId;
	}, [file, openId]);

	const handleFigureCommit = useCallback(
		(figureDoc: CanvasDoc, figureNonce: string) => {
			const id = openIdRef.current;
			// Null when an open edit is flushed by the unmount of a figure already closed.
			const target = id ?? lastOpenIdRef.current;
			if (target === null) {
				return;
			}
			applyFile({
				doc: replaceNestedDoc(fileDocRef.current, target, figureDoc),
				figureNonce,
			});
		},
		[applyFile],
	);
	const lastOpenIdRef = useRef<string | null>(null);
	useEffect(() => {
		if (openId !== null) {
			lastOpenIdRef.current = openId;
		}
	}, [openId]);

	const undo = useCallback(() => {
		if (figureRef.current?.interaction.getStatus().isBusy) {
			return;
		}
		reselectIdsRef.current =
			figureRef.current?.selection.getSelectedIds() ?? null;
		pageRef.current?.history.undo();
	}, []);
	const redo = useCallback(() => {
		if (figureRef.current?.interaction.getStatus().isBusy) {
			return;
		}
		reselectIdsRef.current =
			figureRef.current?.selection.getSelectedIds() ?? null;
		pageRef.current?.history.redo();
	}, []);

	// Read once the page has adopted the file, which its own effect did just before this one
	// at the latest; the frame lets its render land.
	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const history = pageRef.current?.history;
			setUndoState({
				canUndo: history?.canUndo() ?? false,
				canRedo: history?.canRedo() ?? false,
			});
			// Adopting a document drops the selection; an undo keeps it on one canvas.
			if (reselectIdsRef.current !== null) {
				figureRef.current?.selection.select(reselectIdsRef.current);
				reselectIdsRef.current = null;
			}
		});
		return () => cancelAnimationFrame(frame);
	}, [file]);

	useEffect(() => {
		if (openId === null) {
			// The keyboard goes back to the page, with the figure still selected on it.
			pageWrapperRef.current
				?.querySelector<HTMLElement>("[tabindex='0'], [tabindex='-1']")
				?.focus({ preventScroll: true });
			return;
		}
		// After the figure measured its own size.
		const frame = requestAnimationFrame(() => {
			const figure = figureRef.current;
			const fitted = figure?.viewport.fitToContent();
			// A small figure opens at its own size rather than blown up.
			if (figure && fitted && fitted.zoom > 1) {
				const { width, height } = figure.viewport.getViewport();
				figure.viewport.centerOn(
					{
						x: fitted.minX + width / 2 / fitted.zoom,
						y: fitted.minY + height / 2 / fitted.zoom,
					},
					{ zoom: 1 },
				);
			}
			setIsFigureFramed(true);
		});
		return () => cancelAnimationFrame(frame);
	}, [openId]);

	const handlePageDoubleClick = (event: React.MouseEvent) => {
		// The canvas captures the pointer, so the event's own target is its root.
		const hit = document
			.elementsFromPoint(event.clientX, event.clientY)
			.map((element) => element.closest('[data-kind="object"][data-id]'))
			.find((element) => element !== null);
		const id = hit?.getAttribute("data-id");
		if (id && readNestedDoc(fileDocRef.current, id) !== null) {
			open(id);
		}
	};

	const handlePageKeyDown = (event: React.KeyboardEvent) => {
		if (event.key !== "Enter" || isTypingTarget(event.target)) {
			return;
		}
		const selectedIds = pageRef.current?.selection.getSelectedIds() ?? [];
		if (
			selectedIds.length === 1 &&
			readNestedDoc(fileDocRef.current, selectedIds[0]) !== null
		) {
			event.preventDefault();
			event.stopPropagation();
			open(selectedIds[0]);
		}
	};

	const handleFigureKeyDown = (event: React.KeyboardEvent) => {
		if (event.key !== "Escape" || isTypingTarget(event.target)) {
			return;
		}
		const figure = figureRef.current;
		const status = figure?.interaction.getStatus();
		if (
			!figure ||
			!status ||
			status.isBusy ||
			status.drawingShapeType !== null ||
			status.modal !== null ||
			status.isPreviewing ||
			figure.selection.getSelectedIds().length > 0
		) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		close();
	};

	const buildSections = useCallback(
		(isInFigure: boolean): ToolbarSection[] => [
			{
				id: "drilldown-history",
				items: [
					{ type: "divider" },
					{
						type: "slot",
						id: "drilldown-history",
						node: (
							<>
								{isInFigure && (
									<BarButton
										label="Back to the page"
										onPress={commitTextAndClose}
									>
										<path d="M10 4h9a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-9M15 12H3M7 8l-4 4 4 4" />
									</BarButton>
								)}
								<BarButton
									label="Undo"
									isDisabled={!undoState.canUndo}
									onPress={undo}
								>
									<path d="M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H9" />
								</BarButton>
								<BarButton
									label="Redo"
									isDisabled={!undoState.canRedo}
									onPress={redo}
								>
									<path d="M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h5" />
								</BarButton>
							</>
						),
					},
				],
			},
			...toolbarSections,
		],
		[commitTextAndClose, redo, toolbarSections, undo, undoState],
	);
	const pageToolbar = useMemo(
		() => ({ sections: buildSections(false) }),
		[buildSections],
	);
	const figureToolbar = useMemo(
		() => ({ sections: buildSections(true) }),
		[buildSections],
	);

	// A canvas nests one level deep, so a figure offers no `canvas` of its own.
	const figureStencilBar = useMemo(
		() => ({
			...stencilBar,
			presetIds: stencilBar.presetIds?.filter((id) => id !== "canvas"),
		}),
		[stencilBar],
	);
	const pageLibrary = useMemo(
		() => ({ sections: stencilLibrarySections }),
		[stencilLibrarySections],
	);
	const figureLibrary = useMemo(
		() => ({
			sections: stencilLibrarySections.map((section) => ({
				...section,
				presetIds: section.presetIds.filter((id) => id !== "canvas"),
			})),
		}),
		[stencilLibrarySections],
	);

	const handleSidebarsChange = useCallback((sidebars: CanvasSidebarsState) => {
		sidebarsRef.current = sidebars;
	}, []);

	const figureDoc = openId === null ? null : readNestedDoc(file.doc, openId);
	const isPageHidden = openId !== null && isFigureFramed;

	return (
		<div className="drilldown">
			<div
				ref={pageWrapperRef}
				className="drilldown-layer"
				style={{ visibility: isPageHidden ? "hidden" : "visible" }}
				inert={openId !== null}
				onDoubleClick={handlePageDoubleClick}
				onKeyDownCapture={handlePageKeyDown}
			>
				<Canvas
					ref={pageRef}
					doc={file.doc}
					syncNonce={file.pageNonce}
					onCommit={handlePageCommit}
					initialConfig={initialConfig}
					toolbar={pageToolbar}
					stencilBar={stencilBar}
					stencilLibrary={pageLibrary}
					onSidebarsChange={handleSidebarsChange}
					onUndo={undo}
					onRedo={redo}
				/>
			</div>
			{openId !== null && figureDoc !== null && (
				<div
					ref={figureWrapperRef}
					className="drilldown-layer"
					style={{ opacity: isFigureFramed ? 1 : 0 }}
					onKeyDownCapture={handleFigureKeyDown}
				>
					<Figure
						key={openId}
						ref={figureRef}
						doc={figureDoc}
						syncNonce={file.figureNonce}
						onCommit={handleFigureCommit}
						baseConfig={initialConfig}
						openedWithSidebars={sidebarsRef}
						toolbar={figureToolbar}
						stencilBar={figureStencilBar}
						stencilLibrary={figureLibrary}
						onUndo={undo}
						onRedo={redo}
					/>
				</div>
			)}
		</div>
	);
};

type FigureProps = Omit<
	React.ComponentProps<typeof Canvas>,
	"initialConfig" | "ref"
> & {
	ref: Ref<CanvasHandle>;
	baseConfig: CanvasConfig;
	/** The page's sidebars, read once: the figure opens with the ones the page shows. */
	openedWithSidebars: React.RefObject<CanvasSidebarsState | null>;
};

const Figure = ({
	baseConfig,
	openedWithSidebars,
	...canvasProps
}: FigureProps) => {
	const [config] = useState<CanvasConfig>(() => ({
		...baseConfig,
		viewport: undefined,
		sidebars: openedWithSidebars.current ?? baseConfig.sidebars,
	}));
	return <Canvas {...canvasProps} initialConfig={config} />;
};

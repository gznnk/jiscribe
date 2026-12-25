/// <reference types="vite/client" />

import { createCanvasParser } from "@jiscribe/doc";
import React, {
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import ReactDOM from "react-dom/client";

import { MultiCanvasApp } from "./MultiCanvasApp";
import { PageScrollApp } from "./PageScrollApp";
import type {
	StencilBarOptions,
	CanvasConfig,
	CanvasDoc,
	CanvasHandle,
	CanvasParser,
	CanvasPlugin,
	CanvasTheme,
	OpenReferencePayload,
	ResolveImage,
	StencilCategory,
	ToolbarItem,
	ToolbarSection,
} from "../../src";
import {
	Canvas,
	darkCanvasTheme,
	DEFAULT_TOOLBAR_HELP_SECTION,
	DEFAULT_TOOLBAR_HISTORY_SECTION,
	DEFAULT_TOOLBAR_PROPERTIES_SECTION,
	DEFAULT_TOOLBAR_SIDEBARS_SECTION,
	DEFAULT_TOOLBAR_VIEW_SECTION,
	extractCanvasSourceFromPng,
	lightCanvasTheme,
} from "../../src";
import type {
	HarnessReports,
	HarnessStart,
	HarnessStartWindow,
} from "../support/openHarness";
import "./harness.css";

/** What a harness page has to say about itself; everything else is fixed by the kit. */
export type PluginHarnessParams = {
	/**
	 * Plugins registered on the canvas, applied in declared order after the
	 * built-ins. A type already claimed by a built-in or an earlier plugin throws
	 * at mount. The same list backs the parser behind `window.__setHarnessDoc` and
	 * the dropped-PNG restore, so a doc using these types stays parseable.
	 */
	plugins: readonly CanvasPlugin[];
	/**
	 * The shape tools of the top bar only — not the whole bar. The kit opens the
	 * tool section with the shape library toggle and appends core's history, view
	 * and properties sections and the switch for both sidebars, so a page
	 * declaring its plugin's presets keeps the sidebar toggles, undo / redo, zoom
	 * and help without naming them. Omit to take the canvas default bar, which
	 * pins no preset at all; pass items whenever a spec drives a plugin's preset
	 * or category flyout from the top bar. Add the `rect` preset (here or in
	 * `stencilBarPresetIds`) only when a spec draws a core rectangle.
	 */
	toolbarItems?: ToolbarItem[];
	/**
	 * Presets of the stencil bar, in display order. Omit and the page shows
	 * no stencil bar at all — not the canvas's default one — so a page pinning its
	 * presets on the top bar does not show each of them twice (the specs'
	 * `toolButton` would then match two buttons). A preset belongs in this list or
	 * in `toolbarItems`, not both.
	 */
	stencilBarPresetIds?: string[];
	/**
	 * Sections of the shape library sidebar, mirroring how a host app declares one.
	 * Omit and the sidebar shows the canvas's default library, one section
	 * searching every registered preset; pass sections whenever a spec drives particular
	 * ones. Independent of `toolbarItems` — the same category can appear in both.
	 */
	stencilLibrarySections?: StencilCategory[];
	/**
	 * Stands in for the host that reads an image object's file. Omit it and every
	 * image on the page draws its placeholder, which is what a page with no
	 * images at all wants; pass one whenever a spec drives an `image`.
	 */
	resolveImage?: ResolveImage;
};

const emptyDoc: CanvasDoc = { version: 1, root: [] };

/** Parses the text of a document a spec hands over; one the parser refuses throws. */
const parseHarnessDoc = (parser: CanvasParser, docText: string): CanvasDoc => {
	const result = parser.parse(docText);
	if (result.kind !== "ok") {
		throw new Error(`invalid harness doc: ${result.kind}`);
	}
	return result.doc;
};

type ReportingCallbacks = Pick<
	React.ComponentProps<typeof Canvas>,
	| "onUndo"
	| "onRedo"
	| "onCommit"
	| "onSelectionChange"
	| "onSidebarsChange"
	| "onViewportChange"
>;

/** The callbacks of a host that keeps all it is handed, for readHarnessReports to read. */
const createReportingCallbacks = ({
	hasOwnHistory,
}: HarnessStart): ReportingCallbacks => {
	const reports: HarnessReports = {
		commits: [],
		commitInfos: [],
		historyRequests: [],
		selections: [],
		viewports: [],
		sidebars: [],
	};
	(window as HarnessStartWindow).__harnessReports = reports;
	return {
		onCommit: (doc, _saveNonce, commitInfo) => {
			reports.commits.push(doc);
			reports.commitInfos.push(commitInfo);
		},
		...(hasOwnHistory && {
			onUndo: () => reports.historyRequests.push("undo"),
			onRedo: () => reports.historyRequests.push("redo"),
		}),
		onSelectionChange: (selectedIds) => reports.selections.push(selectedIds),
		onViewportChange: (camera) => reports.viewports.push(camera),
		onSidebarsChange: (sidebars) => reports.sidebars.push(sidebars),
	};
};

/** What a host puts in a `slot` of the toolbar (HarnessStart.hasToolbarSlot). */
const HostSlot = () => {
	const [pressCount, setPressCount] = useState(0);
	return (
		<>
			<button
				type="button"
				onClick={() => {
					setPressCount(pressCount + 1);
				}}
			>
				Host {pressCount}
			</button>
			<input aria-label="Host input" size={6} />
		</>
	);
};

const HOST_SLOT_SECTION: ToolbarSection = {
	id: "host",
	items: [{ type: "slot", id: "host", node: <HostSlot /> }],
};

type HarnessAppProps = {
	theme: CanvasTheme;
	initialConfig: CanvasConfig;
	toolbarItems: ToolbarItem[] | undefined;
	stencilBar: StencilBarOptions;
	stencilLibrarySections: StencilCategory[] | undefined;
	resolveImage: ResolveImage | undefined;
	parser: CanvasParser;
	/** Empty but on a page a spec opened with a start of its own (openHarness). */
	start: HarnessStart;
	reportingCallbacks: ReportingCallbacks;
};

/**
 * Default page mounting a single Canvas on an empty document; ?multi switches to the
 * two-canvas setup, which takes of a start its `docText` alone, shown on both canvases,
 * and reports nothing, ?pageScroll to the canvas embedded in a scrolling document,
 * ?noStencilLibrary keeps the default page but declares no shape library (so the
 * canvas shows its default one), ?emptyStencilLibrary keeps it but declares an
 * empty one, ?libraryOpen keeps it but mounts expanded with
 * the shape library alone open, and
 * ?defaultToolbar keeps it but gives the canvas its default top bar instead of
 * the page's, ?lightTheme keeps it but draws it in the light preset, and
 * ?viewOnly mounts it, or the canvas of ?pageScroll, with the `viewOnly` prop
 * set. The query switches combine. A spec needing the canvas mounted on a document, or
 * the callbacks of a host, opens the default page through support/openHarness instead.
 * Restoring a dropped jiscribe export PNG (with .jis in its iTXt) is a
 * contract scenario/image-export-roundtrip depends on, so the harness provides it too.
 */
function HarnessApp({
	theme,
	initialConfig,
	toolbarItems,
	stencilBar,
	stencilLibrarySections,
	resolveImage,
	parser,
	start,
	reportingCallbacks,
}: HarnessAppProps) {
	const [loadedDoc, setLoadedDoc] = useState<CanvasDoc>(() =>
		start.docText === undefined
			? emptyDoc
			: parseHarnessDoc(parser, start.docText),
	);
	const [docLoadId, setDocLoadId] = useState<string>();
	const [syncNonce, setSyncNonce] = useState<string>();
	const [isViewOnly, setIsViewOnly] = useState(() =>
		new URLSearchParams(window.location.search).has("viewOnly"),
	);
	const canvasHandleRef = useRef<CanvasHandle>(null);

	// Hook for a spec to trigger external sync (a doc swap from the parent, SYNC_EXTERNAL),
	// or the load of another document where it gives a docLoadId.
	// scenario/external-sync-cancels-drag.spec depends on it.
	useEffect(() => {
		(
			window as unknown as {
				__setHarnessDoc?: (docText: string, docLoadId?: string) => void;
			}
		).__setHarnessDoc = (docText, nextDocLoadId) => {
			setLoadedDoc(parseHarnessDoc(parser, docText));
			setSyncNonce(undefined);
			setDocLoadId(nextDocLoadId);
		};
	}, [parser]);

	// Hook for a spec to flip the live `viewOnly` prop, as a host would.
	// ui/preview-view-only.spec depends on it.
	useEffect(() => {
		(
			window as unknown as {
				__setHarnessViewOnly?: (isViewOnly: boolean) => void;
			}
		).__setHarnessViewOnly = setIsViewOnly;
	}, []);

	// The imperative handle reaches a host through the ref prop and nowhere else:
	// none of what it answers is readable off the DOM. api/canvas-handle.spec
	// drives it through this. Only the default page has one canvas to publish.
	useEffect(() => {
		(
			window as unknown as { __canvasHandle?: CanvasHandle | null }
		).__canvasHandle = canvasHandleRef.current;
	}, []);

	const handleDrop = useCallback(
		async (e: React.DragEvent) => {
			e.preventDefault();
			const file = e.dataTransfer.files[0];
			if (!file || file.type !== "image/png") {
				return;
			}
			const sourceText = await extractCanvasSourceFromPng(file);
			if (sourceText === null) {
				console.warn("Dropped PNG has no embedded jiscribe source");
				return;
			}
			const result = parser.parse(sourceText);
			if (result.kind !== "ok") {
				console.warn("Embedded jiscribe source is invalid", result);
				return;
			}
			setLoadedDoc(result.doc);
		},
		[parser],
	);

	const handleDragOver = useCallback((e: React.DragEvent) => {
		e.preventDefault();
	}, []);

	// Stands in for a host that opens a `meta.reference`, so a spec can see the
	// "open reference" buttons and what pressing one hands over. Only an object
	// carrying a reference offers the button, so the other specs see no change.
	// ui/property-panel-meta.spec reads the log.
	const handleOpenReference = useCallback((payload: OpenReferencePayload) => {
		const harnessWindow = window as unknown as {
			__openedReferences?: OpenReferencePayload[];
		};
		harnessWindow.__openedReferences = [
			...(harnessWindow.__openedReferences ?? []),
			payload,
		];
	}, []);

	// The tool section is the shape library toggle and a divider, then the page's items, so
	// a page that declares only its plugin's presets still gets the toggle.
	// The kit keeps a toggle at each edge rather than the default bar's per-sidebar
	// toggles, which hide while collapsed: specs open one sidebar from the collapsed
	// state. ?defaultToolbar gives the default bar instead.
	const toolbarSections = useMemo<ToolbarSection[] | undefined>(
		() =>
			toolbarItems
				? [
						{
							id: "tools",
							items: [
								{ type: "stencilLibraryToggle" },
								{ type: "divider" },
								...toolbarItems,
							],
						},
						DEFAULT_TOOLBAR_HISTORY_SECTION,
						DEFAULT_TOOLBAR_VIEW_SECTION,
						DEFAULT_TOOLBAR_HELP_SECTION,
						DEFAULT_TOOLBAR_PROPERTIES_SECTION,
						DEFAULT_TOOLBAR_SIDEBARS_SECTION,
					]
				: undefined,
		[toolbarItems],
	);

	const query = new URLSearchParams(window.location.search);
	if (query.has("multi")) {
		return (
			<MultiCanvasApp
				doc={start.docText === undefined ? undefined : loadedDoc}
			/>
		);
	}
	if (query.has("pageScroll")) {
		return <PageScrollApp isViewOnly={isViewOnly} />;
	}
	// ?noStencilLibrary drops the page's library, for specs on the default one a
	// host that declares none gets; ?emptyStencilLibrary declares one with no
	// section, which is not the same as declaring none.
	let pageStencilLibrarySections = stencilLibrarySections;
	if (query.has("noStencilLibrary")) {
		pageStencilLibrarySections = undefined;
	} else if (query.has("emptyStencilLibrary")) {
		pageStencilLibrarySections = [];
	}
	// ?defaultToolbar shows the bar a host gets by passing no sections, for specs
	// on the default sections themselves rather than the page's composition.
	const sectionsWithoutSlot = query.has("defaultToolbar")
		? undefined
		: toolbarSections;
	const pageToolbarSections = start.hasToolbarSlot
		? [HOST_SLOT_SECTION, ...(sectionsWithoutSlot ?? [])]
		: sectionsWithoutSlot;
	return (
		<div className="app" onDrop={handleDrop} onDragOver={handleDragOver}>
			<Canvas
				ref={canvasHandleRef}
				doc={loadedDoc}
				docLoadId={docLoadId}
				syncNonce={syncNonce}
				{...reportingCallbacks}
				{...(start.isEchoing && {
					onCommit: (doc, saveNonce, commitInfo) => {
						reportingCallbacks.onCommit?.(doc, saveNonce, commitInfo);
						setLoadedDoc(structuredClone(doc));
						setSyncNonce(saveNonce);
					},
				})}
				autoFocus={start.autoFocus}
				theme={theme}
				initialConfig={initialConfig}
				resolveImage={resolveImage}
				onOpenReference={handleOpenReference}
				viewOnly={isViewOnly}
				toolbar={{
					sections: pageToolbarSections,
					show: start.isToolbarHidden !== true,
				}}
				stencilBar={stencilBar}
				stencilLibrary={
					pageStencilLibrarySections
						? { sections: pageStencilLibrarySections }
						: undefined
				}
			/>
		</div>
	);
}

/**
 * Renders the shared e2e harness page into `#root`, the element the harness
 * `index.html` provides. Call it once from the harness entry module; the layout
 * stylesheet comes with it.
 *
 * @param params - The plugin set, toolbar and sidebars the page is built around. See {@link PluginHarnessParams}.
 */
export function mountPluginHarness(params: PluginHarnessParams): void {
	const query = new URLSearchParams(window.location.search);
	const start = (window as HarnessStartWindow).__harnessStart;
	// ?libraryOpen mounts expanded with the shape library alone open, as a host
	// restoring that layout does, for specs on what the first paint shows.
	const initialConfig: CanvasConfig = {
		plugins: params.plugins,
		...(query.has("libraryOpen")
			? { sidebars: { isExpanded: true, left: { isOpen: true } } }
			: {}),
		...start?.initialConfig,
	};
	const stencilBar: StencilBarOptions = params.stencilBarPresetIds
		? { presetIds: params.stencilBarPresetIds }
		: { show: false };
	const parser = createCanvasParser({ plugins: params.plugins });

	// The specs were written against the demo app's dark default, so the harness is dark too
	// unless ?lightTheme asks otherwise. The page around the canvas follows its theme.
	const theme = query.has("lightTheme") ? lightCanvasTheme : darkCanvasTheme;
	document.documentElement.style.colorScheme = theme.colorScheme;
	document.body.style.backgroundColor = theme.tokens.canvasBg;

	ReactDOM.createRoot(document.getElementById("root")!).render(
		<React.StrictMode>
			<HarnessApp
				theme={theme}
				initialConfig={initialConfig}
				toolbarItems={params.toolbarItems}
				stencilBar={stencilBar}
				stencilLibrarySections={params.stencilLibrarySections}
				resolveImage={params.resolveImage}
				parser={parser}
				start={start ?? {}}
				reportingCallbacks={start ? createReportingCallbacks(start) : {}}
			/>
		</React.StrictMode>,
	);
}

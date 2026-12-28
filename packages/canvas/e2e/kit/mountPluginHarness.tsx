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
	FindImageSrc,
	OpenReferencePayload,
	PickImage,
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
	/**
	 * Stands in for the host that finds a dropped image in the document's folder.
	 * Omit it and the canvas takes no dropped file, which leaves an exported PNG
	 * dropped on it to the page's own restore; with it the canvas claims an image
	 * drop, and the page restores the PNG all the same.
	 */
	findImageSrc?: FindImageSrc;
	/**
	 * Stands in for the host's picker of images. Omit it and the context menu of the
	 * empty canvas offers no image to add.
	 */
	pickImage?: PickImage;
};

const emptyDoc: CanvasDoc = { version: 1, root: [] };

type HarnessAppProps = {
	theme: CanvasTheme;
	initialConfig: CanvasConfig;
	toolbarItems: ToolbarItem[] | undefined;
	stencilBar: StencilBarOptions;
	stencilLibrarySections: StencilCategory[] | undefined;
	resolveImage: ResolveImage | undefined;
	findImageSrc: FindImageSrc | undefined;
	pickImage: PickImage | undefined;
	parser: CanvasParser;
};

/**
 * Default page mounting a single Canvas on an empty document; ?multi switches to the
 * two-canvas setup, ?pageScroll to the canvas embedded in a scrolling document,
 * ?noStencilLibrary keeps the default page but declares no shape library (so the
 * canvas shows its default one), ?emptyStencilLibrary keeps it but declares an
 * empty one, ?libraryOpen keeps it but mounts expanded with
 * the shape library alone open, and
 * ?defaultToolbar keeps it but gives the canvas its default top bar instead of
 * the page's, ?lightTheme keeps it but draws it in the light preset, and
 * ?viewOnly mounts it with the `viewOnly` prop set. The query switches combine.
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
	findImageSrc,
	pickImage,
	parser,
}: HarnessAppProps) {
	const [loadedDoc, setLoadedDoc] = useState<CanvasDoc>(emptyDoc);
	const [isViewOnly, setIsViewOnly] = useState(() =>
		new URLSearchParams(window.location.search).has("viewOnly"),
	);
	const canvasHandleRef = useRef<CanvasHandle>(null);

	// Hook for a spec to trigger external sync (a doc swap from the parent, SYNC_EXTERNAL).
	// scenario/external-sync-cancels-drag.spec depends on it.
	useEffect(() => {
		(
			window as unknown as {
				__setHarnessDoc?: (docText: string) => void;
			}
		).__setHarnessDoc = (docText: string) => {
			const result = parser.parse(docText);
			if (result.kind !== "ok") {
				throw new Error(`invalid harness doc: ${result.kind}`);
			}
			setLoadedDoc(result.doc);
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
		return <MultiCanvasApp />;
	}
	if (query.has("pageScroll")) {
		return <PageScrollApp />;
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
	const pageToolbarSections = query.has("defaultToolbar")
		? undefined
		: toolbarSections;
	return (
		<div className="app" onDrop={handleDrop} onDragOver={handleDragOver}>
			<Canvas
				ref={canvasHandleRef}
				doc={loadedDoc}
				theme={theme}
				initialConfig={initialConfig}
				resolveImage={resolveImage}
				findImageSrc={findImageSrc}
				pickImage={pickImage}
				onOpenReference={handleOpenReference}
				viewOnly={isViewOnly}
				toolbar={
					pageToolbarSections ? { sections: pageToolbarSections } : undefined
				}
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
	// ?libraryOpen mounts expanded with the shape library alone open, as a host
	// restoring that layout does, for specs on what the first paint shows.
	const initialConfig: CanvasConfig = query.has("libraryOpen")
		? {
				plugins: params.plugins,
				sidebars: { isExpanded: true, left: { isOpen: true } },
			}
		: { plugins: params.plugins };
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
				findImageSrc={params.findImageSrc}
				pickImage={params.pickImage}
				parser={parser}
			/>
		</React.StrictMode>,
	);
}

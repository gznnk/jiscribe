import type { CanvasDoc } from "@jiscribe/doc";

import type { CanvasGestureHandling } from "./CanvasGestureHandling";
import type { Camera, CanvasSidebarsState } from "./CanvasTypes";
import type { CanvasHandle } from "./handles/CanvasHandle";
import type { ResolveImage } from "./hooks/useDocImages";
import type { CanvasExportImagePayload } from "./hooks/useExportDialog";
import type { CanvasConfig } from "./registries";
import type { CanvasMessages } from "../foundation/i18n/CanvasMessagesTypes";
import type { CanvasTheme } from "../foundation/theme/CanvasTheme";
import type { OpenReferencePayload } from "./ui/menu/ObjectMenu/ObjectMenuTypes";
import type { StencilBarOptions } from "./ui/menu/StencilBar";
import type { ToolbarSection } from "./ui/menu/Toolbar";
import type { StencilCategory } from "./ui/objects/StencilCategory";

/** What a host is told of a commit beside the document (`onCommit`). */
export type CanvasCommitInfo = {
	/**
	 * Names the undo step the change is in: commits of the same key are undone together, a
	 * word typed on a page document being one commit a letter. Null for a change that is a
	 * step by itself, as every one on a canvas is and, on a page, one other than typing
	 * and deleting: a paste, say, or an undo.
	 *
	 * A host that leaves undo to the canvas has no use for it. One that writes each commit
	 * into a history of its own (`onUndo`) writes those of one key as one step there. A key
	 * is never given again once another, or null, has come after it.
	 */
	undoStepKey: string | null;
};

/** The props of the public `<Canvas>`. */
export type CanvasProps = {
	// ── Document ──
	/**
	 * The document to display. Must already have passed `createCanvasParser`:
	 * the canvas does not re-validate and assumes unique ids, referential
	 * integrity and acyclicity, so a broken doc can hang its traversals
	 * (docs/01-design-philosophy.md, principle 4).
	 */
	doc: CanvasDoc;
	/**
	 * Identifies the load `doc` came from — a file path, a counter bumped on every
	 * read — as long as two documents never share one. Change it when a different
	 * document goes onto a mounted canvas: the undo history is dropped, so Ctrl+Z
	 * cannot bring the previous document back under the new name. Keep it for
	 * changes to the same document (an external rewrite, the host re-sending after
	 * its own undo/redo), which stay undoable. Omitted, every incoming doc is an
	 * external edit and the history is kept.
	 */
	docLoadId?: string;
	/**
	 * Nonce of the most recent incoming sync message. When it matches a nonce
	 * handed out by `onCommit`, the doc is our own save folding back and is
	 * dropped instead of applied as an external change (see useSyncExternalDoc).
	 */
	syncNonce?: string;
	/**
	 * Called on every committable action (drag end, click, …) with the doc to
	 * persist and a save nonce the host echoes back through `syncNonce`. The doc
	 * is read-only: its object nodes are shared with other docs the canvas
	 * builds, so a write to one shows up in those too. Copy it
	 * (`structuredClone`) before editing. On a page document every letter typed is a
	 * call, and every word composed with an IME.
	 */
	onCommit?: (
		doc: CanvasDoc,
		saveNonce: string,
		commitInfo: CanvasCommitInfo,
	) => void;

	// ── Read-outs ──
	/**
	 * Called when the selection changes with the selected ids in order (empty
	 * when nothing is selected). Shapes and the connector are mutually exclusive
	 * and reported through the same list. It is the selection on screen: with a
	 * `canvas` object opened, the ids are of objects in it
	 * (`ref.current.interaction.getStatus().openCanvasId` names it). On a page
	 * document it is the blocks `ref.current.selection.getSelectedIds` gives.
	 */
	onSelectionChange?: (selectedIds: string[]) => void;
	/**
	 * Called when the camera changes — on gestures, on
	 * `ref.current.viewport.setViewport`, and when the canvas pans to show what
	 * an edit put off screen (an undo or redo, a picked part, the copies of a
	 * Duplicate or a repeated Paste); not on container resize. Read-only:
	 * persist or mirror it, but do not feed it back into `initialConfig.viewport`
	 * or drive the view from it; the canvas owns the live camera and programmatic
	 * moves go through `ref.current.viewport`. The camera of the file's own
	 * document only; an opened `canvas` object's is not reported. On a page document it
	 * tells how far the page is scrolled: `minY` in px, `minX` 0 and `zoom` 1 throughout.
	 */
	onViewportChange?: (viewport: Camera) => void;
	/**
	 * Called when the chrome expands or collapses, or either sidebar opens,
	 * closes, or has a section collapsed, with the form, both edges and every
	 * panel's state each time. The shape library's sections fold in the stencil
	 * bar's Other shapes popover too, sharing the sidebar's state, so a
	 * fold there is reported (and restored) as the `stencilLibrary` panel's.
	 * Read-only on the same terms as `onViewportChange`: persist it and hand it
	 * back through `initialConfig.sidebars` at the next mount, but do not drive
	 * the chrome from it — it is the user's, and there is no controlled prop.
	 */
	onSidebarsChange?: (sidebars: CanvasSidebarsState) => void;

	// ── Delegated to the host ──
	/**
	 * When provided, Ctrl+Z goes here instead of the internal undo stack (a
	 * VSCode host forwards it to the editor), except while a polyline or polygon
	 * is being placed vertex by vertex, when it takes back the last vertex
	 * instead (the `removeLastPathPoint` command; a canvas whose
	 * `initialConfig.commands` leaves that out sends it here throughout).
	 */
	onUndo?: () => void;
	/** When provided, Ctrl+Shift+Z / Ctrl+Y goes here instead of the internal redo stack. */
	onRedo?: () => void;
	/**
	 * When provided, the export dialog delivers the image here instead of
	 * triggering a browser download (a host that owns file saving, such as the
	 * VSCode extension writing into the workspace).
	 */
	onExportImage?: (payload: CanvasExportImagePayload) => void;
	/**
	 * Called when "open reference" is pressed for an object carrying
	 * `meta.reference`, from the ObjectMenu or the property sidebar's Meta
	 * section. Omit it and neither offers the button. The reference is passed
	 * through untouched: the canvas neither resolves nor validates it.
	 */
	onOpenReference?: (payload: OpenReferencePayload) => void;
	/**
	 * Reads the bytes of the file an `image` object names, its `src` passed
	 * through untouched. Omit it and every image draws as a placeholder; a
	 * rejected promise, or bytes the browser cannot decode as an image, draws
	 * the placeholder for that one file. Resolutions are
	 * kept per `src` and the function is read through a ref, so a new function
	 * each render costs nothing and discards nothing: to fetch a `src` again,
	 * change the `src`.
	 */
	resolveImage?: ResolveImage;

	// ── Appearance & localization (live) ──
	/**
	 * Theme (default `darkCanvasTheme`). Appearance tokens reach styles as
	 * `--jiscribe-*` CSS custom properties on the canvas root; handle dimensions
	 * and the default font are distributed via context. A VSCode host passes
	 * tokens holding `var(--vscode-...)` values to follow the editor theme.
	 */
	theme?: CanvasTheme;
	/**
	 * Background grid. Omit for no grid, `{ show: true }` to display it. Its line
	 * color is not a setting: it is derived from the effective surface (theme
	 * background, or the doc's `background`) so it stays readable on any color.
	 * An inline object literal defeats `<Canvas>`'s memo; `useMemo` it.
	 */
	grid?: {
		/**
		 * Whether to render the grid (default `false`). A viewing aid only: it is
		 * never part of an exported image.
		 */
		show?: boolean;
		/**
		 * Base spacing in world units (default `25`). Bold lines fall every 4× this
		 * value and the multi-level grid adapts to zoom. Ignored while hidden.
		 */
		size?: number;
	};
	/**
	 * Active locale (default `"en"`). Selects the built-in dictionary (en / ja)
	 * and each command's own label dictionary, and is exposed to plugins via
	 * `useCanvasLocale` so they can resolve theirs. Resolution is exact →
	 * language subtag (`"ja-JP"` → `"ja"`) → `"en"`, per dictionary, so a plugin
	 * that ships no `ja` falls back to its own English rather than dragging the
	 * canvas back to English.
	 */
	locale?: string;
	/**
	 * Partial overrides on top of the locale-resolved dictionary (tooltips,
	 * menus, notices). Tweaks individual strings; `locale` picks the language.
	 * They outrank a contributed command's own label as well as the built-ins,
	 * named by command id under `commandLabels`.
	 */
	messages?: Partial<CanvasMessages>;

	// ── Chrome ──
	/**
	 * Toolbar visibility and composition. An inline object literal defeats
	 * `<Canvas>`'s memo; `useMemo` it.
	 *
	 * A page document draws it as two pills over its top corners: the `slot` items and
	 * the undo, redo and shortcut help commands of the `sections`, each on the side its
	 * `align` says, besides the controls of its own. `show: false` leaves out those and the
	 * menu over the selected text.
	 */
	toolbar?: {
		/**
		 * Whether to render the toolbar (default `true`). `false` removes the whole
		 * bar — zoom controls, the help button, the sidebar controls, the preview
		 * toggle and any host `slot` items — and the canvas area takes the full
		 * height. Keyboard
		 * shortcuts still work (`?` opens the shortcut help, rendered outside the
		 * bar). An opened `canvas` object still shows one button, the way back,
		 * over the top left corner. The stencil bar is separate (`stencilBar.show`); with both
		 * hidden nothing is left to start drawing a new shape from, which suits
		 * read-mostly hosts (previews, embedded viewers).
		 */
		show?: boolean;
		/**
		 * Replaces the whole bar: sections of pinned presets, category flyouts,
		 * command buttons, the zoom group, the sidebar toggles, dividers and host
		 * UI slots (see {@link ToolbarSection}). Omit for
		 * {@link DEFAULT_TOOLBAR_SECTIONS}: undo / redo, the view controls, shortcut help,
		 * the toggles for each sidebar and the switch for both, and no preset — the
		 * presets are the stencil bar's (`stencilBar`). A host can reuse those
		 * sections one by one (`DEFAULT_TOOLBAR_HISTORY_SECTION` /
		 * `DEFAULT_TOOLBAR_VIEW_SECTION` / `DEFAULT_TOOLBAR_HELP_SECTION` /
		 * `DEFAULT_TOOLBAR_PER_SIDEBAR_TOGGLES_SECTION` /
		 * `DEFAULT_TOOLBAR_SIDEBARS_SECTION`) rather than restating them; host UI
		 * packed against the end belongs before the sidebar controls, which are
		 * meant to keep the far right. A host pinning presets here as well hides
		 * the stencil bar, or each preset shows twice. One thing is added to the
		 * sections given: where none holds a `closeCanvas` item, a section with it
		 * comes first while a `canvas` object is opened.
		 *
		 * While the chrome is expanded (see `CanvasSidebarsState.isExpanded`) the
		 * sections make one full-width bar above the canvas, whether or not a
		 * sidebar is open; while it is collapsed, two pills floating over its top
		 * corners, which the canvas then fills to the top. Each section goes on
		 * the same side as on the full bar unless its `collapsedAlign` says
		 * otherwise, `"hidden"` hiding it. In the preview the `previewToggle`
		 * item enters, the bar is not drawn; while the sections hold that item,
		 * an exit is drawn in its place (see PreviewExitButton).
		 */
		sections?: ToolbarSection[];
	};
	/**
	 * The stencil bar: a floating column of buttons over the canvas's left
	 * edge, centred top to bottom in the room below the top bar's corner pills
	 * and scrolling when that room is shorter, holding pinned presets (click to
	 * arm or place, drag to place, as on the top bar) and an "Other shapes"
	 * button that opens a popover to the right of the bar, as tall as that room,
	 * listing every shape in the shape library (`stencilLibrary`), with the
	 * sidebar's search and sections. It covers the canvas rather than shrinking
	 * it. It shows while the chrome is collapsed and is hidden while it is
	 * expanded (see `CanvasSidebarsState.isExpanded`), open sidebars or not, the
	 * shape library then holding the shapes, and in preview. Omit for the default, shown with
	 * `DEFAULT_STENCIL_BAR_PRESET_IDS`; see {@link StencilBarOptions}. An
	 * inline object literal defeats `<Canvas>`'s memo; `useMemo` it.
	 */
	stencilBar?: StencilBarOptions;
	/**
	 * The shape library sidebar. Omit for the default library: one section,
	 * headed by `messages.stencilLibraryAllShapes`, listing the first few
	 * dozen registered presets in registration order and reaching every other
	 * one through the sidebar's search. Whichever library it is, it leaves the
	 * `canvas` preset out while the person has a `canvas` object opened.
	 */
	stencilLibrary?: {
		/**
		 * Sections in display order. Each section lists its presets by id; an id
		 * naming no registered preset is skipped and a section left empty is
		 * dropped; an empty or wholly unresolved list draws an empty sidebar.
		 * Two sections sharing an `id`, or one section naming the same preset id
		 * twice, throws rather than rendering a section or an item that cannot be
		 * told from its twin.
		 */
		sections: StencilCategory[];
	};

	// ── Interaction with the host page ──
	/**
	 * Focus the canvas on mount so keyboard shortcuts work immediately (default
	 * `true`), and a page document can be typed on. Shortcuts are scoped to the
	 * focused canvas; set `false` when embedding several canvases, or when the
	 * host manages focus, so mounting does not steal it.
	 */
	autoFocus?: boolean;
	/**
	 * How the canvas shares gestures with the page embedding it
	 * ({@link CanvasGestureHandling}), default `"greedy"`. `"cooperative"` is for a
	 * canvas inside a scrolling document: the wheel and a one-finger background
	 * drag move the page past it, a one-finger drag on a shape still drags the
	 * shape, and the view pans with two fingers. Zooming (Ctrl+wheel, pinch, the
	 * toolbar) works under either value. Live, so a host can hand the canvas the
	 * gestures on an explicit opt-in (a click, an "interact" button).
	 */
	gestureHandling?: CanvasGestureHandling;
	/**
	 * Forces the view-only preview (default `false`): a drag pans, the wheel,
	 * pinch and zoom commands zoom, a click on an `http:`, `https:` or
	 * `mailto:` link opens it, and nothing is edited or selected, nor any
	 * `canvas` object opened.
	 * No chrome is drawn, not even the exit the preview entered from the
	 * toolbar's toggle shows, and `togglePreview` is refused while it is set,
	 * so only the host can end it. Live: turning it on mid-drag cancels the
	 * drag, commits an open text edit and leaves an opened `canvas` object;
	 * turning it off returns to editing,
	 * without restoring a preview the user had toggled before. Not persisted (`onSidebarsChange`
	 * does not report it). On a page document a word being composed is committed
	 * first; the text can still be selected and copied.
	 */
	viewOnly?: boolean;

	// ── Mount-time setup ──
	/**
	 * Per-canvas configuration read **once at mount** ({@link CanvasConfig}): the
	 * capability set (object types, commands, plugins) plus the initial camera
	 * (`viewport`), how far it may be scrolled (`scrollBounds`), and how the two
	 * sidebars start out (`sidebars`, the counterpart of `onSidebarsChange`).
	 * Omit for the full default set. Later changes are ignored; to reconfigure,
	 * remount with a new React `key`.
	 *
	 * `viewport` and `scrollBounds` outrank the document's own `view.open` /
	 * `view.scroll`, so pass them only when the host genuinely knows better (a
	 * restored session, a deep link) and leave them out otherwise. `sidebars`
	 * competes with nothing: no document declares the editor chrome.
	 *
	 * When `objectTypes` is restricted, an object of a type left out is held as
	 * an opaque object: kept in place and written back on save, but not drawn
	 * (see `canvasToState`). A list without `page` makes a page document an empty canvas
	 * no one can edit.
	 *
	 * It stands when `doc` changes from a drawing to a page document or back, but for
	 * `viewport`, which was for the document it came with, and `sidebars`, which stay as
	 * the user left them.
	 */
	initialConfig?: CanvasConfig;
	/**
	 * Receives the imperative handle ({@link CanvasHandle}), grouped by
	 * subsystem: `viewport` to move pan/zoom, `selection` to select objects,
	 * `export` to get the exported image, `notices` to tell the user something
	 * over the drawing, and `measure` / `history` / `interaction` to read back how
	 * the canvas drew what it was given.
	 */
	ref?: React.Ref<CanvasHandle>;
};

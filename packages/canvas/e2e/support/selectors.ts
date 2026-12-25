import type {
	NoticeSource,
	SourcedNotice,
} from "../../src/controllers/notices/CanvasNotice";

/**
 * Selector constants built on the canvas DOM contract (data-kind / data-id / data-action /
 * data-part, with data-testid for test-only hooks). See "DOM structure and selectors" in e2e/README.md.
 */

/**
 * Tool name on the top toolbar or the stencil bar, matching the button's
 * title attribute. The listed ones are core's own presets, spelled out as known
 * values for completion; a plugin's tool name (its stencil label, "Sticky" say)
 * is equally accepted.
 */
export type ToolTitle =
	| "Rectangle"
	| "Ellipse"
	| "Polyline"
	| "Polygon"
	| "Text"
	| "Canvas"
	| (string & {});

/** Edge midpoint anchor, the four every connectable shape has. */
export type EdgeAnchorId =
	"topCenter" | "bottomCenter" | "leftCenter" | "rightCenter";

/**
 * Id of a connector attachment anchor: one of the edge midpoints core gives every
 * connectable shape, or a point a shape type declares for itself
 * (`extraConnectPoints`, such as the brace's "tip"), whose id only that type knows.
 */
export type AnchorId = EdgeAnchorId | (string & {});

/**
 * Section id that opens a color picker in the ObjectMenu. The listed ones are
 * core's built-in menu items, spelled out as known values for completion; a
 * section a plugin's own menu declares ("header-color" say) is equally accepted.
 */
export type ColorSectionId =
	"bg-color" | "stroke-color" | "line-color" | "font-color" | (string & {});

/** Shared by the unscoped and the section-scoped color input selectors below. */
const CSS_COLOR_INPUT = 'input[placeholder="CSS color"]';

/** Shared by the shape library sidebar selectors below, which all scope into it. */
const STENCIL_LIBRARY_PANEL =
	'[data-kind="menu"][data-id="stencil-library-panel"]';

/**
 * Shared by the properties sidebar selectors below, which all scope into it. The
 * panel root is the only element of the sidebar carrying data-kind / data-id.
 */
const PROPERTY_PANEL = '[data-kind="menu"][data-id="property-panel"]';

/**
 * Shared by the ObjectMenu-scoped selectors below. The container is the only
 * element of the menu carrying data-kind / data-id; its items carry data-action
 * alone and are found through the nearest [data-kind] ancestor at gesture time.
 */
const OBJECT_MENU = 'div[data-kind="menu"][data-id="object-menu"]';

/**
 * Shared by the toolbar-scoped selectors below. Scoping them matters because while
 * the sidebar is open every preset it lists is a second button with the same title
 * and data-action as the pinned one.
 */
const TOOLBAR = '[data-kind="menu"][data-id="toolbar"]';

/** Which notices `selectors.notice` matches; what is left out is not narrowed by. */
export type NoticeFilter = {
	/** Whether the host showed it (`CanvasHandle.notices`) or the canvas did */
	source?: NoticeSource;
	/** The id it was shown under; the canvas's own are ids of its choosing */
	id?: string;
	lifetime?: SourcedNotice["lifetime"];
	/** `status` for one saying nothing is wrong (a timed `info`), `alert` for every other */
	role?: "status" | "alert";
};

/**
 * Writes text as a CSS string. Quotes and backslashes are escaped, and so are the
 * line breaks, which would end the string: \n, \r and \f, each as its code point.
 */
const toCssString = (text: string): string =>
	`"${text
		.replace(/["\\]/g, "\\$&")
		.replace(
			/[\n\r\f]/g,
			(lineBreak) => `\\${lineBreak.charCodeAt(0).toString(16)} `,
		)}"`;

/** Shared by the stencil-bar-scoped selectors below, scoped for the same reason. */
const STENCIL_BAR = '[data-kind="menu"][data-id="stencil-bar"]';

/**
 * Shared by the Other shapes popover selectors below. The popover is drawn
 * outside the stencil bar's element, so the bar-scoped selectors never match
 * inside it, nor the sidebar's inside it.
 */
const OTHER_SHAPES_POPOVER =
	'[data-kind="menu"][data-id="other-shapes-popover"]';

/**
 * Narrows a selector to the screen in sight. While a `canvas` object is opened the
 * file's own document stays mounted under it, inert, and matches every selector here a
 * second time; with nothing opened the two match the same.
 *
 * @param selector - Any CSS selector, a list included; not a Playwright one
 */
export const inShownScreen = (selector: string): string =>
	`:is(${selector}):not([inert] *)`;

export const selectors = {
	/**
	 * The canvas area (the viewport the sidebars and the full-width toolbar take
	 * their space from), which holds the drawing, the stencil bar and the
	 * collapsed toolbar's pills. The multi-canvas page has two.
	 */
	canvasArea: '[data-kind="canvas"]',

	/**
	 * Tool button pinned on either bar, the top toolbar or the stencil bar,
	 * wherever the harness put it; scoped to the two bars so the sidebar's copy
	 * cannot match. A harness pins each preset on one bar only, or this matches
	 * twice. The stencil bar is not always shown: see `e2e/README.md`.
	 */
	toolButton: (tool: ToolTitle) =>
		`${TOOLBAR} button[title="${tool}"], ${STENCIL_BAR} button[title="${tool}"]`,

	/**
	 * The toolbar itself: the full-width bar while the chrome is expanded, the
	 * only element of it carrying data-kind / data-id. While collapsed it is two
	 * pills instead, each carrying the same pair, so this matches both of them;
	 * scope to one with `toolbarPill`. Absent in preview, where only the exit
	 * (`previewExit`) is drawn.
	 */
	toolbar: TOOLBAR,

	/**
	 * One of the two pills the toolbar collapses into while the chrome is
	 * collapsed, the top-left (`"start"`) or top-right (`"end"`) one. Absent
	 * while expanded, and for a pill no section goes into.
	 */
	toolbarPill: (edge: "start" | "end") =>
		`${TOOLBAR}[data-testid="toolbar-pill:${edge}"]`,

	/**
	 * The way out of the preview the toolbar's toggle entered, drawn in place of
	 * every chrome while it lasts: one button carrying its own data-kind /
	 * data-id / data-action. Absent in the host's `viewOnly` preview.
	 */
	previewExit: '[data-kind="menu"][data-id="preview-exit"]',

	/**
	 * The stencil bar itself. Its own element carries data-kind / data-id, as
	 * do its presets (the `stencil-library` target); absent while the host hid it.
	 */
	stencilBar: STENCIL_BAR,

	/**
	 * The stencil bar's "Other shapes" button, which opens and closes the Other
	 * shapes popover and carries whether it is open on aria-expanded.
	 */
	stencilBarOtherShapes: `${STENCIL_BAR} [data-kind="menu"][data-id="other-shapes-button"]`,

	/**
	 * The Other shapes popover itself, the shape library's search box and
	 * sections over the canvas. Mounted only while open: assert `toHaveCount(0)`
	 * for closed.
	 */
	otherShapesPopover: OTHER_SHAPES_POPOVER,

	/** Section header in the popover, as stencilLibrarySection is in the sidebar. */
	otherShapesPopoverSection: (sectionId: string) =>
		`${OTHER_SHAPES_POPOVER} [data-action="section:${sectionId}"]`,

	/** Shape item in the popover, scoped to it like stencilLibraryPanelItem. */
	otherShapesPopoverItem: (presetId: string) =>
		`${OTHER_SHAPES_POPOVER} [data-action="item:${presetId}"]`,

	/** Search box of the popover, its own and not the sidebar's. */
	otherShapesPopoverSearch: `${OTHER_SHAPES_POPOVER} input[type="text"]`,

	/** "Show all" button under a popover section, as stencilLibraryShowAll is in the sidebar. */
	otherShapesPopoverShowAll: (sectionId: string) =>
		`${OTHER_SHAPES_POPOVER} [data-testid="stencil-library-show-all-${sectionId}"]`,

	/** Back button of the popover's "show all" view, as stencilLibraryBack is in the sidebar. */
	otherShapesPopoverBack: `${OTHER_SHAPES_POPOVER} [data-testid="stencil-library-back"]`,

	/** Group header of the popover's "show all" view, as stencilLibraryBrowseGroup is in the sidebar. */
	otherShapesPopoverBrowseGroup: (groupId: string) =>
		`${OTHER_SHAPES_POPOVER} [data-testid="stencil-library-browse-group-${groupId}"]`,

	/**
	 * Toolbar command button (zoom and so on). Written as a descendant selector
	 * because the buttons carry only data-action: that mirrors how the gesture
	 * system resolves them (the nearest [data-kind] ancestor supplies kind / id)
	 * and keeps them apart from the `command:*` actions of the other menus.
	 */
	toolbarCommand: (commandId: string) =>
		`${TOOLBAR} [data-action="command:${commandId}"]`,

	/** StencilLibrary category button; the toggle that opens a flyout. */
	categoryButton: (categoryId: string) =>
		`[data-id="stencil-category"][data-action="toggle:${categoryId}"]`,

	/** Category flyout, present only while open. */
	categoryFlyout: (categoryId: string) =>
		`[data-category-flyout="${categoryId}"]`,

	/**
	 * StencilLibrary shape item; pinned on either bar and in-flyout share this DOM
	 * contract, and all live inside one of the two bars (the flyout hangs from the
	 * top one), which is what scopes the sidebar's copy out.
	 */
	shapeItem: (presetId: string) =>
		`${TOOLBAR} [data-action="item:${presetId}"], ${STENCIL_BAR} [data-action="item:${presetId}"]`,

	/**
	 * Toolbar toggle that opens and closes the shape library sidebar, carrying
	 * whether the panel is drawn on aria-expanded. Written as a descendant
	 * selector for the same reason as toolbarCommand.
	 */
	stencilLibraryToggle: `${TOOLBAR} [data-action="command:toggleStencilLibrary"]`,

	/**
	 * The shape library sidebar itself. Mounted only while open, so closed it is
	 * absent from the DOM: assert `toHaveCount(0)` for closed rather than waiting
	 * for it to become invisible.
	 */
	stencilLibraryPanel: STENCIL_LIBRARY_PANEL,

	/** Close (x) button in the sidebar header. */
	stencilLibraryPanelClose: `${STENCIL_LIBRARY_PANEL} [data-action="close"]`,

	/**
	 * Sidebar section header; the disclosure button carrying aria-expanded, whose
	 * id is the category id the host declared.
	 */
	stencilLibrarySection: (sectionId: string) =>
		`${STENCIL_LIBRARY_PANEL} [data-action="section:${sectionId}"]`,

	/**
	 * Shape item inside the sidebar. Same DOM contract as shapeItem, scoped to the
	 * panel so it does not also match the pinned copy on the toolbar.
	 */
	stencilLibraryPanelItem: (presetId: string) =>
		`${STENCIL_LIBRARY_PANEL} [data-action="item:${presetId}"]`,

	/** Search box of the sidebar; filtering collapses the sections into one grid. */
	stencilLibrarySearch: `${STENCIL_LIBRARY_PANEL} input[type="text"]`,

	/**
	 * "Show all" button under a sidebar section whose category declares
	 * `browseGroups`, keyed by the category id (several sections may offer one);
	 * present only while that section is expanded.
	 */
	stencilLibraryShowAll: (sectionId: string) =>
		`${STENCIL_LIBRARY_PANEL} [data-testid="stencil-library-show-all-${sectionId}"]`,

	/** Back (‹) button leading the sidebar's "show all" view; absent outside it. */
	stencilLibraryBack: `${STENCIL_LIBRARY_PANEL} [data-testid="stencil-library-back"]`,

	/**
	 * Group header of the sidebar's "show all" view, carrying aria-expanded,
	 * keyed by the group id the category declared. It has no `section:` action:
	 * stencilLibrarySection never matches it.
	 */
	stencilLibraryBrowseGroup: (groupId: string) =>
		`${STENCIL_LIBRARY_PANEL} [data-testid="stencil-library-browse-group-${groupId}"]`,

	/**
	 * Toolbar switch between the chrome's two forms, carrying the form (expanded
	 * or collapsed) on aria-expanded. Written as a descendant selector for the
	 * same reason as toolbarCommand.
	 */
	sidebarsToggle: `${TOOLBAR} [data-action="command:toggleSidebars"]`,

	/**
	 * Toolbar toggle entering preview, on the bar or in a pill, unpressed
	 * (aria-pressed="false"). Absent in preview, where the toolbar is not
	 * drawn; leave through `previewExit`.
	 */
	previewToggle: `${TOOLBAR} [data-action="command:togglePreview"]`,

	/**
	 * Toolbar toggle that opens and closes the properties sidebar, carrying the
	 * open state on aria-expanded. Scoped to the toolbar so it does not also match
	 * the panel's own close button, which routes through the same command.
	 */
	propertyPanelToggle: `${TOOLBAR} [data-action="command:togglePropertyPanel"]`,

	/**
	 * The properties sidebar itself. Mounted only while open, so closed it is
	 * absent from the DOM: assert `toHaveCount(0)` for closed rather than waiting
	 * for it to become invisible.
	 */
	propertyPanel: PROPERTY_PANEL,

	/** Close (x) button in the properties sidebar header. */
	propertyPanelClose: `${PROPERTY_PANEL} [data-action="command:togglePropertyPanel"]`,

	/**
	 * Section header of the properties sidebar; the disclosure button carrying
	 * aria-expanded. Scoped to the panel, since the ObjectMenu's own section
	 * toggles share the `toggle:` grammar.
	 */
	propertyPanelSection: (sectionId: string) =>
		`${PROPERTY_PANEL} [data-action="toggle:${sectionId}"]`,

	/**
	 * A property-writing control inside the sidebar (a swatch, a segment).
	 * Differs from `objectMenuSet` only in being scoped to the panel.
	 */
	propertyPanelSet: (property: string, value: string) =>
		`${PROPERTY_PANEL} [data-action="set:${property}:${value}"]`,

	/**
	 * A button of the Canvas section writing one of the document's own settings
	 * (`doc:` action). An empty `value` is the button that drops the setting.
	 */
	propertyPanelDocumentSet: (property: string, value: string) =>
		`${PROPERTY_PANEL} [data-action="doc:${property}:${value}"]`,

	/** A command button inside the sidebar (the Arrange section's stacking-order, align, distribute and grouping buttons; the Tidy up section's auto layout and redraw buttons). */
	propertyPanelCommand: (commandId: string) =>
		`${PROPERTY_PANEL} [data-action="command:${commandId}"]`,

	/**
	 * A number field of the sidebar, found by its test-only hook: `x` / `y` /
	 * `width` / `height` / `rotation` for the frame, and the style property's own
	 * name for the rest (`strokeWidth`, `rx`, `fontSize`).
	 */
	propertyPanelField: (name: string) =>
		`${PROPERTY_PANEL} [data-testid="property-field:${name}"]`,

	/**
	 * One of the two spin buttons beside a number field. Scoped through the
	 * field's own root (`> ` against the input), so the pair of a Size row does
	 * not also match its neighbour's buttons; the aria-label is the only thing
	 * that tells up from down.
	 */
	propertyPanelFieldSpin: (name: string, direction: "Increase" | "Decrease") =>
		`${PROPERTY_PANEL} div:has(> [data-testid="property-field:${name}"]) button[aria-label="${direction}"]`,

	/**
	 * Title row of the sidebar. Its first child rather than a data-action of its
	 * own: it is the one place inside the panel a press reaches no control, which
	 * is what a test of "pressing outside" needs.
	 */
	propertyPanelHeader: `${PROPERTY_PANEL} > div:nth-child(1)`,

	/**
	 * Scrolling body of the sidebar, the child that holds the sections. The
	 * dropdown panels are portalled to the panel root beside it, so they never
	 * scroll with the rows they cover.
	 */
	propertyPanelBody: `${PROPERTY_PANEL} > div:nth-child(2)`,

	/**
	 * The open panel of a sidebar dropdown field, portalled to the sidebar's root.
	 * Present only while open, so assert `toHaveCount(0)` for closed.
	 */
	propertyPanelDropdown: `${PROPERTY_PANEL} [data-action="panel"]`,

	/** Shape on the canvas (rect / ellipse / polyline and so on). */
	object: "[data-kind=object]",

	/**
	 * Ghost preview shown while drag-drawing. It reuses the shape component, so it carries
	 * data-kind=object despite not being a committed shape; exclude its subtree when
	 * enumerating objects so the transient element is not counted.
	 */
	drawingPreview: '[data-testid="drawing-preview"]',

	/**
	 * Draft connector drawn while one is being pulled from an anchor. It reuses the
	 * connector renderer and already carries the id the commit will use, so exclude
	 * its subtree when enumerating objects or a connector is seen before dragEnd
	 * puts it in the document.
	 */
	pendingConnector: '[data-testid="pending-connector"]',

	/** Connector body polyline; the arrowhead polygon carries the same data-kind. */
	connectorPolyline: "polyline[data-kind=connector]",

	/** Every handle shown on selection. */
	control: "[data-kind=control]",

	/** The layer holding the selection outlines (SelectionOverlay). */
	selectionOverlay: '[data-layer="selection-overlay"]',

	/**
	 * Every outline the selection overlay draws: an object's frame, or the box of a
	 * part picked inside it, which replaces its owner's (SelectionOverlay).
	 */
	selectionOutline: '[data-layer="selection-overlay"] rect',

	/** Only the outlines boxing a picked part (a text slot, a cell, a row). */
	partOutline: '[data-testid="part-outline"]',

	/** Resize and rotation handles. */
	transformControl: (
		handle:
			| "topLeft"
			| "topCenter"
			| "topRight"
			| "leftCenter"
			| "rightCenter"
			| "bottomLeft"
			| "bottomCenter"
			| "bottomRight"
			| "rotation",
	) =>
		handle === "rotation"
			? `[data-id="transform"][data-action="rotation"]`
			: `[data-id="transform"][data-action="resize:${handle}"]`,

	/** Connector creation anchor, drawn 20 screen px out from the outer side of the border at the edge midpoint unless its type declares another distance. */
	createAnchor: (anchorId: AnchorId) => `[data-action="anchor:${anchorId}"]`,

	/** The floating ObjectMenu container itself, not the buttons inside. */
	objectMenu: OBJECT_MENU,

	/** Toggle button that opens an ObjectMenu dropdown. */
	objectMenuToggle: (sectionId: string) =>
		`[data-action="toggle:${sectionId}"]`,

	/** ObjectMenu button that applies at once, such as a preset color or line style. */
	objectMenuSet: (property: string, value: string) =>
		`[data-action="set:${property}:${value}"]`,

	/**
	 * FontFamilyMenu entry, by CanvasFontFamilyId. Its own attribute rather than
	 * `objectMenuSet`, whose value would be the font stack — quotes and commas an
	 * attribute selector cannot carry.
	 */
	objectMenuFont: (fontId: string) => `${OBJECT_MENU} [data-font="${fontId}"]`,

	/** ObjectMenu command button, such as bringToFront for z-order. */
	objectMenuCommand: (commandId: string) =>
		`${OBJECT_MENU} [data-action="command:${commandId}"]`,

	/**
	 * The field holding the URL of the selected text's link, in whichever of the
	 * ObjectMenu's link section and the properties sidebar is showing one; the two
	 * are never up together. The section's button is
	 * `objectMenuCommand("editLink")` while closed and `objectMenuToggle("link")`
	 * while open.
	 */
	linkField: '[data-testid="link-field"]',

	/** ObjectMenu slider; a range input whose value changes by dragging. */
	objectMenuSlider: (property: string) => `[data-action="slider:${property}"]`,

	/** CSS color text input in the color picker, committed with Enter. */
	cssColorInput: CSS_COLOR_INPUT,

	/**
	 * CSS color text input of one named section, scoped through the positioner that
	 * holds both the section's toggle and its panel. Gesture events are processed one
	 * animation frame after the click, so the section being closed keeps its own input
	 * in the DOM until that frame lands; scoping makes a locator wait for the panel
	 * that belongs to the section instead of matching the outgoing one.
	 */
	objectMenuColorInput: (sectionId: string) =>
		`div:has(> [data-action="toggle:${sectionId}"]) ${CSS_COLOR_INPUT}`,

	/** The mark standing in the drawing for the object of that id, which could not be drawn. */
	undrawnObjectMark: (id: string) =>
		`[data-undrawn-object]:has([data-id=${toCssString(id)}])`,

	/**
	 * A notice at the bottom centre of the canvas. A minimized or closed one is not
	 * in the DOM, so a count of 0 tells neither from one never shown.
	 */
	notice: ({ source, id, lifetime, role }: NoticeFilter = {}) =>
		[
			'[data-testid="canvas-notice"]',
			source !== undefined && `[data-notice-source="${source}"]`,
			id !== undefined && `[data-notice-id=${toCssString(id)}]`,
			lifetime !== undefined && `[data-notice-lifetime="${lifetime}"]`,
			role !== undefined && `[role="${role}"]`,
		]
			.filter((part) => part !== false)
			.join(""),

	/** A notice's text alone, without its buttons and details; scope it to one notice. */
	noticeMessage: '[data-testid="canvas-notice-message"]',

	/** The button that opens and closes a notice's details; scope it to one notice. */
	noticeDetailsToggle: '[data-testid="canvas-notice-details-toggle"]',

	/** A notice's details, in the DOM only while open; scope it to one notice. */
	noticeDetails: '[data-testid="canvas-notice-details"]',

	/**
	 * A notice's ×: minimizes an `untilCleared` one, closes an `untilDismissed` one;
	 * a `timed` one has none. Scope it to one notice.
	 */
	noticeClose: '[data-testid="canvas-notice-close"]',

	/** The mark standing for every minimized notice; pressing it brings them back. */
	minimizedNotices: '[data-testid="canvas-notices-minimized"]',

	/** The editor shown while editing text; the surface typed into is the contenteditable div inside it. */
	textEditor: '[data-testid="text-editor"]',

	/** The context menu and every item in it, command and callback alike; used to test for appearance. */
	contextMenuAny:
		'[data-id="context-menu"], [data-testid^="context-menu-callback:"]',

	/** Context-menu command item, such as bring-to-front or duplicate. */
	contextMenuCommand: (commandId: string) =>
		`[data-id="context-menu"][data-action="command:${commandId}"]`,

	/** Context-menu callback item, such as paste. */
	contextMenuCallback: (id: string) =>
		`[data-testid="context-menu-callback:${id}"]`,
} as const;

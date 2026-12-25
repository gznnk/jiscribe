/**
 * Flat UI strings owned by the canvas components (tooltips, aria-labels,
 * menu titles, notices). Every key has an English default in
 * `defaultCanvasMessages`.
 */
export type CanvasMessageStrings = {
	// Toolbar
	toolbarZoomOut: string;
	toolbarResetZoom: string;
	toolbarZoomIn: string;
	/** title / aria-label of the toggle opening the shape library sidebar */
	toolbarStencilLibrary: string;
	/** title / aria-label of the toggle opening the properties sidebar */
	toolbarPropertyPanel: string;
	/** title / aria-label of the switch collapsing and expanding the chrome (both sidebars) */
	toolbarSidebars: string;
	/** title / aria-label of the toolbar toggle entering the preview (view-only) */
	toolbarPreview: string;
	/** title / aria-label of the exit drawn in place of the chrome while the preview that toggle entered lasts */
	previewExit: string;

	// Stencil bar
	/** title / aria-label of the bar's button for the shapes it does not pin */
	stencilBarOtherShapes: string;

	// Shape library sidebar
	/** Heading of the sidebar */
	stencilLibraryTitle: string;
	/** aria-label of the sidebar's close (×) button */
	stencilLibraryClose: string;
	/** placeholder of the sidebar's search box */
	stencilLibrarySearchPlaceholder: string;
	/** Shown in place of the sections when a search matches no stencil */
	stencilLibraryNoMatch: string;
	/** Line under the search results when a category cut its matches short. */
	stencilLibraryMoreMatches: string;
	/** Button under a section that declares `search` and no `browseGroups`; it focuses the search box. */
	stencilLibraryMoreViaSearch: string;
	/** Button under a section that declares `browseGroups`; it opens the section's "show all" view. */
	stencilLibraryShowAll: string;
	/** aria-label / title of the back button leading a "show all" view */
	stencilLibraryBack: string;
	/**
	 * Heading of the one section the sidebar shows when the host declares no
	 * `stencilLibrary.sections`, which searches every registered preset.
	 */
	stencilLibraryAllShapes: string;

	// Properties sidebar
	/** Heading of the sidebar */
	propertyPanelTitle: string;
	/** aria-label of the sidebar's close (x) button */
	propertyPanelClose: string;
	/** Shown in place of a value the selection does not agree on (a dropdown's label, a color field's) */
	propertyPanelMixed: string;
	/** placeholder of a number field the selection does not agree on; the field itself is left empty */
	propertyPanelMixedPlaceholder: string;
	/** aria-label of a number field's up button; the step is 1, or 10 with Shift */
	propertyPanelStepUp: string;
	/** aria-label of a number field's down button */
	propertyPanelStepDown: string;
	/** Heading of the section stating the document's own settings, shown while nothing is selected */
	propertyPanelSectionCanvas: string;
	/** Heading of the section stating the selection's position, size and rotation */
	propertyPanelSectionLayout: string;
	/** Heading of the section stating a shape's face color */
	propertyPanelSectionFill: string;
	/** Heading of the section stating the stroke of a shape that has no face (a line, a connector) */
	propertyPanelSectionLine: string;
	/** Heading of the section stating the outline of a shape that has a face */
	propertyPanelSectionStroke: string;
	/** Heading of the section stating the two ends of an arrow */
	propertyPanelSectionArrow: string;
	/** Heading of the section stating the text style of the selected slot */
	propertyPanelSectionText: string;
	/** Heading of the section stating a connector label's face, shown only once the label has text */
	propertyPanelSectionLabel: string;
	/** Heading of the section stating a connector label's border, shown only once the label has text */
	propertyPanelSectionLabelBorder: string;
	/** Heading of the section holding the stacking-order, align and distribute, and grouping commands, shown for any selection they apply to */
	propertyPanelSectionArrange: string;
	/** Heading of the section holding the automatic layout and line-redrawing commands */
	propertyPanelSectionTidyUp: string;
	/** Heading of the section stating the note a single selected object carries in the document */
	propertyPanelSectionMeta: string;
	/** Label of the row stating the canvas surface color, and the aria-label of its field */
	propertyPanelRowBackground: string;
	/** Label of the row holding the four fields of the document's view padding */
	propertyPanelRowPadding: string;
	/** aria-label of the field stating the empty space kept above the content */
	propertyPanelFieldPaddingTop: string;
	/** aria-label of the field stating the empty space kept right of the content */
	propertyPanelFieldPaddingRight: string;
	/** aria-label of the field stating the empty space kept below the content */
	propertyPanelFieldPaddingBottom: string;
	/** aria-label of the field stating the empty space kept left of the content */
	propertyPanelFieldPaddingLeft: string;
	/** Label of the row choosing how the view is framed when the document is opened */
	propertyPanelRowViewOpen: string;
	/** The segment declaring no framing, so the host frames the view its own way; drawn in a third of the row, so keep it short */
	propertyPanelViewOpenNone: string;
	/** Tooltip of {@link propertyPanelViewOpenNone}, where there is room to say what it does */
	propertyPanelViewOpenNoneTitle: string;
	/** The segment fitting the padded content's width on open; drawn in a third of the row, so keep it short */
	propertyPanelViewOpenFitWidth: string;
	/** Tooltip of {@link propertyPanelViewOpenFitWidth}, where there is room to say what it does */
	propertyPanelViewOpenFitWidthTitle: string;
	/** The segment fitting the whole padded content on open; drawn in a third of the row, so keep it short */
	propertyPanelViewOpenFitAll: string;
	/** Tooltip of {@link propertyPanelViewOpenFitAll}, where there is room to say what it does */
	propertyPanelViewOpenFitAllTitle: string;
	/** Checkbox walling panning in at the padded content rather than leaving the board endless */
	propertyPanelViewScrollContent: string;
	/** Label of the row holding the six align buttons (left, horizontal centre, right, top, vertical centre, bottom), drawn as icons alone */
	propertyPanelAlign: string;
	/** Label of the row holding the two buttons spacing the selection evenly (horizontally, vertically), drawn as icons alone */
	propertyPanelDistribute: string;
	/** Label of the row holding the two automatic layout buttons */
	propertyPanelAutoLayout: string;
	/** Second line of both automatic layout buttons' tooltip, after the command's label: says the shapes move as well as the lines */
	propertyPanelAutoLayoutTitle: string;
	/** Button running the top-to-bottom automatic layout; drawn in half the row after an arrow the panel draws itself, so keep it short and leave the arrow out (the command's label is the start of its tooltip) */
	propertyPanelAutoLayoutTopToBottom: string;
	/** Button running the left-to-right automatic layout; drawn in half the row after an arrow the panel draws itself, so keep it short and leave the arrow out (the command's label is the start of its tooltip) */
	propertyPanelAutoLayoutLeftToRight: string;
	/** Label of the row redrawing connectors without moving a shape */
	propertyPanelRouteConnectors: string;
	/** The one button of the {@link propertyPanelRouteConnectors} row */
	propertyPanelRouteConnectorsButton: string;
	/** Tooltip of {@link propertyPanelRouteConnectorsButton}: says the shapes stay where they are */
	propertyPanelRouteConnectorsButtonTitle: string;
	/** Label of the color row (fill, stroke, font color) */
	propertyPanelRowColor: string;
	/** Label of the stroke-thickness row */
	propertyPanelRowWidth: string;
	/** Label of the dash-pattern row */
	propertyPanelRowType: string;
	/** Label of the row stating how opaque the fill or the stroke is drawn, in percent */
	propertyPanelRowOpacity: string;
	/** Label of the corner-radius row */
	propertyPanelRowRadius: string;
	/** Label of the arrowhead-size row, stated in percent of the size the stroke width alone gives */
	propertyPanelRowArrowScale: string;
	/** Label of the font-size row */
	propertyPanelRowSize: string;
	/** Label of the layout row holding the frame's X / Y fields */
	propertyPanelRowPosition: string;
	/** Label of the layout row holding the rotation field */
	propertyPanelRowRotation: string;
	/** Label of the row of text formats, bold to inline code */
	propertyPanelRowStyle: string;
	/** Label of the horizontal text-alignment row */
	propertyPanelRowHorizontal: string;
	/** Label of the vertical text-alignment row */
	propertyPanelRowVertical: string;
	/** Label of the row choosing which box a body's vertical alignment is measured against */
	propertyPanelRowTextBasis: string;
	/** Label of the row choosing a connector's line shape (the RoutingMenu options) */
	propertyPanelRowRouting: string;
	/** Label of the row stating the selected object's name in the document */
	propertyPanelRowName: string;
	/** Label of the row stating what the selected object is for, over several lines */
	propertyPanelRowDescription: string;
	/** The segment placing the text in the region the shape's own outline leaves clear (the default) */
	propertyPanelTextBasisRegion: string;
	/** The segment placing the text on the shape's whole height */
	propertyPanelTextBasisFrame: string;
	/** aria-label of the field stating the frame's left edge */
	propertyPanelFieldX: string;
	/** aria-label of the field stating the frame's top edge */
	propertyPanelFieldY: string;
	/** aria-label of the field stating the frame's width */
	propertyPanelFieldWidth: string;
	/** aria-label of the field stating the frame's height */
	propertyPanelFieldHeight: string;
	/** aria-label of the field stating the frame's rotation, in degrees */
	propertyPanelFieldRotation: string;

	// Page document
	/** aria-label of a page of text: of the text, and of the frame or region around it */
	pageDocumentLabel: string;
	/** Error notice: the last word composed gave way to a change from outside. */
	pageInputLost: string;
	/** The kinds a paragraph can be of, in the picker and in the shortcut help */
	pageKindTitle: string;
	pageKindHeading1: string;
	pageKindHeading2: string;
	pageKindHeading3: string;
	pageKindBody: string;
	pageKindBullet: string;
	pageKindNumbered: string;
	pageKindQuote: string;
	pageKindCode: string;
	/** aria-label of the picker, followed by the kind it shows; also what it is called while it shows none */
	pageParagraphKind: string;
	/** title of the toggle that numbers the headings */
	pageHeadingNumbers: string;
	/** title of the menu of text colors */
	pageTextColor: string;
	/** title of the swatch that leaves the color of the text to the theme */
	pageTextColorAutomatic: string;
	/** Group titles of a page's shortcut help */
	pageHelpFormats: string;
	pageHelpParagraphs: string;
	pageHelpSymbols: string;
	pageHelpHistory: string;
	/** Rows of a page's shortcut help that no command names */
	pageHelpListIn: string;
	pageHelpListOut: string;
	pageHelpCodeLine: string;
	pageHelpLeaveCode: string;
	pageHelpLineBreak: string;

	// Export dialog
	exportDialogTitle: string;
	exportDialogScope: string;
	exportDialogScopeAll: string;
	exportDialogScopeSelection: string;
	exportDialogFormat: string;
	exportDialogFormatPng: string;
	exportDialogFormatSvg: string;
	exportDialogMargin: string;
	exportDialogIncludeSource: string;
	exportDialogTransparentBackground: string;
	exportDialogSubmit: string;
	exportDialogCancel: string;
	/** aria-label of the dialog's close (×) button */
	exportDialogClose: string;

	// Shortcut help modal
	shortcutHelpTitle: string;
	shortcutHelpClose: string;
	shortcutHelpCategoryEdit: string;
	shortcutHelpCategorySelection: string;
	shortcutHelpCategoryArrange: string;
	shortcutHelpCategoryView: string;

	// Notices the canvas shows itself
	clipboardWriteError: string;
	exportImageError: string;
	/** Up while some shapes cannot be drawn. `{count}` is replaced with how many. */
	noticeUndrawnObjects: string;

	// Notice buttons and details (the canvas's notices and the host's alike)
	/** Button opening a notice's details */
	noticeShowDetails: string;
	/** The same button while the details are open */
	noticeHideDetails: string;
	/** aria-label / title of the × that closes a notice for good */
	noticeDismiss: string;
	/** aria-label / title of the × that minimizes a notice about a state still going on */
	noticeMinimize: string;
	/**
	 * aria-label / title of the mark that brings the minimized notices back.
	 * `{count}` is replaced with how many there are.
	 */
	noticeRestoreMinimized: string;
	/**
	 * Line under details too long to draw in full. `{count}` is replaced with how
	 * many lines were left out.
	 */
	noticeMoreDetails: string;

	// Color picker
	colorPickerAuto: string;
	colorPickerAutoTitle: string;
	colorPickerCssColorPlaceholder: string;

	// Object menu items
	menuTextAlignment: string;
	menuAlignLeft: string;
	menuAlignCenter: string;
	menuAlignRight: string;
	menuAlignTop: string;
	menuAlignMiddle: string;
	menuAlignBottom: string;
	menuBold: string;
	menuItalic: string;
	menuUnderline: string;
	menuStrikethrough: string;
	menuCode: string;
	menuHighlight: string;
	/** title of the highlight swatch that takes the highlight off */
	menuNoHighlight: string;
	/** title of the link button, and aria-label of the field holding the URL */
	menuLink: string;
	menuOpenLink: string;
	menuRemoveLink: string;
	/** Shown under the link field when Enter is pressed on text that makes no URL */
	menuLinkRefused: string;
	menuFontSize: string;
	menuFontFamily: string;
	/** Label of the CANVAS_FONT_FAMILIES entry whose id is "sans" */
	fontFamilySans: string;
	/** Label of the CANVAS_FONT_FAMILIES entry whose id is "serif" */
	fontFamilySerif: string;
	/** Label of the CANVAS_FONT_FAMILIES entry whose id is "mono" */
	fontFamilyMono: string;
	/** Label of the CANVAS_FONT_FAMILIES entry whose id is "hand" */
	fontFamilyHand: string;
	menuFontColor: string;
	menuBackgroundColor: string;
	menuStrokeColor: string;
	menuLineColor: string;
	menuLineStyle: string;
	menuLineWidth: string;
	menuBorderStyle: string;
	menuBorderWidth: string;
	menuFillOpacity: string;
	menuBorderOpacity: string;
	menuCornerRadius: string;
	menuSolidLine: string;
	menuDashedLine: string;
	menuDottedLine: string;
	menuLockAspectRatio: string;
	menuUnlockAspectRatio: string;
	menuAutoHeight: string;
	menuFixedHeight: string;
	menuTextBasisFrame: string;
	menuTextBasisRegion: string;
	menuWrapTextInWidth: string;
	menuFitWidthToText: string;
	menuConnectorRouting: string;
	menuRoutingOrthogonal: string;
	menuRoutingOrthogonalRounded: string;
	menuRoutingStraight: string;
	menuRoutingStraightRounded: string;
	menuRoutingCurved: string;
	menuStartArrow: string;
	menuEndArrow: string;
	menuSwapArrows: string;
	/** Accessible name of the field stating both arrowheads' size, in percent */
	menuArrowScale: string;
	menuLabelBackgroundColor: string;
	menuLabelBorderColor: string;
	menuLabelBorderStyle: string;
	menuOpenReference: string;
};

/**
 * All UI strings of the canvas.
 *
 * The flat keys cover strings hardcoded in components. The record keys
 * override labels whose English defaults live next to their definitions
 * (commands, stencils, color presets, arrow types); an entry missing
 * from a record falls back to that definition's label.
 */
export type CanvasMessages = CanvasMessageStrings & {
	/** Overrides keyed by command id (e.g. `undo`, `bringToFront`, `move-up-large`) */
	commandLabels: Record<string, string>;
	/** Overrides keyed by stencil id (e.g. `rect`, `ellipse`, `polygon`) */
	stencilLabels: Record<string, string>;
	/** Overrides keyed by stencil category id (e.g. `flowchart`, `general`, `annotation`) */
	stencilCategoryLabels: Record<string, string>;
	/** Overrides keyed by the English color preset name (e.g. `Red`, `Light Blue`) */
	colorNames: Record<string, string>;
	/** Overrides keyed by arrow type (e.g. `FilledTriangle`, `None`) */
	arrowTypeNames: Record<string, string>;
};

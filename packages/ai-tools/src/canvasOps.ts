// The vocabulary of canvas operations an AI tool can ask for. Transport-free:
// who carries the request (IPC, a websocket, a direct call) and who applies it
// belong to the host, and only this vocabulary is shared between them.
//
// The one distinction the vocabulary itself makes is what an operation takes to
// answer — a document, or a canvas that is mounted — because that is what decides
// where the host has to send it.

import type { TextSlotMeasurement } from "@jiscribe/canvas";
import type {
	AddObjectParams,
	AlignEdge,
	ConnectParams,
	DistributeAxis,
	LayoutDirection,
	ObjectFilter,
	Rect,
	ResizeObjectEntry,
	SetInlineTextStyleEntry,
	SetHeightModeParams,
	SetPointsEntry,
	SetPositionEntry,
	SetTextEntry,
	StyleParams,
	UpdateConnectorEntry,
	ZOrderPlacement,
} from "@jiscribe/doc";

/**
 * A canvas operation an AI tool can ask for, split by what it takes to answer:
 * {@link AiDocOp} needs a document and nothing else, {@link AiHandleOp} needs a
 * canvas that is actually mounted. The two take different routes through the
 * host, and the split is the same one the canvas API itself draws between
 * `docOps` and the imperative handle.
 */
export type AiCanvasOp = AiDocOp | AiHandleOp;

/**
 * An operation only a mounted canvas can serve: the rendered image, the camera,
 * the selection, and the measurements of what was actually drawn. None of them
 * touches the document, and a host that merely holds one cannot run any of them.
 */
export type AiHandleOp =
	| ({
			kind: "captureCanvas";
			/** Draw only the objects the region names (ids or the selection); omitted or false crops */
			isolate?: boolean;
	  } & AiRegionArgs)
	// An empty ids clears the selection
	| { kind: "selectObjects"; ids: string[] }
	// Puts world (x, y) at the centre of the screen; omitting zoom keeps the current one
	| { kind: "centerView"; x: number; y: number; zoom?: number }
	// The camera as the host may set it whole; zoom is clamped by the tool schema
	| { kind: "setView"; minX: number; minY: number; zoom: number }
	// Reads the camera together with the world rect currently on screen
	| { kind: "getView" }
	| ({ kind: "fitView" } & AiRegionArgs)
	| {
			kind: "measureText";
			id: string;
			/** Which text slot; omitted measures the shape's first one */
			slot?: string;
	  }
	// Omitting ids compares every object on the canvas
	| {
			kind: "findOverlaps";
			ids?: string[];
			/** Whether pairs where one box contains the other are listed line by line; false (the default) only counts them */
			includeContained?: boolean;
	  }
	| { kind: "measureConnectorPath"; id: string }
	// The result is one rectangle: the union of what all of them draw
	| { kind: "measureVisualBounds"; ids: string[] }
	| {
			kind: "hitTest";
			/** A world point, tested against the outlines; exclusive with rect */
			point?: AiPoint;
			/** A world rect, tested against bounding boxes; exclusive with point */
			rect?: AiRect;
			/** Hit slack (world px) for line-like shapes; omitted leaves the canvas default */
			tolerance?: number;
	  }
	| { kind: "getSelection" }
	| { kind: "getInteractionStatus" }
	// Client coordinates, the space PointerEvent.clientX/Y is in
	| { kind: "toWorld"; x: number; y: number }
	// World coordinates, converted the other way
	| { kind: "toClient"; x: number; y: number };

/** Empty space kept outside the drawing, in world px; every side optional and 0 when omitted */
export type AiViewPadding = {
	top?: number;
	right?: number;
	bottom?: number;
	left?: number;
};

/** How the view is framed when the document is opened */
export type AiViewOpen = "fit-width" | "fit-all";

/** Whether panning is walled in at the padded content, or endless */
export type AiViewScroll = "content" | "infinite";

/** What fitView frames when it is not given a rect: the whole drawing, or the current selection */
export type AiFitTarget = "all" | "selection";

/**
 * The region a screen tool works on: the whole drawing, the current selection,
 * named objects, or a world rect. At most one of the three fields is given;
 * what giving none means is up to the tool.
 */
export type AiRegionArgs = {
	/** What the canvas holds right now; exclusive with ids and rect */
	target?: AiFitTarget;
	/** Objects named by id, taken as the union of what they draw; exclusive with target and rect */
	ids?: string[];
	/** A world rect worked out by the caller, taken as it is; exclusive with target and ids */
	rect?: AiRect;
};

/**
 * Every {@link AiHandleOp} kind, written as a map so that a variant added to the
 * union fails to compile until it is entered here. {@link isAiDocOp} is the only
 * reader, and getting an entry wrong there silently routes an operation to a host
 * that cannot serve it.
 */
const HANDLE_OP_KINDS: Readonly<Record<AiHandleOp["kind"], true>> = {
	captureCanvas: true,
	selectObjects: true,
	centerView: true,
	setView: true,
	getView: true,
	fitView: true,
	measureText: true,
	findOverlaps: true,
	measureConnectorPath: true,
	measureVisualBounds: true,
	hitTest: true,
	getSelection: true,
	getInteractionStatus: true,
	toWorld: true,
	toClient: true,
};

/**
 * Whether an operation can be served from a document alone, i.e. without a
 * mounted canvas. Hosts route on this: a document-only operation may be applied
 * to a file on a server, while everything else has to reach the canvas on screen.
 *
 * @param value - Any canvas operation; narrowing is by kind, so an object that
 *   was not built from this vocabulary counts as a doc op
 * @returns True for {@link AiDocOp}, false for {@link AiHandleOp}
 */
export const isAiDocOp = (value: AiCanvasOp): value is AiDocOp =>
	!Object.hasOwn(HANDLE_OP_KINDS, value.kind);

/** An operation that reads or changes the document; kept in step with docOps */
export type AiDocOp =
	| { kind: "describeCanvas" }
	| { kind: "listObjects" }
	| ({ kind: "findObjects" } & AiObjectFilter)
	| { kind: "getObject"; id: string }
	| { kind: "getObjectBounds"; id: string }
	// Omitting ids measures the whole drawing: the outer canvas's, or canvasId's
	| { kind: "getCombinedBounds"; ids?: string[]; canvasId?: string }
	| {
			kind: "getText";
			id: string;
			/** Which text slot; omitted reads the shape's single body of text */
			slot?: string;
	  }
	| { kind: "getZOrder"; id: string }
	| { kind: "getParentGroup"; id: string }
	| { kind: "getGroupMembers"; groupId: string }
	| { kind: "getConnectors"; id: string }
	| { kind: "getConnectedObjects"; id: string }
	| { kind: "listTypes" }
	| {
			kind: "addObjects";
			objects: readonly AiNewObject[];
			/** Wrap everything added here in one new group. Exclusive with parentGroupId */
			groupNewObjects?: boolean;
			/** Existing group to add into; omitted adds at the front (root) */
			parentGroupId?: string;
			/** Canvas object whose nested document to add into; omitted adds to the outer canvas, or to the canvas holding parentGroupId */
			parentCanvasId?: string;
	  }
	// Endpoints are resolved against the doc as it already stands, so an object added
	// in the same turn must be added before this runs
	// canvasId places connectors with no owned end, and has to hold every owned one
	| {
			kind: "connectMany";
			entries: readonly AiConnectEntry[];
			canvasId?: string;
	  }
	| { kind: "deleteObjects"; ids: string[] }
	| { kind: "setPositions"; entries: readonly AiSetPositionEntry[] }
	| { kind: "translateObjects"; ids: string[]; deltaX: number; deltaY: number }
	// An id may appear only once, each entry holding both axes for that object
	| { kind: "resizeObjects"; entries: readonly AiResizeObjectEntry[] }
	| {
			kind: "setHeightMode";
			ids: string[];
			/** "auto" drops the height from the document, "fixed" writes `height` back */
			mode: AiHeightMode;
			/** Height in px "fixed" writes; required by it, unread by "auto" */
			height?: number;
	  }
	| {
			kind: "setRotation";
			ids: string[];
			/** Clockwise degrees about the shape's own centre; absolute, not a step */
			rotation: number;
	  }
	| { kind: "setPointsMany"; entries: readonly AiSetPointsEntry[] }
	| {
			kind: "reorderObjects";
			ids: string[];
			/** Where to restack them; restacking happens inside the parent that holds each id */
			placement: AiZOrderPlacement;
	  }
	| { kind: "setStyle"; ids: string[]; style: AiStyle }
	/** The colour of the canvas surface itself; null drops it from the document, handing the surface back to the host's theme */
	| { kind: "setBackground"; color: string | null; canvasId?: string }
	/**
	 * What the document declares about presentation: the padding, how it is framed
	 * when opened, and the wall panning stops at. Only the parts given are
	 * written, and a part given as null is dropped from the declaration
	 */
	| {
			kind: "setDocumentView";
			padding?: AiViewPadding | null;
			open?: AiViewOpen | null;
			scroll?: AiViewScroll | null;
			/** Canvas object whose nested document to declare for; it takes padding only */
			canvasId?: string;
	  }
	/**
	 * A name and description (the `meta`) on the object `id` names, or on the document
	 * itself when `id` is left out. Only the fields given are written, and a field
	 * given as null is dropped
	 */
	| {
			kind: "setMeta";
			id?: string;
			/** Canvas object whose nested document's own meta to write when id is left out */
			canvasId?: string;
			name?: string | null;
			description?: string | null;
	  }
	/** Writes the properties a type holds of its own (lucideIcon's icon, callout's tail) */
	| {
			kind: "setExtraProps";
			id: string;
			extraProps: Readonly<Record<string, unknown>>;
	  }
	| { kind: "setTexts"; entries: readonly AiSetTextEntry[] }
	| { kind: "setTextStyles"; entries: readonly AiSetTextStyleEntry[] }
	// An id may appear only once, each entry holding every change to that connector
	| { kind: "updateConnectors"; entries: readonly AiUpdateConnectorEntry[] }
	| { kind: "alignObjects"; ids: string[]; edge: AiAlignEdge }
	// Omitted ids lays out every top-level object of the outer canvas, or of canvasId's
	| {
			kind: "layoutObjects";
			ids?: string[];
			direction?: AiLayoutDirection;
			nodeSpacing?: number;
			rankSpacing?: number;
			/** Canvas object whose nested document to lay out with ids omitted */
			canvasId?: string;
	  }
	// Omitted ids redraw every connector of the outer canvas, or of canvasId's
	| { kind: "routeConnectors"; ids?: string[]; canvasId?: string }
	| {
			kind: "distributeObjects";
			ids: string[];
			axis: AiDistributeAxis;
			spacing?: number;
	  }
	| { kind: "groupObjects"; ids: string[] }
	| { kind: "dissolveGroups"; ids: string[] }
	| { kind: "addToGroup"; groupId: string; ids: string[] }
	| { kind: "removeFromGroup"; ids: string[] }
	/**
	 * A tool a plugin offers for one object of its own type, looked up by name in the
	 * host's tool set; args are what that tool's inputSchema validated, minus the id
	 */
	| {
			kind: "objectTool";
			tool: string;
			id: string;
			args: Readonly<Record<string, unknown>>;
	  }
	| { kind: "undo" };

/** The conditions find_objects narrows by; every one given must hold */
export type AiObjectFilter = ObjectFilter;

/** One object as an add_objects entry takes it, less the type: place, size, text and style */
export type AiAddObjectParams = AddObjectParams;

/** One element of add_objects: the same as {@link AiAddObjectParams} plus the type name */
export type AiNewObject = { type: string } & AiAddObjectParams;

/** One element of connect_many: the endpoint pair, anchors, arrowheads, label and route */
export type AiConnectEntry = ConnectParams;

/** One element of set_positions: an id and the absolute top-left the box it occupies as drawn (rotation included) moves to */
export type AiSetPositionEntry = SetPositionEntry;

/** One element of resize_objects: an id and the size it takes, either axis optional — a shape's own before its rotation, a group's that of the box get_object_bounds reports */
export type AiResizeObjectEntry = ResizeObjectEntry;

/** One element of set_points_many: an id and the whole new outline, in world coordinates */
export type AiSetPointsEntry = SetPointsEntry;

/** One element of set_texts: an id, the new text and the optional slot it goes in */
export type AiSetTextEntry = SetTextEntry;

/** One element of update_connectors: an id and the changes to that connector */
export type AiUpdateConnectorEntry = UpdateConnectorEntry;

/**
 * One element of set_text_styles: an id, the characters to match, which occurrence of
 * them, the slot they sit in, and the inline typography to lay over them
 */
export type AiSetTextStyleEntry = SetInlineTextStyleEntry;

/** Which way set_height_mode switches a height: stated by the document, or derived from the text */
export type AiHeightMode = SetHeightModeParams["mode"];

/** A bend on a connector route; geometry's Point borrowed through canvas */
export type AiPoint = NonNullable<ConnectParams["points"]>[number];

/** A world region: top-left plus size, the same form every bounds result is read in */
export type AiRect = Rect;

/** The whole style vocabulary set_style and add_objects accept */
export type AiStyle = StyleParams;

export type AiAlignEdge = AlignEdge;

export type AiDistributeAxis = DistributeAxis;

export type AiLayoutDirection = LayoutDirection;

export type AiZOrderPlacement = ZOrderPlacement;

/**
 * The outcome of a canvas operation. A route that applies the operation on the
 * server without a round trip has no request id to match on, which is why this is
 * kept apart from whatever the host uses on the wire.
 */
export type AiCanvasOpOutcome = {
	/** When false, text is the error message handed back to the AI */
	ok: boolean;
	text: string;
	/**
	 * The captured canvas (PNG as base64, no data URL prefix). When present the
	 * host adds an image block to the tool result
	 */
	imagePngBase64?: string;
	/**
	 * The ids of the objects this op newly created, in the order it created them
	 * (`addObjects` lists its objects in the order given, then the group
	 * `groupNewObjects` wrapped them in). Absent when the op created nothing,
	 * including a failure and an undo that brings deleted objects back
	 */
	createdIds?: string[];
	/**
	 * The measurement `measureText` answered with, as numbers, so a host can act
	 * on it beyond the text (the MCP server's `diagnose_canvas` turns it into a
	 * finding). Absent for every other op and for a failed measurement
	 */
	textMeasurement?: TextSlotMeasurement;
};

/**
 * The one rule for where an object inside a nested canvas is (a `canvas` object
 * holds a document of its own), worded once for every tool description and
 * result that speaks coordinates or lists objects: a lower-case clause, so it
 * reads both after a colon and inside parentheses.
 */
export const NESTED_CANVAS_COORDINATES_NOTE =
	"an object inside a canvas object sits in that canvas's own document, its coordinates in that canvas's own space rather than the outer canvas's, and ids are unique across the whole file";

/**
 * The smallest zoom center_view and set_view take. The canvas shows a document
 * nested in a canvas object at less than this (its own size is 100% there), so a
 * view read from it may be one set_view cannot go back to
 */
export const MIN_VIEW_ZOOM = 0.1;

/**
 * The smallest width and height in px the tools give a shape's box, creating it
 * (`add_objects`) or resizing it (`resize_objects`). Below it a shape is drawn as a
 * line or not at all and can hardly be selected; a host offering a tool of its own
 * that sizes a box another way (by radii, say) derives its floor from this one.
 */
export const MIN_OBJECT_BOX_SIZE = 1;

/**
 * How many characters of document JSON `describe_canvas` hands back before it is
 * cut off. Declared here rather than where the truncation happens because the
 * tool's own description states the figure: one source keeps the two in step.
 * A drawing of some 50 objects already exceeds it.
 */
export const MAX_DESCRIBE_CHARS = 20_000;

/**
 * The same budget for the summary lists `list_objects` and `find_objects` return.
 * Equal to {@link MAX_DESCRIBE_CHARS} on purpose, so neither read path costs the
 * model more than the other at worst; a summary is roughly a tenth of the object
 * it stands for, so the same budget carries an order of magnitude more objects.
 */
export const MAX_SUMMARY_CHARS = 20_000;

/**
 * The longest edge (px) of the image capture_canvas hands to the AI. It travels
 * over IPC as base64 and then rides into the model's input, so it is held to
 * what the model reads without scaling it down itself: 2576px for Claude Opus
 * 4.7 and Sonnet 5 onward (Opus 4.6 and earlier scale past some 1568px).
 * Declared here because the tool's description states the figure
 */
export const MAX_CAPTURE_PIXEL_SIZE = 2576;

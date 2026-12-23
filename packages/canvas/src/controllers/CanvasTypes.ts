import type {
	CanvasDoc,
	NestedCanvasFit,
	RichText,
	ViewDoc,
} from "@jiscribe/doc";
import type {
	BoundingBox,
	FrameKeyPoints,
	Point,
	Rect,
	Transform,
} from "@jiscribe/geometry";

import type { MovePreview } from "../rendering/layers/content/MovePreview";
import type { ConnectorLabelBox } from "../rendering/objects/connector/geometry/label/connectorLabelLayout";
import type { Viewport } from "../rendering/Viewport";
import type { CanvasState } from "../states/canvas/CanvasState";
import type { ClipboardData } from "./commands/selection/ClipboardData";
import type { CanvasSelection } from "./selection/CanvasSelection";
import type { Stencil } from "./ui/objects/Stencil";
import type { ObjectBBoxEntry } from "./utils/extent/listObjectBBoxEntries";
import type { AllowedSelectionTransforms } from "./utils/readAllowedSelectionTransforms";
import type { ObjectState } from "../states/objects/base/ObjectState";
import type { ConnectorState } from "../states/objects/connector/ConnectorState";
import type { GroupState } from "../states/objects/primitives/group/GroupState";
import type { ResizedAxes } from "../states/registry/ObjectContentResizerRegistry";

// ---------------------------------------------------------------------------
// Save request types (stored in CanvasControllerState)
// ---------------------------------------------------------------------------

/**
 * A standing request for the host to save, as a version counter paired with the
 * nonce identifying that particular request.
 */
export type SaveRequest = {
	/** Incremented when a file save is required; watched by the single useEffect in Canvas.tsx */
	version: number;
	/**
	 * Regenerated on every `version` increment. Passed to onCommit and echoed back by the
	 * host, so the nonce tracker can identify fold-back saves (see useSyncExternalDoc).
	 * Empty string before the first save request.
	 */
	nonce: string;
};

// ---------------------------------------------------------------------------
// History coalescing types (stored in CanvasControllerState)
// ---------------------------------------------------------------------------

/**
 * Coalescing state for merging consecutive operations into a single undo entry.
 * recordHistoryIfNeeded owns `recorded`; each event handler owns `pending`.
 */
export type HistoryCoalesce = {
	/**
	 * Coalesce identifier of the previous commit. Set only by recordHistoryIfNeeded,
	 * reset by whatever swaps the document; read-only from handlers. null is a
	 * coalesce boundary.
	 */
	recorded: { key: string; time: number } | null;
	/**
	 * Coalesce key a handler sets when it wants the next commit merged into the previous
	 * entry; it encodes what counts as the same operation (e.g. `"move:<selectedId>"`).
	 * Consumed and reset to null by recordHistoryIfNeeded on commit.
	 */
	pending: string | null;
};

// ---------------------------------------------------------------------------
// KeyPoints cache types (stored in CanvasControllerState)
// ---------------------------------------------------------------------------

export type KeyPointsCacheEntry = {
	stateRef: ObjectState;
	keyPoints: FrameKeyPoints;
};

/** Object ID → keyPoints. Held in CanvasControllerState and updated by resolveSnapCandidates. */
export type KeyPointsCache = Record<string, KeyPointsCacheEntry>;

// ---------------------------------------------------------------------------
// Connector draft types (stored in CanvasControllerState)
// ---------------------------------------------------------------------------

/**
 * The connector a drag from a connection anchor is working on. The two modes are
 * exclusive and differ in where the connector lives: creation holds it here until
 * dragEnd commits it into `objects`, while a re-anchor rewrites the existing entity
 * in `objects` on every frame (like vertex editing) and only names it here.
 *
 * Creation always drags the target end, so only `"edit"` carries the side.
 */
export type ConnectorDraft =
	| {
			kind: "create";
			/** The connector being drawn; absent from `objects` and `rootIds` until dragEnd */
			connector: ConnectorState;
	  }
	| {
			kind: "edit";
			/** ID of the connector in `objects` whose endpoint the drag rewrites */
			connectorId: string;
			/**
			 * The end the drag moves; the other keeps its start-time anchor. Lets the UI
			 * show receiving anchors only on the fixed side.
			 */
			endpoint: "source" | "target";
	  };

// ---------------------------------------------------------------------------
// Snap types (controller-layer only)
// ---------------------------------------------------------------------------

export type SnapEdge =
	| "left"
	| "right"
	| "top"
	| "bottom"
	| "hCenter"
	| "vCenter"
	/** A single polyline / polygon vertex; its perpendicular range is that point */
	| "vertex";

/**
 * A snap candidate point.
 *
 * For an x candidate (left/right/hCenter/vertex) `coordinate` is the X coordinate and
 * perpendicularMin/Max are the object's top/bottom (a vertex's own Y for "vertex");
 * for a y candidate they swap.
 */
export type SnapCandidate = {
	objectId: string;
	coordinate: number;
	edge: SnapEdge;
	/** Perpendicular start of the guide line */
	perpendicularMin: number;
	/** Perpendicular end of the guide line */
	perpendicularMax: number;
};

export type SnapCandidates = {
	/** left/right/hCenter/vertex candidates, sorted ascending by coordinate */
	x: SnapCandidate[];
	/** top/bottom/vCenter/vertex candidates, sorted ascending by coordinate */
	y: SnapCandidate[];
};

export type SnapAxisFeedback = {
	/** Position of the guide line along the snapped axis */
	coordinate: number;
	/** Perpendicular start of the guide line (Y for an x-snap, X for a y-snap) */
	lineStart: number;
	/** Perpendicular end of the guide line */
	lineEnd: number;
	sourceObjectIds: string[];
};

export type SnapFeedback = {
	/** Vertical guide lines; more than one when left and right each match a candidate */
	x: SnapAxisFeedback[];
	/** Horizontal guide lines; more than one when top and bottom each match a candidate */
	y: SnapAxisFeedback[];
};

/**
 * Axis-lock feedback for Shift dragging, as guide lines spanning the whole viewport.
 * Normally only one of the two is set; origin snapping sets both to draw a crosshair.
 */
export type AxisLockFeedback = {
	/** X coordinate of the vertical guide line (SVG coordinates) */
	x?: number;
	/** Y coordinate of the horizontal guide line (SVG coordinates) */
	y?: number;
};

/**
 * What a history entry holds: the document half of the controller state, whole.
 * It is what undo / redo restore, and what the entry's CanvasDoc is built from.
 * Holding these references is safe because every state update path replaces
 * objects immutably; the committed map can never change under the snapshot.
 */
export type DocSnapshotSource = CanvasState;

/** A document as state, with what its content-sized boxes were measured under. */
export type MeasuredDocSource = {
	readonly source: DocSnapshotSource;
	/**
	 * `readTextMeasurementGeneration()` when the boxes of `source` were measured;
	 * one behind the current generation has them measured again before the
	 * document goes on the canvas (remeasureDocSourceIfStale).
	 */
	readonly textMeasurementGeneration: number;
};

/**
 * The canvas object being edited from inside: while it is set, the CanvasState
 * fields of the controller state are its nested document's, and everything that
 * edits `objects` works on that document unchanged. The one edit from inside that
 * reaches `outer` is a drop into another canvas object (dropSelectionIntoFrame),
 * committed together with the nested document it took the shapes from; besides
 * it, only an external sync or a history restore replaces `outer`.
 */
export type EnteredCanvas = {
	/** Id of the canvas object, an object of `outer` and never of `objects`. */
	readonly frameId: string;
	/**
	 * The outer document as committed when the person came in (or as last synced or
	 * restored). Its frame object carries the nested document of that moment, not
	 * the edits made inside since: the whole file is the present history entry
	 * (resolveDocSnapshot).
	 */
	readonly outer: DocSnapshotSource;
	/** `readTextMeasurementGeneration()` when the boxes of `outer` were measured. */
	readonly outerTextMeasurementGeneration: number;
	/**
	 * How the frame drew its document when the person came in, which following a
	 * drop into it is before the drop; `scale` is above 0. Kept whatever is edited
	 * inside, and taken again only when the frame's rect changes in `outer`
	 * (replaceEnteredCanvasOuter).
	 */
	readonly fit: NestedCanvasFit;
	/**
	 * The box the frame showed at that moment, in the nested document's space
	 * (calcPaddedContentBox): what `fit` was taken from, together with the
	 * frame's rect. Null for a document with nothing to measure.
	 */
	readonly contentBox: Rect | null;
};

/** A change of the document being edited, asked for by a transition (`CanvasControllerState.pendingScopeChange`). */
export type CanvasScopeChange =
	| {
			kind: "enter";
			/** Id of the canvas object to enter; one that cannot be entered leaves the person where they are (enterCanvas) */
			frameId: string;
	  }
	| { kind: "leave" }
	| {
			/** From inside one canvas object into another (switchCanvas) */
			kind: "switch";
			/** Id of the canvas object to go into, an object of the outer document committed by the transition that asks */
			frameId: string;
			/** How its document is drawn from then on (`EnteredCanvas.fit`): as it was before that transition, so nothing moves on screen */
			fit: NestedCanvasFit;
			/** What `fit` was taken from (`EnteredCanvas.contentBox`) */
			contentBox: Rect | null;
			/** What is selected there, in this order: no connector beside anything else, no descendant of another */
			selectedIds: readonly string[];
	  };

/**
 * A canvas object a drag inside another one may drop into (collectDropFrames).
 */
export type DropFrame = {
	/** Id of the canvas object, an object of `EnteredCanvas.outer`. */
	readonly frameId: string;
	/** Its rect, in the space of the document being edited. */
	readonly bounds: BoundingBox;
};

/** Where a history entry was committed when that was inside a canvas object. */
export type DocSnapshotScope = {
	/** Id of the canvas object the entry was committed in, an object of `outerSource`. */
	readonly frameId: string;
	/**
	 * The outer document of that moment, shared by reference with the entries of
	 * the same stay; the entry of a drop into another canvas object, which ends
	 * the stay, holds one of its own, with what was dropped in it. Its frame object
	 * lacks the entry's own nested document, so the outer document the entry stands
	 * for is read with projectSnapshotOutside.
	 */
	readonly outerSource: DocSnapshotSource;
	/** `readTextMeasurementGeneration()` when the boxes of `outerSource` were measured. */
	readonly outerTextMeasurementGeneration: number;
};

/**
 * A history entry: the committed state it restores, plus its CanvasDoc as a
 * cache held by the present entry only.
 *
 * Every entry stands for the whole file. One committed inside a canvas object
 * holds that object's nested document as `source` and the outer document in
 * `scope`, so `source` is not to be read as "the document": resolveDocSnapshot
 * answers the whole file, and projectSnapshotToScope the documents a person
 * outside or inside a canvas would see.
 *
 * Undo / redo restore the states held here as they are, so every object the
 * swap does not change keeps its identity and the per-object caches downstream
 * (memoized renders, connector routes, text layout) still hold. Rebuilding the Doc tree
 * (`canvasToDoc`) is O(N) over all objects, so `doc` is only built when
 * something reads the present entry as a Doc (`resolveDocSnapshot`: the save,
 * the external-sync comparison), and an entry leaving `present` is replaced by
 * one without it (`dropDocCache`) so past and future hold state only (an entry
 * read from outside its scope aside: projectSnapshotOutside).
 *
 * Invariants: neither ObjectState contents nor a resolved Doc may ever be
 * mutated in place — mappers share inner arrays (e.g. Poly `points`) by
 * reference between the two representations, and restoring hands `source`
 * back to the live state. `source` is also the entry's identity: dropping the
 * cache yields a new object around the same `source`, so whatever pins an
 * entry (a history mark) pins its `source`.
 */
export type DocSnapshot = {
	/**
	 * The committed state the entry restores, shared with that state, never
	 * copied: the whole document when `scope` is null, the nested one otherwise.
	 */
	readonly source: DocSnapshotSource;
	/** The canvas object the entry was committed in; null for the outer document. */
	readonly scope: DocSnapshotScope | null;
	/**
	 * `readTextMeasurementGeneration()` when the entry was created. A restore
	 * under a later generation re-measures the content-sized boxes of `source`,
	 * which were measured against the faces loaded back then.
	 */
	readonly textMeasurementGeneration: number;
	/**
	 * The document the entry was adopted from, held verbatim for the entry's
	 * whole life, so undoing back to it saves the host's own bytes rather than
	 * their normalized rebuild. Set on the entries the host's doc created (the
	 * initial one, SYNC_EXTERNAL, LOAD_DOCUMENT); null on every committed one.
	 */
	readonly openedDoc: CanvasDoc | null;
	/** The Doc of the whole file, memoized on first resolve; null until then, on every past or future entry, and while `openedDoc` answers instead. */
	doc: CanvasDoc | null;
};

/**
 * State of the history stack (see {@link DocSnapshot}). `source` of the
 * present entry is the state last committed or restored, not necessarily the
 * live one: a pass that is no commit (a re-measure after fonts load) moves the
 * live objects on without touching it.
 */
export type HistoryState = {
	past: DocSnapshot[];
	present: DocSnapshot;
	future: DocSnapshot[];
};

/**
 * dragStart cache for deriving multi-select resize bounds without re-collecting every leaf
 * vertex per frame (#215). Built by TransformControlHandler.
 */
export type MultiSelectResizeBoundsCache = {
	/**
	 * Combined extents of affine-exact leaf points (polys and axis-aligned frames) in the start
	 * group's rotation-aligned local space, as offsets from the start group center.
	 * null when the selection has no such points.
	 */
	affineLocalExtents: {
		minX: number;
		maxX: number;
		minY: number;
		maxY: number;
	} | null;
	/**
	 * Leaf objects whose world points must be re-collected every frame because their transform
	 * is not an exact affine map of the group resize (connectors and obliquely rotated frames).
	 */
	nonAffineLeafIds: string[];
};

/**
 * What a dragStart carries over from the last one rather than recomputing.
 *
 * Pure speed-up, kept outside the snapshot because it outlives any single drag:
 * dropping either half costs the next dragStart a recomputation, never
 * correctness, which is why resetUiState may clear them wholesale.
 */
export type DragStartCaches = {
	/**
	 * Persistent across gestures; resolveSnapCandidates (run on every
	 * dragStart) recomputes only the objects that changed, found by reference
	 * comparison against `stateRef`.
	 */
	keyPoints: KeyPointsCache;
	/**
	 * Recomputed only by a resolveSnapCandidates call where `keyPoints` changed.
	 * null means not yet computed, so the next call always computes it.
	 */
	snapCandidates: SnapCandidates | null;
};

/**
 * Data pre-computed for the duration of a drag. Created on dragStart and cleared on dragEnd.
 */
export type DragStartSnapshot = {
	objects: Record<string, ObjectState>;
	/** Slice of object ID → FrameKeyPoints; also includes multiSelectGroup.id */
	keyPoints: Record<string, FrameKeyPoints>;
	/**
	 * Object ID → root-level bounding box, derived from keyPoints once at dragStart so the
	 * marquee hot path never recomputes bboxes per frame. Groups hold the union of their
	 * children; connectors and objects without a valid extent are absent.
	 */
	bboxes: Record<string, BoundingBox>;
	/**
	 * The same boxes as `bboxes`, as an array for the scans that run on every drag event;
	 * always `listObjectBBoxEntries(bboxes)`, so whatever replaces one replaces both.
	 */
	bboxEntries: readonly ObjectBBoxEntry[];
	/** Candidates over all objects; exclusions are passed to findSnap separately */
	snapCandidates: SnapCandidates;
	selectedIds: readonly string[];
	/** Selected objects plus all descendants; the exclusion set for findSnap / buildSnapFeedback */
	selectedIdsWithDescendants: ReadonlySet<string>;
	/**
	 * Whether the selection may be turned and flipped (readAllowedSelectionTransforms), read
	 * once here since a drag cannot change it; the transform drag reads it per frame.
	 */
	allowedSelectionTransforms: AllowedSelectionTransforms;
	/** null when there is no multi-selection */
	multiSelectGroup: GroupState | null;
	/** Reference point for grab scrolling */
	viewport: Viewport;
	/** Set by TransformControlHandler on dragStart of a resize anchor (#215) */
	multiSelectResizeBoundsCache?: MultiSelectResizeBoundsCache | null;
	/**
	 * `selectionPolyRotation` as it stood at dragStart, set by
	 * TransformControlHandler on dragStart of the rotation anchor; absent means
	 * the frame started unturned
	 */
	selectionPolyRotation?: CanvasControllerState["selectionPolyRotation"];
};

/** Modal surfaces the canvas owns. Only one can be open at a time. */
export type CanvasModalKind = "export" | "shortcutHelp";

/**
 * A rectangle a drag spans, in SVG coordinates: where it started and where the
 * pointer is now. Not normalized — `end` may lie left of or above `start`.
 */
export type DragRect = {
	startX: number;
	startY: number;
	endX: number;
	endY: number;
};

/**
 * What a drag is doing, with whatever only that kind of drag holds. What each
 * kind means is written once, on {@link DragKind}. handleGesture opens every
 * drag as `"inert"`; the handler the drag reaches names it in its own dragStart
 * ({@link claimDrag}).
 */
export type CanvasDragDetail =
	| { kind: "inert" }
	| { kind: "pan" }
	| { kind: "menu" }
	| {
			kind: "move";
			/**
			 * What the object drag handler translated this frame, set on every frame.
			 * It goes when the drag does, so the frame that commits the drop is drawn
			 * from the state alone.
			 */
			movePreview?: MovePreview;
			/**
			 * The root order and selection as they stood before an Alt drag
			 * copied the selection (duplicateSelectionOnAltDrag), held by
			 * reference. A release that has not moved the copies puts these
			 * back, with the objects of `objectsBeforeDrag`, and commits nothing
			 * (discardUnmovedAltDragCopies); one over another canvas object puts
			 * back the root order and those objects, and commits the copies into
			 * that one (dropSelectionIntoFrame). Absent on a move drag that copied
			 * nothing. Written and read by the drag handler alone, not for a host
			 * to read.
			 */
			stateBeforeCopies?: Pick<
				CanvasControllerState,
				"rootIds" | "selection" | "multiSelectGroup"
			>;
			/**
			 * The canvas objects around the one being edited that this drag may drop
			 * into, topmost first, collected once at dragStart (collectDropFrames).
			 * Absent outside a canvas object.
			 */
			dropFrames?: readonly DropFrame[];
			/**
			 * The one of `dropFrames` the pointer is over now, for the outline that
			 * marks it (DropFrameOutline); the release judges it again from its own
			 * point. Absent while the drag would drop into none.
			 */
			dropFrameId?: string;
	  }
	| {
			kind: "transform";
			/**
			 * What a resize writes. Absent on the rotation knob, so its presence alone
			 * says a handle is resizing.
			 */
			resize?: TransformDragResize;
			/**
			 * Set when the resize's dragStart dropped `autoHeight` from a shape it
			 * can change the height of (dropAutoHeightOnResize). That is an edit of
			 * its own, so the release commits even when the frame ends where it
			 * started. Absent on the rotation knob and on a resize that dropped nothing.
			 */
			autoHeightDropped?: true;
	  }
	| {
			kind: "marquee";
			rect: DragRect;
			/**
			 * Previous frame's marquee hit set. An identical hit set this frame skips
			 * group folding and multiSelectGroup rebuilding (#219).
			 */
			hitIds: string[];
			/**
			 * Selection the marquee started from, kept only when an additive modifier
			 * was held at dragStart; every frame selects these plus the current hit
			 * set. Empty for a plain marquee, which replaces the selection.
			 */
			baseIds: readonly string[];
	  }
	| {
			kind: "draw";
			/** The bounds the shape takes, `end` already snapped */
			rect: DragRect;
	  }
	| { kind: "connector"; draft: ConnectorDraft }
	| {
			kind: "stencil";
			preset: Stencil;
			/** SVG coordinates, snapped */
			ghostPosition: Point;
			/** Cached at dragStart */
			objectDimensions: { halfWidth: number; halfHeight: number };
	  }
	| {
			kind: "vertex";
			/**
			 * `"pullHandles"` while an Alt-drag on a vertex pulls a pair of curve
			 * handles out of it (decided at dragStart, held to the end); absent
			 * while a vertex is moved or inserted, or a handle's knob is dragged
			 */
			vertexMode?: "pullHandles";
	  }
	| {
			kind: "label";
			/** The dragged label's box size, measured at dragStart (resolveConnectorLabelBox) */
			labelBox: ConnectorLabelBox;
	  }
	| { kind: "segment" }
	| { kind: "selectionControl" };

/**
 * What a drag is doing, as `interaction.getStatus().drag` reports it and as
 * `drag.kind` holds it:
 * - `"inert"`: no handler took the drag up; it holds the pointer until release and changes nothing; a cancelled marquee drag also drops to inert (CANCEL_DRAG)
 * - `"pan"`: moving the view (middle or right button, or one finger on the background)
 * - `"menu"`: working a control of a menu or sidebar, such as an ObjectMenu slider; leaves an open text edit open
 * - `"move"`: moving objects — a shape, a group or a multi-selection
 * - `"transform"`: resizing or rotating through a transform handle
 * - `"marquee"`: area selection over the background
 * - `"draw"`: drawing the shape `mode` is armed with; `mode` stays `"draw"` until dragEnd
 * - `"connector"`: pulling a connector out of a connection anchor, or re-anchoring one end
 * - `"stencil"`: dragging a preset off the StencilLibrary; the shape is added on dragEnd
 * - `"vertex"`: moving or inserting a vertex of a polyline, polygon or connector, or pulling out or dragging a polygon's or polyline's curve handle
 * - `"label"`: moving a connector's label along its line
 * - `"segment"`: moving or sliding a connector segment
 * - `"selectionControl"`: working a control a type contributes for its own selection (selectionControls)
 */
export type DragKind = CanvasDragDetail["kind"];

/**
 * The drag in progress. handleGesture owns the lifecycle — one is opened on every
 * dragStart and dropped on every dragEnd — so a non-null `drag` is exactly "a
 * drag is under way" no matter which handler runs, and everything here goes with
 * it.
 *
 * Not in the type: a drag on canvas content (any kind but `"inert"`, `"pan"` and
 * `"menu"`) never coexists with `mode.kind === "textEdit"`. The handlers that
 * take canvas content commit the edit first, at dragStart into `startSnapshot`
 * as well; which handlers, and at which event, is listed on
 * commitTextEditIntoDragSnapshot.
 */
export type CanvasDrag = CanvasDragDetail & {
	/** Data frozen at dragStart, and the reference the whole drag is measured from */
	startSnapshot: DragStartSnapshot;
	/**
	 * `objects` as the state held it when handleGesture opened the drag, by
	 * reference, and never rewritten while the drag lasts; `startSnapshot.objects`
	 * starts as the same record but takes what the dragStart handlers write (an
	 * open text edit's commit, an Alt drag's copies). A transition that leaves
	 * the state on this record has put back whatever the drag wrote
	 * (groupStructureSettleStep).
	 */
	objectsBeforeDrag: Record<string, ObjectState>;
	/** Non-null only while snapping. Drawn by SnapGuides */
	snapFeedback: SnapFeedback | null;
	/** Non-null only while axis-locked. Drawn by AxisLockGuide */
	axisLockFeedback: AxisLockFeedback | null;
	/** Whether dragging near a canvas edge scrolls the viewport; false until a handler claims the drag for content */
	edgeScrollEnabled: boolean;
};

/**
 * The open text-editing session's draft. What is being edited is `selection`,
 * not named here (see {@link CanvasMode}).
 */
export type TextEditDraft = {
	/**
	 * The draft body, styling included; a slot holding rows is joined with
	 * "\n" while editing. Every keystroke advances it with the same
	 * carry-over the editor predicts with (remapRichText), and the editor is
	 * handed this value back, so what it draws, what the draft holds and
	 * what the commit writes never diverge.
	 */
	text: RichText;
	/**
	 * What the editor currently has selected, in UTF-16 offsets of `text`.
	 * Reported by the editor on every caret and selection change, and read
	 * by the styling that applies to a stretch of the text rather than to the
	 * whole slot (readOpenTextEditForStyle). Collapsed (start === end) for
	 * a plain caret, and absent until the editor has reported once.
	 */
	selection?: { start: number; end: number };
	/**
	 * Fields of the edited slot the commit writes alongside the text: each key
	 * replaces what the slot holds under it (applySlotFieldsAlongsideText).
	 * `text` is never one of them, which the type refuses; a field to leave
	 * alone is left out rather than set to undefined, which the merge would
	 * write as it is.
	 * Written only by a commit leaving the slot non-empty, changed or not; an
	 * empty commit and a cancel drop them, so nothing of them reaches the slot
	 * before then. Drawn meanwhile: the draft-grafted objects carry them
	 * (graftTextEditDraft). A connector's label being created carries its
	 * placement here (createLabelPlacementSlotFields). Absent = the commit
	 * writes the text alone.
	 */
	slotFieldsAlongsideText?: Readonly<
		Record<string, NonNullable<unknown> | null>
	> & { readonly text?: never };
};

/**
 * What the canvas is in the middle of across drags: one of these at a time,
 * so a text edit and an armed drawing tool cannot both be up.
 *
 * `"textEdit"` holds the open session's draft. Read it through readOpenTextEdit,
 * which pairs the draft with its owner again. Two invariants every writer
 * keeps:
 * - `selection.objectIds` holds exactly one id, the owner's
 * - that object holds text (a connector holds its label's slot) and
 *   `selection.part` is one collapsed textSlot range naming the slot being
 *   edited, whatever the type's text shape (a one-body type's slot is its
 *   `body`); nothing else there, no pick or a pick of another kind included,
 *   keeps the session alive. The pick lives with the session even where the
 *   slot is no part to pick (a connector label still empty, reconcileSelection)
 *
 * And one duty: a writer that moves `selection.objectIds` while a session is
 * open runs commitTextEditIfNeeded first (SET_SELECTION, the press handlers).
 * The reducer's reconcileSelection only catches an owner that is gone or
 * cannot hold the session; a draft left over a move to another text-holding
 * object is indistinguishable from one started there, and commits into it.
 *
 * `"draw"` is the drawing tool armed from the StencilLibrary; the drag that
 * draws with it is the `"draw"` drag, the same activity's second phase. It outlasts
 * pans, wheel, pinch, context menus and menu drags, and is left on, e.g., a
 * draw's dragEnd, a canvas click with a tool that does not draw vertex by
 * vertex, a path finishing (finishPathDraw), Escape, or a text edit opening,
 * which replaces it. `path`, when present, holds the vertices of a polyline or
 * polygon placed one at a time ({@link DrawPath}), opened by a canvas click
 * with a tool that does; whatever replaces the mode drops it, and with it
 * `CanvasControllerState.pathPreview`.
 */
export type CanvasMode =
	| { kind: "normal" }
	| { kind: "textEdit"; draft: TextEditDraft }
	| { kind: "draw"; preset: Stencil; path?: DrawPath };

/**
 * The vertices of a polyline or polygon being placed one at a time, held on the
 * `"draw"` {@link CanvasMode}. A new object only when a vertex is added or
 * removed, so what keys on the reference of `state.mode` is not recomputed
 * while the pointer moves; what moves with the pointer is {@link PathPreview}.
 */
export type DrawPath = {
	/** The vertices placed, in placement order, in SVG coordinates; never empty */
	points: Point[];
	/**
	 * Candidates over every object, computed once when the first vertex was
	 * placed and used for every vertex after it (resolveSnapCandidates)
	 */
	snapCandidates: SnapCandidates;
};

/**
 * Where the rubber band from the last vertex of {@link DrawPath} ends, as the
 * pointer last left it, with the guides that point was resolved against.
 * Transient like {@link CanvasDrag}: no part of the document or of history.
 */
export type PathPreview = {
	/** SVG coordinates, after the axis lock, the snap and the pull onto the first vertex */
	point: Point;
	/** Non-null only while `point` is snapped; the same shape as `CanvasDrag.snapFeedback` */
	snapFeedback: SnapFeedback | null;
	/** Non-null only while `point` is axis-locked; the same shape as `CanvasDrag.axisLockFeedback` */
	axisLockFeedback: AxisLockFeedback | null;
	/** Whether a press at `point` would close the path on its first vertex */
	isClosing: boolean;
};

/**
 * A transform-handle resize, stated in the frame whose handle is dragged; each
 * object the drag scales reads it in its own frame (calcObjectResizedAxes).
 */
export type TransformDragResize = {
	/** The axes the handle writes and the edges it holds, in `frame`'s terms */
	readonly axes: ResizedAxes;
	/** Rotation (degrees) and flips of the dragged frame at dragStart: the selected object's own, or the multi-select group's */
	readonly frame: Transform;
};

/**
 * The host-controllable part of the viewport (pan + zoom). Width/height are
 * excluded: they are container-measured, not host-set.
 */
export type Camera = Pick<Viewport, "minX" | "minY" | "zoom">;

/**
 * How far the canvas may be scrolled, set once at mount through
 * `initialConfig.scrollBounds`.
 *
 * Passing this answers for the whole surface: it outranks the loaded document's
 * own `view.scroll` declaration, and the document's `view.padding` plays no part
 * in the wall it puts up. Omit it to let each document decide (see
 * `resolveScrollWallPadding`).
 *
 * The limit applies to the deliberate view scrolls only — the wheel and the grab
 * pan. Zooming stays unrestricted (zooming out past the range still shows the
 * empty area around it), and so does every other way the view moves; a view left
 * outside the range that way scrolls back at its own pace rather than snapping.
 */
export type ScrollBoundsConfig = {
	/**
	 * `"infinite"` (the default when the whole setting is omitted) leaves the
	 * canvas unbounded; `"content"` limits panning to the extent of the objects
	 * currently in the doc, so an empty doc is unbounded either way.
	 */
	mode: "infinite" | "content";
	/**
	 * Margin in world units kept outside the content extent (default `100`, four
	 * cells of the default grid). Ignored when `mode` is `"infinite"`. `0` puts
	 * the wall exactly on the outermost object's edge, which leaves that object
	 * flush against the window edge.
	 */
	padding?: number;
};

/** State of the shape library sidebar; see CanvasControllerState.stencilLibraryPanel. */
export type StencilLibraryPanelState = {
	/**
	 * Whether the panel is open within the expanded chrome: it is drawn only
	 * while `CanvasControllerState.isChromeExpanded` is also true, and kept as it
	 * is while collapsed. Written by the `toggleStencilLibrary` /
	 * `toggleSidebars` commands and the panel's own close button.
	 */
	isOpen: boolean;
	/**
	 * Ids of the collapsed sections; every section not listed is expanded, so the
	 * empty array is "all open". Survives closing and reopening the panel, and is
	 * shared with the Other shapes popover, whose section headers write it too.
	 */
	collapsedSectionIds: string[];
};

/** State of the properties sidebar; see CanvasControllerState.propertyPanel. */
export type PropertyPanelState = {
	/**
	 * Whether the panel is open within the expanded chrome: it is drawn only
	 * while `CanvasControllerState.isChromeExpanded` is also true, and kept as it
	 * is while collapsed. Written by the `togglePropertyPanel` (the toolbar
	 * toggle and the panel's own close button) / `toggleSidebars` commands.
	 */
	isOpen: boolean;
	/**
	 * Ids of the collapsed sections; every section not listed is expanded, so the
	 * empty array is "all open". Survives closing and reopening the panel.
	 */
	collapsedSectionIds: string[];
};

/** Ids of the panels a sidebar can show. */
export type SidebarPanelId = "stencilLibrary" | "properties";

/**
 * One edge of the canvas. Today each shows a single panel: `"stencilLibrary"`
 * on the left, `"properties"` on the right.
 */
export type SidebarSideState = {
	/**
	 * Whether that edge shows its panel while the chrome is expanded (see
	 * `CanvasSidebarsState.isExpanded`). Kept while collapsed, so expanding
	 * again brings back the panels the user left open. Defaults to false.
	 */
	isOpen: boolean;
};

/** State a panel keeps across being shown and hidden. */
export type SidebarPanelState = {
	/**
	 * Ids of the collapsed sections; every section not listed is expanded, so the
	 * empty array (the default) is "all open".
	 */
	collapsedSectionIds: string[];
};

/**
 * The chrome's form and both sidebars, as the canvas reports them and a host
 * persists them (see `CanvasConfig.sidebars`).
 */
export type CanvasSidebarsState = {
	/**
	 * Which form the chrome is in. Expanded: the full-width top bar and the
	 * edges whose `isOpen` is true. Collapsed: the top bar's two corner pills,
	 * the stencil bar and the floating ObjectMenu, and no sidebar whatever
	 * the edges say. Moved only by the switch for both sidebars
	 * (`sidebarsToggle`), and by a per-edge toggle pressed while collapsed.
	 */
	isExpanded: boolean;
	/** The left edge, which shows the `"stencilLibrary"` panel. */
	left: SidebarSideState;
	/** The right edge, which shows the `"properties"` panel. */
	right: SidebarSideState;
	/** Every panel's own state, held whether or not its edge is open. */
	panels: Record<SidebarPanelId, SidebarPanelState>;
};

/**
 * What a host restores through `CanvasConfig.sidebars`: every key optional, a
 * missing one takes the default.
 */
export type CanvasInitialSidebars = {
	/**
	 * The chrome's form (see `CanvasSidebarsState.isExpanded`); omitted, it
	 * starts collapsed, so an edge restored open shows only once the user
	 * expands.
	 */
	isExpanded?: boolean;
	/** The left edge; omitted, it starts closed. */
	left?: SidebarSideState;
	/** The right edge; omitted, it starts closed. */
	right?: SidebarSideState;
	/** Panel state by id; a panel left out starts with every section expanded. */
	panels?: Partial<Record<SidebarPanelId, SidebarPanelState>>;
};

/**
 * Canvas state extended with undo/redo history for the controller layer.
 *
 * Pure state only: the per-canvas registry bundle is a dependency rather than data, so it is
 * passed to the reducer/handler/command tree as an explicit `registries` argument (#165).
 */
export type CanvasControllerState = CanvasState & {
	/**
	 * Where the canvas is looked at from: width/height as useContainerResize
	 * measures the container, pan/zoom as the host and the view gestures move it.
	 */
	viewport: Viewport;

	history: HistoryState;

	/**
	 * The canvas object whose nested document is being edited (see
	 * {@link EnteredCanvas}); null while the file's own document is. Not part of
	 * resetUiState: a document swapped in decides for itself whether the person
	 * stays inside. Not persisted and not part of any history entry, though an
	 * entry records where it was committed ({@link DocSnapshotScope}).
	 */
	enteredCanvas: EnteredCanvas | null;

	/**
	 * What a command or a gesture handler asks for instead of swapping the
	 * document itself. The reducer settles and records the transition against the
	 * document it ran on, then carries the request out and clears it in the same
	 * pass (applyPendingScopeChange), so no state it returns holds one.
	 */
	pendingScopeChange: CanvasScopeChange | null;

	/**
	 * What the canvas is pointed at: the objects picked, and the parts picked one
	 * level below them (see {@link CanvasSelection}).
	 */
	selection: CanvasSelection;

	/** What the canvas is in the middle of across drags (see {@link CanvasMode}) */
	mode: CanvasMode;

	/** The drag in progress, null when no pointer drag is under way (see {@link CanvasDrag}) */
	drag: CanvasDrag | null;

	/**
	 * The rubber band of the path `mode` holds, kept out of `mode` because it
	 * changes every frame (see {@link DrawPath}). Meaningful only while
	 * `mode.path` is present, and set back to null by every writer that
	 * replaces `mode` (resetUiState and clearAllSelection among them); null
	 * whenever there is no rubber band to draw. Not part of CanvasDoc, carries
	 * no history.
	 */
	pathPreview: PathPreview | null;

	/**
	 * Whether the view is still coasting from a released pan (inertial scrolling).
	 * Deliberately not folded into `drag`: no pointer is down and no drag is
	 * open, so the two would stop being set as a pair. handleGesture owns the
	 * lifecycle — up on every fling frame, down on the recognizer's
	 * inertialScrollEnd.
	 */
	inertialScrolling: boolean;

	/**
	 * What the next dragStart reuses instead of recomputing. Not part of CanvasDoc
	 * and not subject to history management.
	 */
	dragStartCaches: DragStartCaches;

	/**
	 * How far the view may be scrolled, applied by `limitViewScroll` at the end of
	 * every gesture (nothing else limits the view). Always present: only the host
	 * half is fixed at mount, while the document half moves with whatever document
	 * is loaded, so there is no point at which "no wall" can be settled for good.
	 */
	scrollLimit: {
		/**
		 * The host's mount-time setting, or null when it left the wall to the
		 * document. Kept because the wall is re-resolved from it on every scroll.
		 */
		hostConfig: ScrollBoundsConfig | null;
		/**
		 * The rect the view is kept inside, measured from `measuredFrom` /
		 * `measuredView` / `measuredOuter`; null until a scroll has met a wall.
		 * That there is none (none declared, or nothing in the doc to bound it to)
		 * is not kept.
		 */
		rect: BoundingBox | null;
		/**
		 * The object map `rect` was measured from — a different reference means it
		 * is stale. Measuring walks every object, so it is redone lazily, on the
		 * first scroll after the objects change rather than on the change itself.
		 * null before the first measurement, which is what makes the first scroll
		 * measure no matter what the other cache key says.
		 */
		measuredFrom: Record<string, ObjectState> | null;
		/**
		 * The `view` `rect` was measured under, the second part of the cache key:
		 * loading another document moves the wall even when its padding happens to
		 * match, and `undefined` is a value here (a doc declaring no view) rather
		 * than a "not measured" marker — `measuredFrom` carries that.
		 */
		measuredView: ViewDoc | undefined;
		/**
		 * The document around the canvas object the person was inside of when `rect`
		 * was measured (`EnteredCanvas.outer`), the third part of the cache key: the
		 * wall is that document's, and it can be replaced while the objects being
		 * edited stay. Null when measured outside.
		 */
		measuredOuter: DocSnapshotSource | null;
	};

	/**
	 * Advanced by the writer that confirms an edit of the document (commitEdit).
	 * Internal signal read exclusively by recordHistoryIfNeeded.
	 */
	commitVersion: number;

	/**
	 * Standing request for the host to save. Both halves are written as a pair, by
	 * recordHistoryIfNeeded on normal commits and by Undo/Redo.
	 */
	saveRequest: SaveRequest;

	/** Transient signal for merging consecutive nudges into one undo; not part of CanvasDoc */
	historyCoalesce: HistoryCoalesce;

	/** Client coordinates; null when no context menu should be displayed */
	contextMenuPosition: { clientX: number; clientY: number } | null;

	/**
	 * Modal currently open; null when none is. Deliberately left out of UiStateReset:
	 * undo/redo and external sync must not close an open modal (the behaviour the
	 * component-local open state had).
	 */
	activeModal: CanvasModalKind | null;

	/** null means all ObjectMenu sections are collapsed */
	objectMenuOpenId: string | null;

	/**
	 * StencilLibrary category whose toolbar flyout is open; only one at a time, null when
	 * none. Cleared alongside objectMenuOpenId by the selection/press handlers, commands and
	 * resetUiState, and by Escape — there is no central clear in handleGesture.
	 */
	stencilLibraryOpenCategory: string | null;

	/**
	 * Whether the stencil bar's "Other shapes" popover is open. Closed
	 * together with stencilLibraryOpenCategory through closeStencilPopups,
	 * except where a press keeps it open (one on the Other shapes button,
	 * OtherShapesToggleHandler; one inside the popover,
	 * StencilLibraryPanelHandler) and where it closes alone (a press on the
	 * ObjectMenu; Escape, CLOSE_OTHER_SHAPES_POPOVER, which leaves the selection
	 * as it is). Opening either picker closes the other.
	 */
	isOtherShapesPopoverOpen: boolean;

	/**
	 * Id of the command a press from any entry left pending while its busy
	 * indicator is painted (`Command.busyLabel`; handleCommand,
	 * useRunPendingCommand). Set only between that press and the
	 * RUN_PENDING_COMMAND it leads to; resetUiState drops it, which cancels the
	 * run. Not part of CanvasDoc, carries no history. A command without a
	 * `busyLabel` runs regardless of it.
	 */
	pendingBusyCommandId: string | null;

	/**
	 * Which form the chrome is in (`CanvasSidebarsState.isExpanded`, as a host
	 * sees it): true for the full-width top bar with the open sidebars beside
	 * the viewport, false for the top bar's corner pills, the stencil bar
	 * and the floating ObjectMenu. Everything that differs between the two
	 * forms reads this alone; a sidebar is drawn while this and its own `isOpen`
	 * are both true (see `isStencilLibraryPanelShown` /
	 * `isPropertyPanelShown`). Editor chrome on the same terms as the panels.
	 * Written only by the `toggleSidebars` command, and by
	 * `toggleStencilLibrary` / `togglePropertyPanel` pressed while collapsed.
	 */
	isChromeExpanded: boolean;

	/**
	 * Who put the canvas into preview, the view-only state where a press pans and
	 * nothing else is edited or selected (see `isPreviewing`): `"host"` for the
	 * `viewOnly` prop, which no control on the canvas can leave; `"toggle"` for
	 * the `togglePreview` command; null while editing. Neither entering nor
	 * leaving touches `isChromeExpanded` or the panels, so the chrome comes back
	 * in the form it was left in. Not persisted and not part of resetUiState: a
	 * doc swap leaves it as it is.
	 */
	previewOwner: "host" | "toggle" | null;

	/**
	 * Whether Space is held for a pan while the canvas has focus (usePanKeyHold):
	 * a mouse or pen primary-button drag then pans wherever it starts, and the
	 * press does nothing else (see `isPanKeyPan`). An open path shows no rubber
	 * band (`pathPreview`) meanwhile. Raised only while no drag is
	 * open and no modal is up (SET_PAN_KEY_HELD). Not persisted and not part of
	 * resetUiState, on the same terms as `previewOwner`.
	 */
	isPanKeyHeld: boolean;

	/**
	 * Whether a pointer press the gesture recognizer took is held on the canvas,
	 * before and after it opens a drag, one on a native-pointer element (a menu
	 * slider) included. handleGesture raises it on the press's
	 * `pressed` gesture and lowers it on the gesture that ends the press (see
	 * PRESS_END_TYPES there). Also lowered, on the terms `drag` is, by resetUiState (a doc swap,
	 * which drops the press without firing) and by entering or leaving preview;
	 * so an undo or redo restored mid-press reads false before the button is let
	 * go. Like `drag` it is refreshed by a render: on a heavy document a key
	 * handled within the frame of the pointerdown can still read false. The
	 * keyboard shortcuts refuse the commands a drag refuses while it is true. Not
	 * part of CanvasDoc, carries no history.
	 */
	isPressHeld: boolean;

	/**
	 * The shape library sidebar (StencilLibraryPanel). Editor chrome rather than
	 * part of the document: canvas presses, Escape, selection changes and a doc
	 * swap (resetUiState / restoreHistorySnapshot) all leave it as it is. Written
	 * only by the `toggleStencilLibrary` / `toggleSidebars` commands and
	 * StencilLibraryPanelHandler.
	 */
	stencilLibraryPanel: StencilLibraryPanelState;

	/**
	 * The properties sidebar (PropertyPanel), on the opposite edge from the shape
	 * library. Editor chrome on the same terms: canvas presses, Escape, selection
	 * changes and a doc swap (resetUiState / restoreHistorySnapshot) all leave it
	 * as it is. Written only by the `togglePropertyPanel` / `toggleSidebars`
	 * commands.
	 */
	propertyPanel: PropertyPanelState;

	/**
	 * Group state covering a multi-selection: while non-null every object in selection.objectIds is
	 * treated as its child. null when the selection is not grouped.
	 */
	multiSelectGroup: GroupState | null;

	/**
	 * The angle the frame of a sole selected polygon or polyline is drawn at
	 * (readPolyFrame), which the shape itself does not store: written by its
	 * rotation knob, so the frame and the knob stay where the drag left them.
	 * null for an unturned frame. Dropped once the selection is no longer that
	 * shape alone (reconcileSelection) and with the rest of the UI state
	 * (resetUiState); kept through edits of the shape's vertices, whose frame is
	 * taken again at this angle. Never saved or recorded in history.
	 */
	selectionPolyRotation: {
		/** The polygon or polyline the angle belongs to, the sole selected object */
		objectId: string;
		/** Degrees, in (0, 360): 0 is written as null instead */
		rotation: number;
	} | null;

	/**
	 * Set synchronously by CopyCommand regardless of whether the navigator.clipboard write
	 * succeeds, so paste still works when navigator.clipboard is unavailable after a Cut.
	 */
	internalClipboard: ClipboardData | null;

	/**
	 * Previous Duplicate or Paste (both write it), for move-aware offset calculation: on the
	 * next Duplicate or Paste, if the selection still equals newIds, an unmoved selection reuses
	 * `offset` and a moved one adds the move to it, so the step becomes the gap between the
	 * copies and the center they were placed from (after a paste re-centered on the view, the
	 * gap from where `offset` back from the copy would have been).
	 */
	lastDuplicate: {
		newIds: string[];
		/** Selection center X immediately after the duplicate/paste */
		cx: number;
		/** Selection center Y immediately after the duplicate/paste */
		cy: number;
		/** The step to repeat, not necessarily the delta applied: a paste that had to
		 * re-center on the view records the plain offset so the walk restarts there */
		offset: { x: number; y: number };
	} | null;
};

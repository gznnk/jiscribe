import { calcPolyBoundingBox, type Point } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import { quoteNames } from "./utils/errorText";
import {
	applyExtraProps,
	declaresExtraKey,
	isBlockLayoutText,
} from "./utils/extraFields";
import { requireFlowIndex, requireLocatedFlow } from "./utils/flowPlacement";
import { type AllocateId, createIdAllocator } from "./utils/ids";
import { locateObjects, type ObjectLocation } from "./utils/objectAccess";
import type { ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import { requireValidObjectDoc } from "./utils/objectValidation";
import { requirePolyPoints } from "./utils/polyFields";
import {
	ALL_STYLE_KEYS,
	applicableStyleKeys,
	applyStyle,
	requestedStyleKeys,
	type StyleParams,
} from "./utils/styleFields";
import {
	acceptsRotation,
	applyRotation,
	requireRotationDegrees,
} from "./utils/transformFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { TextLayout } from "../model/objects/types/text/TextLayout";
import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";
import { calcPointDocCenter } from "../rules/geometry/pointDocDrawnTopLeft";
import { supportsAutoHeight } from "../rules/text/block/supportsAutoHeight";

/** Which flow a new object is stacked in, and where in it. */
export type AddObjectFlowPlacement = {
	/** The flow to stack the object in. */
	id: string;
	/**
	 * Position among the flow's children, 0 being the top, counted against the flow as
	 * the objects added before it in the same call left it; omitted puts it at the bottom.
	 */
	index?: number;
};

/** Where a new object goes: a top-left of its own, or a place in a flow. */
type AddObjectPlacement =
	| {
			/** Left edge in px; the bounding box is top-left based, not center based. */
			x: number;
			/** Top edge in px. */
			y: number;
			/** Not with a position: an object stacked in a flow is placed by the flow. */
			flow?: undefined;
	  }
	| {
			/** Ignored: an object stacked in a flow is placed by the flow. */
			x?: number;
			/** Ignored, as `x` is. */
			y?: number;
			/**
			 * Stack the object in a flow rather than putting it at the root; its position
			 * is the flow's to decide, and a text is laid out at the flow's inner width.
			 * Refused for a flow, which sits at the root only.
			 */
			flow: AddObjectFlowPlacement;
	  };

/**
 * Where and how big the new object is, plus any styling to give it on the spot and any
 * property belonging to the type itself. The styling is the same set
 * {@link import("./style").setStyle} takes, but a property the type has no place for is
 * refused here rather than reported as ignored.
 */
export type AddObjectParams = StyleParams &
	AddObjectPlacement & {
		/**
		 * Bounding-box width in px; omitted falls back to the type's default dimensions.
		 * A point-geometry type has no box to size and rejects it, the one exception being
		 * the width a `textLayout: "block"` text wraps in ({@link isBlockLayoutText}).
		 */
		width?: number;
		/**
		 * Bounding-box height in px; omitted falls back to the type's default dimensions, which
		 * is written into the document just the same — `autoHeight` is what leaves a height out.
		 * Rejected for point-geometry types, whose height comes from the content.
		 */
		height?: number;
		/**
		 * Body text; omitted leaves whatever text the factory defaults to. Refused by a type
		 * holding no text at all (`features.text` unset: polygon, polyline, lucideIcon).
		 */
		text?: string;
		/**
		 * Vertices in world coordinates, replacing the outline the factory would decide (a regular
		 * pentagon for a polygon, a horizontal segment for a polyline). **`x`, `y`, `width` and
		 * `height` are ignored when this is given** — the shape sits and spans where the vertices
		 * put it. Accepted only by a type built from vertices, and at least 2 of them (3 for a
		 * polygon).
		 */
		points?: readonly Point[];
		/**
		 * Clockwise rotation in degrees about the shape's own centre, normalized to [0, 360).
		 * Ignored by a type that has no rotation of its own.
		 */
		rotation?: number;
		/**
		 * Create the shape with no `height` in the document, so that its height follows the text
		 * it holds — the state {@link import("./place").setHeightMode} switches an existing shape
		 * into with `"auto"`. Accepted only by a type whose box holds its text
		 * (`supportsAutoHeight`), and never together with `height`, which is the opposite request.
		 * Omitted or false writes a height as ever: the one given, or the type's default.
		 */
		autoHeight?: boolean;
		/**
		 * How the text lays itself out, for a type that offers the choice (`text`): `"block"`
		 * wraps inside `width` and therefore needs one, `"label"` breaks at authored newlines
		 * only. Omitted leaves the type's own default, which is `"label"` for text. Rejected by a
		 * type that declares no layout of its own.
		 */
		textLayout?: TextLayout;
		/**
		 * Properties belonging to the type itself, which no parameter above covers — the
		 * lucide icon's `icon`, the callout's `tail`, the container's `headerHeight`. Only
		 * the names the type declares (`ObjectDocDefinition.extraKeys`) are accepted, and
		 * the value is then checked by the type's own `validateDoc` — so a name the type
		 * does not have and a malformed value are both refused rather than stored. A name
		 * this call already takes as a parameter is refused outright.
		 */
		extraProps?: Readonly<Record<string, unknown>>;
	};

/**
 * The names a creation call spells out itself, which {@link AddObjectParams.extraProps} must
 * not shadow. `satisfies` ties the list to the type, so a parameter added above without
 * a line here fails to compile; `id` and `type` are not parameters but decide what the
 * object *is*, and letting `extraProps` write them would corrupt it.
 */
const RESERVED_PROP_KEYS: ReadonlySet<string> = new Set<string>([
	"id",
	"type",
	...([
		"x",
		"y",
		"width",
		"height",
		"text",
		"points",
		"rotation",
		"autoHeight",
		"textLayout",
		"flow",
	] as const satisfies readonly (keyof AddObjectParams)[]),
	...ALL_STYLE_KEYS,
]);

/** One object to create in an {@link addObjects} call. */
export type AddObjectEntry = { type: string } & AddObjectParams;

/**
 * Check the size parameters against what the type can actually store, writing nothing.
 *
 * A point-geometry doc has no height field, and keeps a width only as the one a block
 * text wraps in ({@link isBlockLayoutText}), so honoring any other size is impossible;
 * silently dropping it would hand the caller an object of a size it never asked for.
 */
const requireStorableSize = (
	type: string,
	params: AddObjectParams,
	definition: ObjectDocDefinition,
): void => {
	if (definition.features.geometry !== "point") {
		return;
	}
	const isBlockText = isBlockLayoutText(definition, params.textLayout);
	if (
		params.height === undefined &&
		(params.width === undefined || isBlockText)
	) {
		return;
	}
	throw new DocOperationError(
		`object type "${type}" sizes itself from its content and takes ${
			isBlockText ? "no height, only a width" : "no width/height"
		}`,
	);
};

/**
 * Refuse a height for a type whose height is derived from what it holds (a flow,
 * settleFlows), writing nothing: it would be replaced the moment the op settles.
 */
const requireUnderivedHeight = (
	type: string,
	params: AddObjectParams,
	definition: ObjectDocDefinition,
): void => {
	if (params.height !== undefined && definition.features.children === "flow") {
		throw new DocOperationError(
			`object type "${type}" takes no height: its height is derived from the children it stacks`,
		);
	}
};

/**
 * Refuse a body text the type has no place for, writing nothing — the rule `setText`
 * holds an existing object to. The factory spreads `text` in as one more field whatever
 * the type, so a type holding no text would store one the schema rejects and nothing
 * draws. A slotted type is left to its own `validateDoc`, which names the slots it keeps.
 */
const requireTextSupport = (
	type: string,
	params: AddObjectParams,
	definition: ObjectDocDefinition,
): void => {
	if (params.text === undefined || definition.features.text !== undefined) {
		return;
	}
	throw new DocOperationError(
		`object type "${type}" holds no text of its own and takes no text: put the label in a neighbouring shape instead`,
	);
};

/** Check that the type can be created with the layout and height mode asked for. */
const requireLayoutSupport = (
	type: string,
	params: AddObjectParams,
	definition: ObjectDocDefinition,
): void => {
	if (
		params.textLayout !== undefined &&
		!declaresExtraKey(definition, "textLayout")
	) {
		throw new DocOperationError(
			`object type "${type}" lays its text out one way only and takes no textLayout`,
		);
	}
	if (params.autoHeight !== true) {
		return;
	}
	if (params.height !== undefined) {
		throw new DocOperationError(
			`object type "${type}" cannot take autoHeight together with a height: a height that follows the text is one the document does not state`,
		);
	}
	if (!supportsAutoHeight(definition)) {
		throw new DocOperationError(
			`object type "${type}" does not support a text-derived height; only box shapes holding one body of text inside their box, and not opted out of it, do`,
		);
	}
};

/**
 * Refuse styling the type's features do not admit, writing nothing. `setStyle` reports the
 * same misses instead of refusing: it spreads one style over many ids of mixed types,
 * where this call names the single type it is creating.
 */
const requireApplicableStyle = (
	type: string,
	params: AddObjectParams,
	definition: ObjectDocDefinition,
): void => {
	const applicable = applicableStyleKeys(definition);
	const inapplicable = requestedStyleKeys(params).filter(
		(key) => !applicable.includes(key),
	);
	if (inapplicable.length === 0) {
		return;
	}
	throw new DocOperationError(
		`object type "${type}" cannot be styled with ${quoteNames(inapplicable)}: ${
			applicable.length === 0
				? "this type takes no styling at all"
				: `the styling it takes is ${quoteNames(applicable)}`
		}`,
	);
};

/**
 * Refuse styling the created object turned out to have no field for, writing nothing
 * further. Its features admitted the property ({@link requireApplicableStyle}), but a
 * `text: "slots"` type keeps its typography per slot, and a new object of it may have no
 * slot to hold the property in.
 *
 * @param ignoredStyleKeys - What `applyStyle` reported back as unwritten
 */
const requireAppliedStyle = (
	type: string,
	ignoredStyleKeys: readonly string[],
): void => {
	if (ignoredStyleKeys.length === 0) {
		return;
	}
	throw new DocOperationError(
		`object type "${type}" cannot be created with ${quoteNames(ignoredStyleKeys)}: a new one has no text slot to hold ${
			ignoredStyleKeys.length === 1 ? "it" : "them"
		}`,
	);
};

/**
 * Build the object `addObject` would push, id included, without touching the document.
 *
 * @param allocateId - Shared by every object of one op, so a staged one's id is never
 *   handed out again
 */
const buildObject = (
	type: string,
	params: AddObjectParams,
	definitions: DocDefinitions,
	allocateId: AllocateId,
): ObjectDoc => {
	const definition = definitions.get(type);
	if (definition === undefined) {
		throw new DocOperationError(
			`unknown object type "${type}" (known: ${[...definitions.keys()].join(", ")})`,
		);
	}
	const factory = definition.factory;
	if (factory === undefined) {
		const creatableTypes = [...definitions]
			.filter(([, candidate]) => candidate.factory !== undefined)
			.map(([candidateType]) => candidateType);
		throw new DocOperationError(
			`object type "${type}" cannot be created programmatically (creatable: ${creatableTypes.join(", ")})`,
		);
	}

	const points =
		params.points === undefined
			? undefined
			: requirePolyPoints(type, params.points, definition);
	const rotation =
		params.rotation === undefined
			? undefined
			: requireRotationDegrees(params.rotation);

	requireStorableSize(type, params, definition);
	requireUnderivedHeight(type, params, definition);
	requireTextSupport(type, params, definition);
	requireLayoutSupport(type, params, definition);
	requireApplicableStyle(type, params, definition);

	// A flow's child is put wherever the flow stacks it (settleFlows), so it is built at
	// the origin rather than at a position the caller had no say in.
	const origin =
		params.flow === undefined ? { x: params.x, y: params.y } : { x: 0, y: 0 };

	const textOverride = {
		...(params.text !== undefined ? { text: params.text } : {}),
		...(params.textLayout !== undefined
			? { textLayout: params.textLayout }
			: {}),
	};

	let created: ObjectDoc;
	if (definition.features.geometry === "point") {
		const pointOverrides = {
			...textOverride,
			// A width reaches the factory as one more content field, the geometry having
			// no box parameter to pass it as; the type keeps it only in the layout that
			// wraps in it, and drops it otherwise.
			...(params.width !== undefined ? { width: params.width } : {}),
			// The angle goes in ahead of `applyRotation`, which writes it again below:
			// the corner this geometry stores is a rotated one, so the conversion here
			// and the one inside the factory have to read the same rotation.
			...(rotation !== undefined && acceptsRotation(definition)
				? { rotation }
				: {}),
		};
		const { halfWidth, halfHeight } = factory.calcDimensions(pointOverrides);
		// Two branches because the doc's corner means two different things. A point doc
		// stores the corner as it is drawn — the local (-w/2, -h/2) corner already
		// turned by the object's own rotation — so going from the top-left this call
		// names to the center `createDoc` takes needs the measured box and that angle. A
		// rect doc stores its untransformed corner, which no angle enters, hence the
		// plain half-width below.
		created = factory.createDoc(
			calcPointDocCenter(
				origin,
				{ width: halfWidth * 2, height: halfHeight * 2 },
				pointOverrides,
			),
			pointOverrides,
		);
	} else {
		const sizeOverride = {
			...(params.width !== undefined ? { width: params.width } : {}),
			...(params.height !== undefined ? { height: params.height } : {}),
		};
		const dimensions = factory.calcDimensions({
			...sizeOverride,
			...textOverride,
		});
		// Vertices decide the outline, so they also decide the bounds the factory starts from.
		const outline = points === undefined ? null : calcPolyBoundingBox(points);
		const left = outline?.left ?? origin.x;
		const top = outline?.top ?? origin.y;
		const width =
			outline === null
				? (params.width ?? dimensions.halfWidth * 2)
				: outline.right - outline.left;
		const height =
			outline === null
				? (params.height ?? dimensions.halfHeight * 2)
				: outline.bottom - outline.top;

		const sized =
			factory.createDocFromBounds !== undefined
				? // minSize 0: programmatic creation has no misdrag to reject the way a drag does.
					factory.createDocFromBounds(
						left,
						top,
						left + width,
						top + height,
						textOverride,
						0,
					)
				: factory.createDoc(
						{ x: left + width / 2, y: top + height / 2 },
						{ width, height, ...textOverride },
					);
		if (sized === null) {
			throw new DocOperationError(
				`object type "${type}" could not be created at size ${width}x${height}`,
			);
		}
		created = sized;
	}

	if (params.autoHeight === true) {
		// A height following the text is spelled as no height at all (setHeightMode
		// "auto"), and the factory has to be given a box to build one, so the field is
		// dropped rather than never written.
		delete (created as ObjectRecord).height;
	}

	created.id = allocateId(type);
	if (points !== undefined) {
		(created as ObjectRecord).points = points;
	}
	// After the factory, so an explicit colour wins over the type's own defaults.
	requireAppliedStyle(
		type,
		applyStyle(created as ObjectRecord, params, definition),
	);
	if (rotation !== undefined) {
		applyRotation(created as ObjectRecord, rotation, definition);
	}
	if (params.extraProps !== undefined) {
		applyExtraProps(
			created as ObjectRecord,
			params.extraProps,
			definition,
			RESERVED_PROP_KEYS,
			type,
		);
	}

	// Last, so it sees the finished object. The parameters above are each checked as
	// they are applied, but `extraProps` is an open door: only the type knows which names it
	// has and what they may hold, and this is where it gets to say so.
	requireValidObjectDoc(
		created as ObjectRecord,
		definition,
		type,
		`cannot create "${type}"`,
	);
	return created;
};

/** Where one staged object is pushed: the root's end, or a flow's children at an index. */
type StagedInsertion = { siblings: ObjectDoc[]; index: number };

/**
 * Settle where one entry lands, writing nothing: the root's end, or the place in a
 * flow its `flow` names.
 *
 * @param locatedFlows - What {@link locateEntryFlows} found for the call's entries
 * @param childCountByFlow - How many children each flow will hold once the entries
 *   planned before this one land, keyed by the flow's `children`; updated here, so the
 *   index of an entry is read against the flow as the entries before it left it
 */
const planInsertion = (
	doc: CanvasDoc,
	entry: AddObjectEntry,
	locatedFlows: ReadonlyMap<string, ObjectLocation>,
	childCountByFlow: Map<ObjectDoc[], number>,
	definitions: DocDefinitions,
): StagedInsertion => {
	if (entry.flow === undefined) {
		return { siblings: doc.root, index: Number.POSITIVE_INFINITY };
	}
	if (definitions.get(entry.type)?.features.children === "flow") {
		throw new DocOperationError(
			`a flow sits at the root only and cannot be stacked in flow "${entry.flow.id}"`,
		);
	}
	const { children } = requireLocatedFlow(
		locatedFlows,
		entry.flow.id,
		definitions,
	);
	const childCount = childCountByFlow.get(children) ?? children.length;
	const index = requireFlowIndex(entry.flow.index, childCount);
	childCountByFlow.set(children, childCount + 1);
	return { siblings: children, index };
};

/** Every flow the entries name, located in one walk of the tree however many entries name each. */
const locateEntryFlows = (
	doc: CanvasDoc,
	entries: readonly AddObjectEntry[],
	definitions: DocDefinitions,
): Map<string, ObjectLocation> => {
	const flowIds = new Set(
		entries.flatMap(({ flow }) => (flow === undefined ? [] : [flow.id])),
	);
	return flowIds.size === 0
		? new Map()
		: locateObjects(doc, flowIds, definitions);
};

/** Put each built object where its plan says, in the order given. */
const insertStaged = (
	staged: readonly ObjectDoc[],
	insertions: readonly StagedInsertion[],
): void => {
	staged.forEach((created, index) => {
		const { siblings, index: position } = insertions[index];
		// The root's end is resolved here rather than planned, a push being what it is.
		siblings.splice(Math.min(position, siblings.length), 0, created);
	});
};

/**
 * Add an object of `type` and return the generated id, mutating `doc` in place.
 *
 * Position is the top-left of the bounding box, sized by the effective width/height.
 * A factory with `createDocFromBounds` uses it — the one uniform entry that maps bounds
 * correctly for both rect-like and ellipse-like shapes — otherwise this falls back to the
 * center-based `createDoc`. A point-geometry type is placed by the box measured from its
 * content, the position still being the top-left of it. The factory's UUID is replaced by
 * a `${type}-N` sequence.
 *
 * @param doc - Mutated in place: the created object is pushed onto `doc.root`, or put into
 *   the flow `params.flow` names
 * @param type - Object type name, which must be a key of `definitions` and carry a factory
 * @param params - Top-left position and optional size/text/styling/rotation, plus
 *   `extraProps` for the type's own properties; omitted width/height fall back to `calcDimensions`'
 *   default size, which is written into the document unless `autoHeight` asks for a height
 *   that follows the text, and styling the type cannot hold is refused. `points` supersedes
 *   the position and size outright
 * @param definitions - Type table the factory is looked up in; its keys bound what `type` accepts
 * @returns The id assigned to the new object, `${type}-N` unique across the root tree
 * @throws {@link DocOperationError} for an unknown type, for one without a factory
 *   (group / connector / svg and the like), when a height, or a width other than a block
 *   text's, is given for a point-geometry type, for `text` on a type holding no text,
 *   when the factory rejects the given size,
 *   when `points` are given to a type not built from vertices or are too few, for a
 *   rotation that is not finite, for a `textLayout` on a type that declares none, for
 *   `autoHeight` on a type whose height cannot follow its text or alongside a `height`,
 *   for a styling property the type's features do not admit (a `rx` on an ellipse, a
 *   `fontSize` on a type holding no text, a typography property a new `"slots"` object has
 *   no slot for) or one whose value is malformed, when
 *   `extraProps` carries a name this call already takes as a parameter or one the type
 *   does not declare, when the finished object fails the type's own `validateDoc`, for a
 *   height given to a flow, and for a `flow` naming no flow, an index outside it, or a
 *   flow to stack a flow in
 */
export const addObject = (
	doc: CanvasDoc,
	type: string,
	params: AddObjectParams,
	definitions: DocDefinitions,
): string => {
	const created = buildObject(
		type,
		params,
		definitions,
		createIdAllocator(doc),
	);
	const entry = { type, ...params };
	const insertion = planInsertion(
		doc,
		entry,
		locateEntryFlows(doc, [entry], definitions),
		new Map(),
		definitions,
	);
	insertStaged([created], [insertion]);
	return created.id;
};

/**
 * Add several objects in one go and return their ids in the order given, mutating `doc`
 * in place.
 *
 * Each object is created exactly as {@link addObject} would create it. Every one is built
 * before any is pushed, so a call that throws leaves the document untouched — no half-added
 * batch to clean up. Ids are handed out across the whole batch, so two objects of the same
 * type never collide.
 *
 * @param doc - Mutated in place: the created objects are pushed onto `doc.root`, or into
 *   the flow an entry's `flow` names, in the order they appear in `entries`
 * @param entries - What to create, each an `addObject` parameter set carrying its own `type`;
 *   an empty array is a no-op returning an empty array. The same type may repeat freely
 * @param definitions - Type table the factories are looked up in; its keys bound what each
 *   `type` accepts
 * @returns The assigned ids, positionally matching `entries`
 * @throws {@link DocOperationError} for anything {@link addObject} rejects, prefixed with
 *   `entries[i] (<type>)` so the offending element can be told apart
 */
export const addObjects = (
	doc: CanvasDoc,
	entries: readonly AddObjectEntry[],
	definitions: DocDefinitions,
): string[] => {
	const allocateId = createIdAllocator(doc);
	const locatedFlows = locateEntryFlows(doc, entries, definitions);
	const childCountByFlow = new Map<ObjectDoc[], number>();
	const staged: ObjectDoc[] = [];
	const insertions: StagedInsertion[] = [];
	entries.forEach((entry, index) => {
		const { type, ...params } = entry;
		try {
			staged.push(
				buildObject(type, params as AddObjectParams, definitions, allocateId),
			);
			insertions.push(
				planInsertion(doc, entry, locatedFlows, childCountByFlow, definitions),
			);
		} catch (error) {
			throw batchItemError("entries", index, type, error);
		}
	});

	insertStaged(staged, insertions);
	return staged.map((created) => created.id);
};

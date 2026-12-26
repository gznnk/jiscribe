import { calcPolyBoundingBox, type PolyVertex } from "@jiscribe/geometry";

import { DocOperationError } from "./errors";
import { batchItemError } from "./utils/batchErrors";
import { requireStorableEmbeddedDoc } from "./utils/embeddedDocFields";
import { quoteNames } from "./utils/errorText";
import {
	applyExtraProps,
	declaresExtraKey,
	isBlockLayoutText,
} from "./utils/extraFields";
import { createIdAllocator, type IdAllocator } from "./utils/ids";
import { placeRectObjectCenter } from "./utils/objectGeometry";
import { requireValidObjectDoc } from "./utils/objectValidation";
import { requirePolyPoints, writeDocPoints } from "./utils/polyFields";
import {
	ALL_STYLE_KEYS,
	applicableStyleKeys,
	applyStyle,
	requestedStyleKeys,
	type StyleParams,
} from "./utils/styleFields";
import { omitEmptyBodyText } from "./utils/textFields";
import {
	acceptsRotation,
	applyRotation,
	requireRotationDegrees,
} from "./utils/transformFields";
import type { CanvasDoc } from "../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../model/objects/base/ObjectDoc";
import type { ObjectRecord } from "../model/objects/base/ObjectRecord";
import type { TextLayout } from "../model/objects/types/text/TextLayout";
import { isSingleBodyText } from "../model/objects/types/text/TextType";
import type { DocDefinitions } from "../plugin/DocDefinitions";
import type { ObjectDocDefinition } from "../plugin/ObjectDocDefinition";
import type { ObjectDocValidatorRegistry } from "../registries/ObjectDocValidatorRegistry";
import {
	isAnchoredByTopEdge,
	readObjectHeight,
} from "../rules/geometry/objectBounds";
import { calcPointDocCenter } from "../rules/geometry/pointDocDrawnTopLeft";
import { readNumber, readPoints } from "../rules/geometry/readGeometryFields";
import {
	roundDocCoordinate,
	roundDocSize,
} from "../rules/rounding/roundDocNumbers";
import { supportsAutoHeight } from "../rules/text/block/supportsAutoHeight";
import { holdsEmbeddedDoc } from "../rules/tree/holdsEmbeddedDoc";
import type { FileDocument } from "../rules/tree/readFileDocuments";

/**
 * Where and how big the new object is, plus any styling to give it on the spot and any
 * property belonging to the type itself. The styling is the same set
 * {@link import("./style").setStyle} takes, but a property the type has no place for is
 * refused here rather than reported as ignored.
 */
export type AddObjectParams = StyleParams & {
	/** Left edge in px; the bounding box is top-left based, not center based. */
	x: number;
	/** Top edge in px. */
	y: number;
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
	 * Body text; omitted leaves whatever text the factory defaults to. An empty body, given
	 * or defaulted, is written as no `text` field at all, as the canvas saves one. Refused
	 * by a type holding no text at all (`features.text` unset: polygon, polyline, lucideIcon).
	 */
	text?: string;
	/**
	 * Vertices in world coordinates, replacing the outline the factory would decide (a regular
	 * pentagon for a polygon, a horizontal segment for a polyline). **`x`, `y`, `width` and
	 * `height` are ignored when this is given** — the shape sits and spans where the vertices
	 * put it. Accepted only by a type built from vertices, and at least 2 of them (3 for a
	 * polygon). A vertex may carry `handleIn` / `handleOut` (PolyVertex).
	 */
	points?: readonly PolyVertex[];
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
	 * The whole document a `canvas` holds, in place of the empty one it is created
	 * with. Checked as the parser checks an embedded document (checkEmbeddedDoc): a
	 * canvas anywhere in it, an id the file already uses, a connector end naming an
	 * object outside it, and anything the next save would rewrite are refused.
	 * Refused by a type holding no embedded document.
	 */
	doc?: unknown;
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
 * Round the geometry a created object stores as the canvas rounds it on save
 * (FrameMapper, PolyMapper, TextMapper, TableMapper): a rect's corner and extent, an
 * ellipse's centre and radii, a poly shape's vertices, and a point shape's corner plus
 * the width a block text wraps in (isBlockLayoutText). A height left out, one that
 * follows the text, stays out.
 */
const roundCreatedGeometry = (
	created: ObjectRecord,
	definition: ObjectDocDefinition,
): void => {
	switch (definition.features.geometry) {
		case "rect":
			created.x = roundDocCoordinate(readNumber(created.x));
			created.y = roundDocCoordinate(readNumber(created.y));
			created.width = roundDocSize(readNumber(created.width));
			if (typeof created.height === "number") {
				created.height = roundDocSize(created.height);
			}
			break;
		case "ellipse":
			created.cx = roundDocCoordinate(readNumber(created.cx));
			created.cy = roundDocCoordinate(readNumber(created.cy));
			created.rx = roundDocSize(readNumber(created.rx));
			created.ry = roundDocSize(readNumber(created.ry));
			break;
		case "poly":
		case "route":
			writeDocPoints(created, readPoints(created.points), definition.features);
			break;
		case "point":
			created.x = roundDocCoordinate(readNumber(created.x));
			created.y = roundDocCoordinate(readNumber(created.y));
			if (
				typeof created.width === "number" &&
				isBlockLayoutText(definition, created.textLayout)
			) {
				created.width = roundDocSize(created.width);
			}
			break;
		default:
			break;
	}
};

/**
 * Spell what the factory built the way the canvas saves it, so a person's save that
 * leaves the object alone writes it back unchanged: the geometry rounded
 * ({@link roundCreatedGeometry}) and an empty single body as no `text`
 * (omitEmptyBodyText). Not in the factories: the canvas creates objects with them too.
 *
 * @returns `created` itself, or a copy of it when a key had to go
 */
const spellAsCanvasSaves = (
	created: ObjectRecord,
	definition: ObjectDocDefinition,
): ObjectRecord => {
	roundCreatedGeometry(created, definition);
	return isSingleBodyText(definition.features.text)
		? omitEmptyBodyText(created)
		: created;
};

/**
 * Turn the box top-left a created rect was placed by into the pair it stores where that
 * pair anchors its own top edge instead (isAnchoredByTopEdge: no height, turned or
 * flipped vertically), so the box getObjectBounds reports for it starts at the `x` / `y`
 * the call named. Measured on the finished object: its derived height reads the styling
 * and the type's own properties, which are on it only now.
 */
const placeTopEdgeAnchoredCreation = (
	created: ObjectRecord,
	definitions: DocDefinitions,
): void => {
	if (!isAnchoredByTopEdge(created, definitions)) {
		return;
	}
	const size = {
		width: readNumber(created.width),
		height: readObjectHeight(created, definitions),
	};
	placeRectObjectCenter(
		created,
		{
			x: readNumber(created.x) + size.width / 2,
			y: readNumber(created.y) + size.height / 2,
		},
		size,
		definitions,
	);
};

/**
 * Refuse a canvas going into an embedded canvas's document: canvases nest one level
 * deep, the parser refusing a canvas inside an embedded document.
 */
const requireCreatableIn = (
	type: string,
	target: FileDocument,
	definition: ObjectDocDefinition,
): void => {
	if (target.holderId !== null && holdsEmbeddedDoc(definition.features)) {
		throw new DocOperationError(
			`cannot create "${type}" inside canvas ${target.holderId}: a canvas holds no canvas of its own, as canvases nest one level deep`,
		);
	}
};

/**
 * The `doc` a creation call supplies, checked against every id the file and the
 * call have taken so far (requireStorableEmbeddedDoc), its ids then reserved so the
 * frame's own id and every later one keep clear of them; undefined when none is
 * supplied.
 */
const requireSuppliedEmbeddedDoc = (
	type: string,
	params: AddObjectParams,
	definition: ObjectDocDefinition,
	validatorRegistry: ObjectDocValidatorRegistry,
	allocateId: IdAllocator,
): CanvasDoc | undefined => {
	if (params.doc === undefined) {
		return undefined;
	}
	if (!holdsEmbeddedDoc(definition.features)) {
		throw new DocOperationError(
			`object type "${type}" holds no embedded document and takes no doc`,
		);
	}
	const embeddedDoc = requireStorableEmbeddedDoc(
		params.doc,
		validatorRegistry,
		allocateId.usedIds,
		`cannot create "${type}"`,
	);
	// An allocator reads every id of the document it is built from, which is the
	// set to reserve.
	allocateId.reserveIds(createIdAllocator(embeddedDoc).usedIds);
	return embeddedDoc;
};

/**
 * Build the object `addObject` would push, id included, without touching the document.
 *
 * @param target - The document it goes into, which decides whether a canvas may
 * @param allocateId - Built from the file's own document and shared by every object
 *   of one op, so an id is never handed out twice, nor one any document of the file uses
 */
const buildObject = (
	type: string,
	params: AddObjectParams,
	target: FileDocument,
	definitions: DocDefinitions,
	validatorRegistry: ObjectDocValidatorRegistry,
	allocateId: IdAllocator,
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

	requireCreatableIn(type, target, definition);
	requireStorableSize(type, params, definition);
	requireTextSupport(type, params, definition);
	requireLayoutSupport(type, params, definition);
	requireApplicableStyle(type, params, definition);
	const embeddedDoc = requireSuppliedEmbeddedDoc(
		type,
		params,
		definition,
		validatorRegistry,
		allocateId,
	);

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
		// rect is built from its untransformed corner, which no angle enters, hence the
		// plain half-width below; one storing no height is re-placed once finished
		// (placeTopEdgeAnchoredCreation).
		created = factory.createDoc(
			calcPointDocCenter(
				{ x: params.x, y: params.y },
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
		const left = outline?.left ?? params.x;
		const top = outline?.top ?? params.y;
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
	if (embeddedDoc !== undefined) {
		(created as ObjectRecord).doc = embeddedDoc;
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
	created = spellAsCanvasSaves(created as ObjectRecord, definition);
	placeTopEdgeAnchoredCreation(created as ObjectRecord, definitions);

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

/**
 * Add an object of `type` and return the generated id, mutating `doc` in place.
 *
 * Position is the top-left of the bounding box, sized by the effective width/height.
 * A factory with `createDocFromBounds` uses it — the one uniform entry that maps bounds
 * correctly for both rect-like and ellipse-like shapes — otherwise this falls back to the
 * center-based `createDoc`. A point-geometry type is placed by the box measured from its
 * content, the position still being the top-left of it. The factory's UUID is replaced by
 * a `${type}-N` sequence. The geometry and the angle are stored rounded to the precision
 * the canvas saves them at (roundDocNumbers).
 *
 * @param target - The document the created object is pushed onto the `root` of,
 *   mutated in place: the file's own or an embedded canvas's (resolveOpDocument)
 * @param type - Object type name, which must be a key of `definitions` and carry a factory
 * @param params - Top-left position and optional size/text/styling/rotation, plus
 *   `extraProps` for the type's own properties; omitted width/height fall back to `calcDimensions`'
 *   default size, which is written into the document unless `autoHeight` asks for a height
 *   that follows the text, and styling the type cannot hold is refused. `points` supersedes
 *   the position and size outright
 * @param definitions - Type table the factory is looked up in; its keys bound what `type` accepts
 * @param validatorRegistry - Built from `definitions`; a supplied `doc` is checked against it
 * @param allocateId - Built from the file's own document (createIdAllocator), so the id
 *   is unique across the whole file, embedded canvases' documents included
 * @returns The id assigned to the new object, `${type}-N` unique across the file
 * @throws {@link DocOperationError} for an unknown type, for one without a factory
 *   (group / connector / svg and the like), when a height, or a width other than a block
 *   text's, is given for a point-geometry type, for `text` on a type holding no text,
 *   when the factory rejects the given size,
 *   when `points` are given to a type not built from vertices, are too few, or carry
 *   handles that are not finite (requirePolyPoints), for a
 *   rotation that is not finite, for a `textLayout` on a type that declares none, for
 *   `autoHeight` on a type whose height cannot follow its text or alongside a `height`,
 *   for a styling property the type's features do not admit (a `rx` on an ellipse, a
 *   `fontSize` on a type holding no text, a typography property a new `"slots"` object has
 *   no slot for) or one whose value is malformed, when
 *   `extraProps` carries a name this call already takes as a parameter or one the type
 *   does not declare, when the finished object fails the type's own `validateDoc`, for a
 *   `canvas` going into an embedded canvas's document, or for a `doc` on a type holding
 *   none or one requireStorableEmbeddedDoc refuses
 */
export const addObject = (
	target: FileDocument,
	type: string,
	params: AddObjectParams,
	definitions: DocDefinitions,
	validatorRegistry: ObjectDocValidatorRegistry,
	allocateId: IdAllocator,
): string => {
	const created = buildObject(
		type,
		params,
		target,
		definitions,
		validatorRegistry,
		allocateId,
	);
	target.doc.root.push(created);
	return created.id;
};

/**
 * Add several objects in one go and return their ids in the order given, mutating `doc`
 * in place.
 *
 * Each object is created exactly as {@link addObject} would create it. Every one is built
 * before any is pushed, so a call that throws leaves the document untouched — no half-added
 * batch to clean up. Ids are handed out across the whole batch, so two objects of the same
 * type never collide, and a `doc` an entry supplies is checked against the ids of the
 * file and of the entries before it.
 *
 * @param target - The document the created objects are pushed onto the `root` of, in
 *   the order they appear in `entries`, mutated in place
 * @param entries - What to create, each an `addObject` parameter set carrying its own `type`;
 *   an empty array is a no-op returning an empty array. The same type may repeat freely
 * @param definitions - Type table the factories are looked up in; its keys bound what each
 *   `type` accepts
 * @param validatorRegistry - Built from `definitions`; a supplied `doc` is checked against it
 * @param allocateId - Built from the file's own document, as {@link addObject} takes it
 * @returns The assigned ids, positionally matching `entries`
 * @throws {@link DocOperationError} for anything {@link addObject} rejects, prefixed with
 *   `entries[i] (<type>)` so the offending element can be told apart
 */
export const addObjects = (
	target: FileDocument,
	entries: readonly AddObjectEntry[],
	definitions: DocDefinitions,
	validatorRegistry: ObjectDocValidatorRegistry,
	allocateId: IdAllocator,
): string[] => {
	const staged: ObjectDoc[] = [];
	entries.forEach(({ type, ...params }, index) => {
		let created: ObjectDoc;
		try {
			created = buildObject(
				type,
				params,
				target,
				definitions,
				validatorRegistry,
				allocateId,
			);
		} catch (error) {
			throw batchItemError("entries", index, type, error);
		}
		staged.push(created);
	});

	for (const created of staged) {
		target.doc.root.push(created);
	}
	return staged.map((created) => created.id);
};

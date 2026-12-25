import { readFileSync } from "node:fs";

import {
	ARROW_SCALE_MAX,
	ARROW_SCALE_MIN,
	AUTO_COLOR,
	collectTransformKeys,
	DEFAULT_ARROW_SCALE,
	DEFAULT_FILL,
	DEFAULT_FILL_OPACITY,
	DEFAULT_STROKE_OPACITY,
	DEFAULT_STROKE_WIDTH,
	FILL_STYLE_KEYS,
	hasLabelFill,
	holdsChildren,
	holdsNestedDoc,
	MAX_LIST_LEVEL,
	OPACITY_MAX,
	OPACITY_MIN,
	PARAGRAPH_TEXT_RUN_KEYS,
	ParagraphKinds,
	STROKE_STYLE_KEYS,
	STROKE_WIDTH_MIN,
	supportsAutoHeight,
	TEXT_BODY_KEYS,
	LABEL_TEXT_KEYS,
	TEXT_EMPHASIS_STYLE_KEYS,
	TEXT_LINK_URL_MAX_LENGTH,
	TEXT_LINK_URL_PATTERN,
	TEXT_SLOT_STYLE_KEYS,
	textStyleKeysOf,
	readTransformFeatures,
	type ObjectDocDefinition,
} from "@jiscribe/doc";
import { AWS_GROUP_KINDS } from "@jiscribe/plugin-aws-shapes/doc";
import { COMMON_ICON_GROUPS } from "@jiscribe/plugin-lucide-icon-shape/doc";

import {
	CANONICAL_TYPE_ORDER,
	DRAWING_TYPE_ORDER,
	TEMPLATE_DEF_TYPES,
	docDefName,
	type CanonicalType,
} from "./manifest";
import { templatePath } from "./paths";

type JsonSchemaNode = Record<string, unknown>;

const handwrittenDefs = JSON.parse(
	readFileSync(templatePath("handwrittenDefs.json"), "utf8"),
) as Record<string, JsonSchemaNode>;

/**
 * The handwritten $def a `features.text: "label"` type extends when the rest of it
 * reduces to the shared structure (see isBoxShapeCompatible), and whose
 * `labelFill` node every `"label"` type's $def refers to.
 */
const LABEL_BOX_SHAPE_DEF_NAME = "LabelBoxShapeDoc";

/** The bound and default facts of one shared style property, read off `@jiscribe/doc`. */
type SharedStyleFacts = {
	minimum?: number;
	maximum?: number;
	default: unknown;
};

/** The arrowheads' size, which the two arrow-carrying defs state inline. */
const ARROW_SCALE_FACTS: SharedStyleFacts = {
	minimum: ARROW_SCALE_MIN,
	maximum: ARROW_SCALE_MAX,
	default: DEFAULT_ARROW_SCALE,
};

/**
 * Bounds and defaults of the shared style defs, keyed by def and property — and
 * of the arrow group, which has no def of its own and is written into the two
 * defs that carry it. The template carries only the prose for these: the numbers
 * and the default colors are the doc package's constants, so the schema cannot
 * drift from what the validators and renderers hold.
 */
const SHARED_STYLE_FACTS: Record<
	| "StrokeStyle"
	| "FillStyle"
	| "PolylineDoc"
	| "ConnectorDoc"
	| typeof LABEL_BOX_SHAPE_DEF_NAME,
	Record<string, SharedStyleFacts>
> = {
	StrokeStyle: {
		stroke: { default: AUTO_COLOR },
		strokeWidth: { minimum: STROKE_WIDTH_MIN, default: DEFAULT_STROKE_WIDTH },
		strokeOpacity: {
			minimum: OPACITY_MIN,
			maximum: OPACITY_MAX,
			default: DEFAULT_STROKE_OPACITY,
		},
	},
	FillStyle: {
		fill: { default: DEFAULT_FILL },
		fillOpacity: {
			minimum: OPACITY_MIN,
			maximum: OPACITY_MAX,
			default: DEFAULT_FILL_OPACITY,
		},
	},
	PolylineDoc: { arrowScale: ARROW_SCALE_FACTS },
	ConnectorDoc: { arrowScale: ARROW_SCALE_FACTS },
	// Omitted, a caption's background is the knockout an "auto" one is drawn with.
	[LABEL_BOX_SHAPE_DEF_NAME]: { labelFill: { default: AUTO_COLOR } },
};

/**
 * Writes {@link SHARED_STYLE_FACTS} into the parsed template, in place, before
 * anything reads it: the per-type defaults comparison (isBoxShapeCompatible) and
 * the override nodes both read the shared defaults off `handwrittenDefs`.
 *
 * @param defs - The parsed template; a property the facts name must exist there with its prose and carry none of the facts itself
 */
function applySharedStyleFacts(defs: Record<string, JsonSchemaNode>): void {
	for (const [defName, facts] of Object.entries(SHARED_STYLE_FACTS)) {
		const props = defs[defName].properties as Record<string, JsonSchemaNode>;
		for (const [prop, { minimum, maximum, default: value }] of Object.entries(
			facts,
		)) {
			const node = props[prop];
			if (node === undefined) {
				throw new Error(`${defName}.${prop} is missing from handwrittenDefs`);
			}
			for (const key of ["minimum", "maximum", "default"]) {
				if (key in node) {
					throw new Error(
						`${defName}.${prop}.${key} is stated in handwrittenDefs; it comes from @jiscribe/doc`,
					);
				}
			}
			props[prop] = {
				...node,
				description: `${String(node.description)} Default: ${formatDefaultValue(value)}`,
				...(minimum === undefined ? {} : { minimum }),
				...(maximum === undefined ? {} : { maximum }),
				default: value,
			};
		}
	}
}

applySharedStyleFacts(handwrittenDefs);

/**
 * Writes what a link's URL is held to into the run's def, in place: the length and the
 * form are the doc package's constants (isTextLinkUrl), like the bounds above, and the
 * template carries only the prose.
 *
 * @param defs - The parsed template; its `TextRun.link` must state neither fact itself
 */
function applyTextLinkFacts(defs: Record<string, JsonSchemaNode>): void {
	const runProps = defs.TextRun.properties as Record<string, JsonSchemaNode>;
	if ("pattern" in runProps.link || "maxLength" in runProps.link) {
		throw new Error(
			"TextRun.link states its pattern or maxLength in handwrittenDefs; both come from @jiscribe/doc",
		);
	}
	runProps.link = {
		...runProps.link,
		pattern: TEXT_LINK_URL_PATTERN,
		maxLength: TEXT_LINK_URL_MAX_LENGTH,
	};
}

applyTextLinkFacts(handwrittenDefs);

/**
 * Writes the kinds a paragraph may be and the deepest level of a list item into the
 * paragraph's def, in place, both being the doc package's constants like the facts
 * above.
 *
 * @param defs - The parsed template; its `ParagraphDoc` must state neither itself
 */
function applyParagraphFacts(defs: Record<string, JsonSchemaNode>): void {
	const props = defs.ParagraphDoc.properties as Record<string, JsonSchemaNode>;
	if ("enum" in props.kind || "maximum" in props.listLevel) {
		throw new Error(
			"ParagraphDoc states its kinds or its deepest list level in handwrittenDefs; both come from @jiscribe/doc",
		);
	}
	props.kind = { ...props.kind, enum: ParagraphKinds };
	props.listLevel = { ...props.listLevel, maximum: MAX_LIST_LEVEL };
}

applyParagraphFacts(handwrittenDefs);

/**
 * Names a template description can ask for rather than spell out, so a list that also
 * exists in code is written once. `{{TOKEN}}` is replaced wherever it appears in a
 * description; a token with no entry here is left alone and shows up in the output, which
 * is louder than silently emitting nothing.
 */
const DESCRIPTION_TOKENS: Readonly<Record<string, string>> = {
	COMMON_ICON_GROUPS: COMMON_ICON_GROUPS.map(
		(group) => `${group.label}: ${group.names.join(", ")}`,
	).join("; "),
	AWS_GROUP_KINDS: AWS_GROUP_KINDS.join(", "),
};

/**
 * The same for a whole `enum`, which a template writes as the token string in
 * place of the array. An unknown token throws rather than being left alone: a
 * leftover `{{...}}` in a description is merely loud, but one in an `enum` is a
 * schema that rejects every value.
 */
const ENUM_TOKENS: Readonly<Record<string, readonly string[]>> = {
	AWS_GROUP_KINDS,
};

const expandDescriptionTokens = (node: JsonSchemaNode): JsonSchemaNode => {
	const { description } = node;
	if (typeof description !== "string") {
		return node;
	}
	return {
		...node,
		description: description.replace(
			/\{\{(\w+)\}\}/g,
			(whole, token: string) => DESCRIPTION_TOKENS[token] ?? whole,
		),
	};
};

const expandEnumToken = (node: JsonSchemaNode): JsonSchemaNode => {
	const values = node.enum;
	if (typeof values !== "string") {
		return node;
	}
	const token = /^\{\{(\w+)\}\}$/.exec(values)?.[1];
	const expanded = token === undefined ? undefined : ENUM_TOKENS[token];
	if (expanded === undefined) {
		throw new Error(`No enum is declared for the token ${values}`);
	}
	return { ...node, enum: [...expanded] };
};

const propertyOverrides = Object.fromEntries(
	Object.entries(
		JSON.parse(
			readFileSync(templatePath("propertyOverrides.json"), "utf8"),
		) as Record<string, Record<string, JsonSchemaNode>>,
	).map(([type, properties]) => [
		type,
		Object.fromEntries(
			Object.entries(properties).map(([name, node]) => [
				name,
				expandDescriptionTokens(expandEnumToken(node)),
			]),
		),
	]),
) as Record<string, Record<string, JsonSchemaNode>>;

const rootTemplate = JSON.parse(
	readFileSync(templatePath("rootTemplate.json"), "utf8"),
) as JsonSchemaNode;

/**
 * Feature flag → the shared style $def properties it pulls in (as $ref targets).
 *
 * The names come from the canvas's own key constants rather than being spelled again
 * here, so a field added to a style group reaches the generated schema without this
 * being edited. Their order is the order the properties appear in the output.
 *
 * The radius and arrow groups are absent because they are not shared this way: `rx`
 * and the arrowheads are written into the defs that have them, a few lines below.
 */
const STYLE_PROP_SOURCES: ReadonlyArray<{
	feature: "stroke" | "fill" | "text" | "transform";
	styleDef: "StrokeStyle" | "FillStyle" | "TextStyle" | "TransformStyle";
	/** The group's properties for a type of these features. */
	props: (features: ObjectDocDefinition["features"]) => readonly string[];
}> = [
	{
		feature: "stroke",
		styleDef: "StrokeStyle",
		props: () => STROKE_STYLE_KEYS,
	},
	{ feature: "fill", styleDef: "FillStyle", props: () => FILL_STYLE_KEYS },
	{
		// The content first, then the styling of it: "text" is the body, which the slot
		// keys deliberately leave out (they are `Omit<TextSlot, "text">`). Which of the
		// styling the type takes is its text type's answer (a caption, isCaptionText,
		// takes no `verticalAlign`).
		feature: "text",
		styleDef: "TextStyle",
		props: (features) => ["text", ...textStyleKeysOf(features.text)],
	},
	{
		// Per flag the type declares: the rotation and the flips for `turnAndFlip`,
		// the aspect lock for `aspectLock`.
		feature: "transform",
		styleDef: "TransformStyle",
		props: (features) => collectTransformKeys(features),
	},
];

/**
 * What the BoxShapeDoc variants are assembled for: a `"body"` text, whose styling
 * is the whole slot set (TEXT_SLOT_STYLE_KEYS), and a frame turned and flipped with an
 * aspect lock, which carries the whole transform group.
 */
const BOX_SHAPE_FEATURES: ObjectDocDefinition["features"] = {
	type: "box",
	geometry: "rect",
	transform: true,
	text: "body",
};

/**
 * A caption's own fields (LABEL_TEXT_KEYS), which a `features.text: "label"`
 * type's $def carries (hasLabelFill; an `"innerLabel"` one carries none) beside the text group, each a $ref into
 * {@link LABEL_BOX_SHAPE_DEF_NAME} where their prose is written once.
 */
const LABEL_TEXT_PROP_SOURCE = {
	styleDef: LABEL_BOX_SHAPE_DEF_NAME,
	props: LABEL_TEXT_KEYS as readonly string[],
} as const;

/**
 * The fields that place the body against the shape rather than style it
 * (TEXT_BODY_KEYS), which sit on the object beside the slot's own. Apart from
 * {@link STYLE_PROP_SOURCES} because they follow their own feature
 * (`features.textVerticalBasis`) rather than the text kind, and because the four
 * groups there are what a box-compatible type has to enable in full
 * ({@link isBoxShapeCompatible}) while this one is an axis of its $def.
 */
const TEXT_BODY_PROP_SOURCE = {
	styleDef: "TextStyle",
	props: TEXT_BODY_KEYS as readonly string[],
} as const;

function formatDefaultValue(value: unknown): string {
	return typeof value === "string" ? JSON.stringify(value) : String(value);
}

/**
 * The size `createObject` writes when the caller omits the field. Palette entries
 * override it through `defaultOverrides`, so it is not the palette size.
 *
 * @param value - A size field of the type's creation defaults (width / height / rx / ry)
 */
function describeOmittedSize(value: unknown): string {
	return `Size written when a creation omits it: ${formatDefaultValue(value)}`;
}

/**
 * Build the inline override node for a property whose default differs from the
 * shared style definition: clone the shared node, then swap the "Default: ..."
 * clause of the description and `default` for the type-specific value.
 */
function buildDefaultOverrideNode(
	sharedNode: JsonSchemaNode,
	value: unknown,
): JsonSchemaNode {
	const sharedDefault = formatDefaultValue(sharedNode.default);
	// Strip only the "Default: ..." clause (up to its sentence end) so trailing
	// sentences such as TextStyle.fontColor's NOTE survive the rewrite.
	const baseDescription = String(sharedNode.description ?? "").replace(
		/\s*Default: [^.]*\.?/,
		"",
	);
	return {
		...sharedNode,
		description: `${baseDescription} Default: ${formatDefaultValue(value)} (overrides the shared default ${sharedDefault}).`,
		default: value,
	};
}

const RECT_GEOMETRY_DESCRIPTIONS = {
	x: "Left-edge X coordinate of the bounding box before any rotation, except on a shape that leaves `height` out and is turned or flipped vertically: there (x + width / 2, y) is the middle of its own top edge.",
	y: "Top-edge Y coordinate of the bounding box before any rotation, except on a shape that leaves `height` out and is turned or flipped vertically: there it is the y of the middle of its own top edge.",
	width: "Bounding-box width in pixels.",
	height: "Bounding-box height in pixels.",
} as const;

/**
 * What a type that lays its text out inside its box adds to the `height`
 * description: leaving the field out is how the format spells "size this from the
 * text" (see supportsAutoHeight).
 */
const AUTO_HEIGHT_NOTE =
	"Optional: omit it and the height follows the text — the box is sized to the smallest one the wrapped text fits in, and re-sized whenever the text or the width changes. x / y then anchor the shape's own top edge (the side its first line is on), so the height grows from it however the shape is turned or flipped.";

/**
 * Properties of the rect geometry (x/y/width/height).
 *
 * @param defaults - The type's creation defaults, quoted in the width/height descriptions
 * @param autoHeight - Whether this type may leave `height` out, which only changes its description here (the `required` list is where it is enforced)
 */
function buildRectGeometryProps(
	defaults: Readonly<Record<string, unknown>>,
	autoHeight: boolean,
): Record<string, JsonSchemaNode> {
	return {
		x: { description: RECT_GEOMETRY_DESCRIPTIONS.x, type: "number" },
		y: { description: RECT_GEOMETRY_DESCRIPTIONS.y, type: "number" },
		width: {
			description: `${RECT_GEOMETRY_DESCRIPTIONS.width} ${describeOmittedSize(defaults.width)}`,
			type: "number",
			minimum: 0,
		},
		height: {
			description: `${RECT_GEOMETRY_DESCRIPTIONS.height}${autoHeight ? ` ${AUTO_HEIGHT_NOTE}` : ""} ${describeOmittedSize(defaults.height)}`,
			type: "number",
			minimum: 0,
		},
	};
}

/** Properties of the ellipse geometry (cx/cy/rx/ry). */
function buildEllipseGeometryProps(
	defaults: Readonly<Record<string, unknown>>,
): Record<string, JsonSchemaNode> {
	return {
		cx: { description: "Center X coordinate.", type: "number" },
		cy: { description: "Center Y coordinate.", type: "number" },
		rx: {
			description: `Horizontal radius in pixels. ${describeOmittedSize(defaults.rx)}`,
			type: "number",
			minimum: 0,
		},
		ry: {
			description: `Vertical radius in pixels. ${describeOmittedSize(defaults.ry)}`,
			type: "number",
			minimum: 0,
		},
	};
}

/** Properties of the point geometry (x/y only — no width/height exists to emit). */
function buildPointGeometryProps(): Record<string, JsonSchemaNode> {
	return {
		x: {
			description:
				"Left-edge X coordinate. There is no width field: the box is measured from the content and grows to the right (along the shape's own axis when rotated or flipped, so this coordinate never moves).",
			type: "number",
		},
		y: {
			description:
				"Top-edge Y coordinate. There is no height field: the box is measured from the content and grows downward (along the shape's own axis when rotated or flipped, so this coordinate never moves).",
			type: "number",
		},
	};
}

/** Geometries whose $def the generator can assemble, and the `required` list each produces. */
const GEOMETRY_REQUIRED_PROPS = {
	rect: ["id", "type", "x", "y", "width", "height"],
	ellipse: ["id", "type", "cx", "cy", "rx", "ry"],
	point: ["id", "type", "x", "y"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

type GeneratableGeometry = keyof typeof GEOMETRY_REQUIRED_PROPS;

function isGeneratableGeometry(
	geometry: string,
): geometry is GeneratableGeometry {
	return geometry in GEOMETRY_REQUIRED_PROPS;
}

/**
 * The `required` list of a type's $def: its geometry's, minus `height` for a type
 * that may leave it out and be sized from its text.
 */
function buildRequiredProps(
	geometry: GeneratableGeometry,
	autoHeight: boolean,
): string[] {
	return GEOMETRY_REQUIRED_PROPS[geometry].filter(
		(prop) => !autoHeight || prop !== "height",
	);
}

function buildGeometryProps(
	geometry: GeneratableGeometry,
	defaults: Readonly<Record<string, unknown>>,
	autoHeight: boolean,
): Record<string, JsonSchemaNode> {
	switch (geometry) {
		case "rect":
			return buildRectGeometryProps(defaults, autoHeight);
		case "ellipse":
			return buildEllipseGeometryProps(defaults);
		case "point":
			return buildPointGeometryProps();
	}
}

/**
 * $def names of the four structures the plain box shapes share through allOf, one
 * per combination of the two axes: whether a height has to be stated (see
 * supportsAutoHeight) and whether the type declares `features.textVerticalBasis`.
 * The first decides the `height` entry of `required` and its description, the
 * second whether the body placement is among the properties; everything else is
 * the same. An axis has to be a separate $def rather than a property added by the
 * concrete def, `additionalProperties: false` on the shared one leaving an allOf
 * branch nothing to add through.
 */
const BOX_SHAPE_DEF_NAMES = {
	fixedHeight: "BoxShapeDoc",
	autoHeight: "AutoHeightBoxShapeDoc",
	fixedHeightWithTextBasis: "BoxShapeWithTextBasisDoc",
	autoHeightWithTextBasis: "AutoHeightBoxShapeWithTextBasisDoc",
} as const;

/** The four, each with the axes it stands for, so one can be built from its name. */
const BOX_SHAPE_DEF_VARIANTS: ReadonlyArray<{
	name: string;
	autoHeight: boolean;
	textVerticalBasis: boolean;
}> = [
	{
		name: BOX_SHAPE_DEF_NAMES.fixedHeight,
		autoHeight: false,
		textVerticalBasis: false,
	},
	{
		name: BOX_SHAPE_DEF_NAMES.autoHeight,
		autoHeight: true,
		textVerticalBasis: false,
	},
	{
		name: BOX_SHAPE_DEF_NAMES.fixedHeightWithTextBasis,
		autoHeight: false,
		textVerticalBasis: true,
	},
	{
		name: BOX_SHAPE_DEF_NAMES.autoHeightWithTextBasis,
		autoHeight: true,
		textVerticalBasis: true,
	},
];

/**
 * The shared $def a box-compatible type extends.
 *
 * @param autoHeight - Whether it may omit its height and be sized from its text
 * @param textVerticalBasis - Whether it declares the body placement (`features.textVerticalBasis`)
 */
const boxShapeDefName = (
	autoHeight: boolean,
	textVerticalBasis: boolean,
): string => {
	if (textVerticalBasis) {
		return autoHeight
			? BOX_SHAPE_DEF_NAMES.autoHeightWithTextBasis
			: BOX_SHAPE_DEF_NAMES.fixedHeightWithTextBasis;
	}
	return autoHeight
		? BOX_SHAPE_DEF_NAMES.autoHeight
		: BOX_SHAPE_DEF_NAMES.fixedHeight;
};

/**
 * Shared style properties of a $def, as $refs into the style definitions.
 *
 * @param textVerticalBasis - Whether to add the body placement (TEXT_BODY_PROP_SOURCE), which only a type declaring the feature holds
 */
function buildStyleRefProps(
	textVerticalBasis: boolean,
): Record<string, JsonSchemaNode> {
	const properties: Record<string, JsonSchemaNode> = {};
	const sources = [
		...STYLE_PROP_SOURCES.map((source) => ({
			styleDef: source.styleDef,
			props: source.props(BOX_SHAPE_FEATURES),
		})),
		...(textVerticalBasis ? [TEXT_BODY_PROP_SOURCE] : []),
	];
	for (const source of sources) {
		for (const prop of source.props) {
			properties[prop] = {
				$ref: `#/$defs/${source.styleDef}/properties/${prop}`,
			};
		}
	}
	return properties;
}

/**
 * Assemble the $def a plain box shape extends (see isBoxShapeCompatible).
 *
 * @param autoHeight - Whether the shapes extending it may leave `height` out and be sized from their text
 * @param textVerticalBasis - Whether they declare the body placement, which adds `textVerticalBasis` to the properties
 */
function buildBoxShapeDef(
	autoHeight: boolean,
	textVerticalBasis: boolean,
): JsonSchemaNode {
	return {
		description: `Shared structure of the plain box shapes${autoHeight ? " that size themselves from their text when no height is given" : " that always state a height"}${textVerticalBasis ? " and measure their text against the region their own outline leaves clear" : ""}: rect geometry plus the Stroke / Fill / Text / Transform styles. Each concrete shape def pins \`type\` with a const.`,
		type: "object",
		required: buildRequiredProps("rect", autoHeight),
		additionalProperties: false,
		properties: {
			id: { description: "Unique identifier.", type: "string" },
			// No description here: the JSON language service surfaces the first
			// description it meets walking allOf, so one on the base would mask the
			// per-shape `Must be "..."` hover of the thin defs.
			type: { type: "string" },
			meta: { $ref: "#/$defs/MetaDoc" },
			x: { description: RECT_GEOMETRY_DESCRIPTIONS.x, type: "number" },
			y: { description: RECT_GEOMETRY_DESCRIPTIONS.y, type: "number" },
			width: {
				description: RECT_GEOMETRY_DESCRIPTIONS.width,
				type: "number",
				minimum: 0,
			},
			height: {
				description: autoHeight
					? `${RECT_GEOMETRY_DESCRIPTIONS.height} ${AUTO_HEIGHT_NOTE}`
					: RECT_GEOMETRY_DESCRIPTIONS.height,
				type: "number",
				minimum: 0,
			},
			...buildStyleRefProps(textVerticalBasis),
		},
	};
}

/**
 * Does this type's $def reduce to a shared box structure plus its own `type`
 * const — BoxShapeDoc's, or LabelBoxShapeDoc's for a `features.text: "label"`
 * type? True only when the full assembly would reproduce the shared structure
 * exactly: plain rect geometry, all four style groups enabled on their shared
 * defaults, and no handwritten property fragment.
 */
function isBoxShapeCompatible(
	type: string,
	features: ObjectDocDefinition["features"],
	defaults: Readonly<Record<string, unknown>>,
): boolean {
	// An `"innerLabel"` caption has no shared $def to extend: BoxShapeDoc gives it a
	// `verticalAlign` and LabelBoxShapeDoc a `labelFill`, neither of which it takes.
	// Nor has a type declaring fewer than both transform flags: BoxShapeDoc
	// carries the rotation, the flips and the aspect lock alike.
	const { turnAndFlip, aspectLock } = readTransformFeatures(features);
	if (
		features.geometry !== "rect" ||
		features.radius ||
		features.text === "innerLabel" ||
		!turnAndFlip ||
		!aspectLock
	) {
		return false;
	}
	if (Object.keys(propertyOverrides[type] ?? {}).length > 0) {
		return false;
	}
	return STYLE_PROP_SOURCES.every((source) => {
		if (!features[source.feature]) {
			return false;
		}
		const sharedProps = handwrittenDefs[source.styleDef].properties as Record<
			string,
			JsonSchemaNode
		>;
		return source.props(features).every((prop) => {
			const defaultValue = defaults[prop];
			return (
				defaultValue === undefined || defaultValue === sharedProps[prop].default
			);
		});
	});
}

/**
 * The thin $def of a box-compatible type: its description plus the `type` const.
 *
 * @param type - The type name, pinned as the `type` const
 * @param description - AI-facing prose of the shape, shown as the $def's own description
 * @param autoHeight - Whether it may leave `height` out, one of the two axes picking the shared $def it extends
 * @param textVerticalBasis - Whether it declares the body placement, the other axis
 */
function buildBoxShapeRefDef(
	type: string,
	description: string,
	autoHeight: boolean,
	textVerticalBasis: boolean,
): JsonSchemaNode {
	return buildThinShapeDef(
		type,
		description,
		boxShapeDefName(autoHeight, textVerticalBasis),
	);
}

/**
 * The thin $def of a type extending a shared structure: its description plus the
 * `type` const, over the shared $def named.
 *
 * @param type - The type name, pinned as the `type` const
 * @param description - AI-facing prose of the shape, shown as the $def's own description
 * @param sharedDefName - The $def it extends through allOf
 */
function buildThinShapeDef(
	type: string,
	description: string,
	sharedDefName: string,
): JsonSchemaNode {
	return {
		description,
		type: "object",
		allOf: [{ $ref: `#/$defs/${sharedDefName}` }],
		properties: {
			type: {
				description: `Must be "${type}".`,
				type: "string",
				const: type,
			},
		},
	};
}

/** Assemble one type's $def from its features / description / defaults. */
function buildShapeDef(
	type: string,
	definition: ObjectDocDefinition,
): JsonSchemaNode {
	const { features, description, defaults } = definition;
	if (!description || !defaults) {
		throw new Error(
			`Generating the $def for type "${type}" requires description and defaults`,
		);
	}
	if (!isGeneratableGeometry(features.geometry)) {
		throw new Error(
			`The $def for geometry "${features.geometry}" of type "${type}" cannot be generated mechanically (move it into a template)`,
		);
	}
	// The shared TextStyle def is the `"body"` vocabulary: `text` as rich text and
	// the emphasis fields with it. A source body takes neither (textStyleKeysOf),
	// so assembling one from those refs would publish eight fields the doc
	// validator rejects.
	if (features.text === "source") {
		throw new Error(
			`The $def for the source text of type "${type}" cannot be generated mechanically (move it into a template)`,
		);
	}
	// A path label is held in a nested `label` the shared TextStyle def has no
	// shape for, so its $def is the connector's handwritten template.
	if (features.text === "pathLabel") {
		throw new Error(
			`The $def for the path label of type "${type}" cannot be generated mechanically (move it into a template)`,
		);
	}

	const autoHeight = supportsAutoHeight(definition);

	if (isBoxShapeCompatible(type, features, defaults)) {
		return hasLabelFill(features.text)
			? buildThinShapeDef(type, description, LABEL_BOX_SHAPE_DEF_NAME)
			: buildBoxShapeRefDef(
					type,
					description,
					autoHeight,
					features.textVerticalBasis === true,
				);
	}

	const properties: Record<string, JsonSchemaNode> = {
		id: { description: "Unique identifier.", type: "string" },
		type: {
			description: `Must be "${type}".`,
			type: "string",
			const: type,
		},
		meta: { $ref: "#/$defs/MetaDoc" },
	};

	// Handwritten fragments replace a generated property of the same name; names
	// the generator does not emit (e.g. callout's tail) go right after meta,
	// matching the current schema order. A fragment left unapplied (e.g. a style
	// property the shape's features don't enable) is a config error.
	const overrides = propertyOverrides[type] ?? {};
	const unappliedOverrideNames = new Set(Object.keys(overrides));
	const withOverride = (
		name: string,
		generatedNode: JsonSchemaNode,
	): JsonSchemaNode => {
		const override = overrides[name];
		if (!override) {
			return generatedNode;
		}
		unappliedOverrideNames.delete(name);
		return override;
	};
	const geometryProps = buildGeometryProps(
		features.geometry,
		defaults,
		autoHeight,
	);
	// The names this assembly emits, so a fragment for anything else (callout's
	// tail, the block text's own fields) is placed rather than left unapplied.
	// Taken from the geometry actually built: a field the type stores outside its
	// geometry (`text`'s block width) shares a name with one another geometry
	// generates, and only the emitting geometry may claim it.
	const generatedPropNames = new Set<string>([
		...Object.keys(geometryProps),
		...(features.radius ? ["rx"] : []),
		...STYLE_PROP_SOURCES.filter((source) => features[source.feature]).flatMap(
			(source) => source.props(features),
		),
		...(features.textVerticalBasis ? TEXT_BODY_PROP_SOURCE.props : []),
		...(hasLabelFill(features.text) ? LABEL_TEXT_PROP_SOURCE.props : []),
	]);
	for (const [name, node] of Object.entries(overrides)) {
		if (!generatedPropNames.has(name)) {
			properties[name] = node;
			unappliedOverrideNames.delete(name);
		}
	}

	for (const [name, node] of Object.entries(geometryProps)) {
		properties[name] = withOverride(name, node);
	}

	if (features.radius) {
		if (defaults.rx === undefined) {
			throw new Error(`Type "${type}" declares radius but has no defaults.rx`);
		}
		properties.rx = withOverride("rx", {
			description: `Corner radius (SVG rx). Default: ${formatDefaultValue(defaults.rx)}`,
			type: "number",
			minimum: 0,
			default: defaults.rx,
		});
	}

	const styleSources = [
		...STYLE_PROP_SOURCES.filter((source) => features[source.feature]).map(
			(source) => ({
				styleDef: source.styleDef,
				props: source.props(features),
			}),
		),
		...(features.textVerticalBasis ? [TEXT_BODY_PROP_SOURCE] : []),
		...(hasLabelFill(features.text) ? [LABEL_TEXT_PROP_SOURCE] : []),
	];
	for (const source of styleSources) {
		const sharedDef = handwrittenDefs[source.styleDef];
		const sharedProps = sharedDef.properties as Record<string, JsonSchemaNode>;
		for (const prop of source.props) {
			const sharedNode = sharedProps[prop];
			const defaultValue = defaults[prop];
			const generatedNode =
				defaultValue !== undefined && defaultValue !== sharedNode.default
					? buildDefaultOverrideNode(sharedNode, defaultValue)
					: { $ref: `#/$defs/${source.styleDef}/properties/${prop}` };
			properties[prop] = withOverride(prop, generatedNode);
		}
	}

	if (unappliedOverrideNames.size > 0) {
		throw new Error(
			`The propertyOverrides of type "${type}" contain properties with nothing to apply to: ${[...unappliedOverrideNames].join(", ")}`,
		);
	}

	return {
		description,
		type: "object",
		required: buildRequiredProps(features.geometry, autoHeight),
		additionalProperties: false,
		properties,
	};
}

/**
 * Fail generation when a handwritten $def disagrees with the parser about whether
 * the type may leave `height` out. Nothing derives a template, so the two would
 * otherwise drift apart silently — an editor marking a document the parser opens,
 * or taking one it refuses.
 */
function assertTemplateHeightRequirement(
	type: string,
	defName: string,
	definition: ObjectDocDefinition,
): void {
	const required = handwrittenDefs[defName].required;
	// Only a rect-geometry type stores a height for the two to disagree about.
	if (definition.features.geometry !== "rect" || !Array.isArray(required)) {
		return;
	}
	const requiresHeight = required.includes("height");
	if (requiresHeight === supportsAutoHeight(definition)) {
		throw new Error(
			`The handwritten $def "${defName}" ${requiresHeight ? "requires" : "does not require"} height, but type "${type}" ${requiresHeight ? "sizes itself from its text" : "has no text region to size itself from"} (templates/handwrittenDefs.json)`,
		);
	}
}

/**
 * Fail generation when a handwritten $def disagrees with the type's definition
 * about what its text may hold. The ops write runs into a text that takes them,
 * so a template holding `text` to a plain string has to be matched by a type that
 * takes none (`features.text: "source"`), and the other way round. A source
 * type additionally carries no emphasis typography, the syntax of its language
 * being what sets that, so a template offering those fields would complete a
 * document the doc validator rejects.
 */
function assertTemplateTextShape(
	type: string,
	defName: string,
	definition: ObjectDocDefinition,
): void {
	const properties = handwrittenDefs[defName].properties as
		Record<string, JsonSchemaNode> | undefined;
	const textProperty = properties?.text;
	if (textProperty === undefined) {
		return;
	}
	const isPlainStringText = textProperty.type === "string";
	const takesNoRuns = definition.features.text === "source";
	if (isPlainStringText !== takesNoRuns) {
		throw new Error(
			`The handwritten $def "${defName}" holds text to ${isPlainStringText ? "a plain string" : "rich text"}, but type "${type}" ${takesNoRuns ? "refuses" : "takes"} text runs (templates/handwrittenDefs.json, features.text)`,
		);
	}
	if (definition.features.text !== "source") {
		return;
	}
	const offeredEmphasisKeys = TEXT_EMPHASIS_STYLE_KEYS.filter(
		(key) => properties?.[key] !== undefined,
	);
	if (offeredEmphasisKeys.length > 0) {
		throw new Error(
			`The handwritten $def "${defName}" offers ${offeredEmphasisKeys.join(", ")}, but type "${type}" writes its body in a source language whose own syntax carries the emphasis (templates/handwrittenDefs.json, features.text "source")`,
		);
	}
}

/**
 * Fail generation when the handwritten LabelBoxShapeDoc has drifted from the
 * structure it stands for: BoxShapeDoc's (the always-a-height variant, a caption
 * never sizing its box) with the text styling a `"label"` text takes
 * (textStyleKeysOf) and the caption's own fields (LABEL_TEXT_KEYS) — the same
 * properties, in the same order, the shared ones as the same nodes.
 */
function assertLabelBoxShapeDef(): void {
	const labelBoxShape = handwrittenDefs[LABEL_BOX_SHAPE_DEF_NAME];
	const boxShape = buildBoxShapeDef(false, false);
	const labelTextKeys = new Set<string>(LABEL_TEXT_KEYS);
	const boxProps = boxShape.properties as Record<string, JsonSchemaNode>;
	const labelProps = labelBoxShape.properties as Record<string, JsonSchemaNode>;
	const takenBoxPropNames = Object.keys(boxProps).filter(
		(name) =>
			!TEXT_SLOT_STYLE_KEYS.includes(name as never) ||
			textStyleKeysOf("label").includes(name as never),
	);
	const sharedPropNames = Object.keys(labelProps).filter(
		(name) => !labelTextKeys.has(name),
	);
	const sharedPropsMatch =
		JSON.stringify(sharedPropNames) === JSON.stringify(takenBoxPropNames) &&
		takenBoxPropNames.every(
			(name) =>
				JSON.stringify(labelProps[name]) === JSON.stringify(boxProps[name]),
		);
	if (
		!sharedPropsMatch ||
		!LABEL_TEXT_KEYS.every((name) => name in labelProps) ||
		JSON.stringify(labelBoxShape.required) !==
			JSON.stringify(boxShape.required) ||
		labelBoxShape.additionalProperties !== false
	) {
		throw new Error(
			`The handwritten $def "${LABEL_BOX_SHAPE_DEF_NAME}" has drifted from BoxShapeDoc less the styling a "label" text does not take, plus ${LABEL_TEXT_KEYS.join(", ")} (templates/handwrittenDefs.json)`,
		);
	}
}

const UNION_COMMENT =
	'Branches are tagged by the "type" field; each branch pins it with a const, which is what selects the matching branch.';

/** The $def of the document a `canvas` object holds under `doc`. */
const NESTED_DOCUMENT_DEF_NAME = "NestedDocument";

/** {@link NESTED_DOCUMENT_DEF_NAME}'s counterpart of AnyObjectDoc. */
const NESTED_ANY_OBJECT_DEF_NAME = "NestedAnyObjectDoc";

/** {@link NESTED_DOCUMENT_DEF_NAME}'s counterpart of GroupChildDoc. */
const NESTED_GROUP_CHILD_DEF_NAME = "NestedGroupChildDoc";

/**
 * One run of a paragraph's text: the fields of TextRun a paragraph's run holds
 * (PARAGRAPH_TEXT_RUN_KEYS), each a $ref into that def where their prose is written
 * once.
 */
function buildParagraphTextRunDef(): JsonSchemaNode {
	const { required, additionalProperties } = handwrittenDefs.TextRun;
	return {
		description:
			"One stretch of a paragraph's text: a TextRun without `fontSize` and `fontFamily`, which the paragraph's `kind` decides.",
		type: "object",
		required,
		additionalProperties,
		properties: Object.fromEntries(
			PARAGRAPH_TEXT_RUN_KEYS.map((key) => [
				key,
				{ $ref: `#/$defs/TextRun/properties/${key}` },
			]),
		),
	};
}

/**
 * The $def a type is referred to by inside a nested document: a type holding
 * children has a counterpart whose children are the nested document's (see
 * {@link buildNestedParentDef}), so a `canvas` is refused at every depth there.
 */
function nestedDocDefName(
	type: CanonicalType,
	definition: ObjectDocDefinition,
): string {
	return holdsChildren(definition.features)
		? `Nested${docDefName(type)}`
		: docDefName(type);
}

/**
 * A type holding children, as a nested document holds it: the same $def with its
 * children taken from {@link NESTED_GROUP_CHILD_DEF_NAME} instead of GroupChildDoc.
 *
 * @param defName - The $def it is copied from, which must take its children from GroupChildDoc
 * @param def - That $def
 */
function buildNestedParentDef(
	defName: string,
	def: JsonSchemaNode,
): JsonSchemaNode {
	const properties = def.properties as Record<string, JsonSchemaNode>;
	const children = properties.children;
	if (
		(children?.items as JsonSchemaNode | undefined)?.$ref !==
		"#/$defs/GroupChildDoc"
	) {
		throw new Error(
			`The $def "${defName}" holds children but takes them from somewhere other than GroupChildDoc, so its nested-document counterpart cannot be derived`,
		);
	}
	return {
		...def,
		properties: {
			...properties,
			children: {
				...children,
				items: { $ref: `#/$defs/${NESTED_GROUP_CHILD_DEF_NAME}` },
			},
		},
	};
}

/**
 * The document a `canvas` object holds: the root template's own structure, its
 * `root` that of a drawing alone (the template's `then` branch: a page is never
 * nested) and taking {@link NESTED_ANY_OBJECT_DEF_NAME} instead of AnyObjectDoc.
 */
function buildNestedDocumentDef(): JsonSchemaNode {
	const properties = rootTemplate.properties as Record<string, JsonSchemaNode>;
	const drawingRoot = (properties.root.then ?? {}) as JsonSchemaNode;
	if (
		(drawingRoot.items as JsonSchemaNode | undefined)?.$ref !==
		"#/$defs/AnyObjectDoc"
	) {
		throw new Error(
			"The root template's `root` has no `then` branch taking its items from AnyObjectDoc, so the nested document cannot be derived (templates/rootTemplate.json)",
		);
	}
	return {
		description:
			"A whole document held by a `canvas` object: the same fields as the file's own document, in a coordinate space of its own. Its `root` holds no `canvas`, at any depth (one level only). `view.open` and `view.scroll` are accepted and ignored while it is shown in its frame.",
		type: rootTemplate.type,
		required: rootTemplate.required,
		additionalProperties: rootTemplate.additionalProperties,
		properties: {
			...properties,
			root: {
				description: drawingRoot.description,
				type: properties.root.type,
				items: { $ref: `#/$defs/${NESTED_ANY_OBJECT_DEF_NAME}` },
			},
		},
	};
}

/**
 * Assemble and return the whole jiscribe.schema.json: shape $defs are generated
 * from features, while the special types, shared styles, and connector cluster
 * come verbatim from the handwritten templates. The unions and OwnerRef's
 * connectable enumeration are derived from the manifest.
 */
export function generateSchema(
	manifest: ReadonlyMap<CanonicalType, ObjectDocDefinition>,
): JsonSchemaNode {
	const defs: Record<string, JsonSchemaNode> = {};

	defs.AnyObjectDoc = {
		description:
			"Any placeable object at the top level of 'root'. Connectors are allowed here.",
		oneOf: DRAWING_TYPE_ORDER.map((type) => ({
			$ref: `#/$defs/${docDefName(type)}`,
		})),
		$comment: UNION_COMMENT,
	};
	defs.GroupChildDoc = {
		description:
			"Objects allowed inside a group's children. Connectors are top-level only (root), so they are excluded here.",
		oneOf: DRAWING_TYPE_ORDER.filter((type) => type !== "connector").map(
			(type) => ({ $ref: `#/$defs/${docDefName(type)}` }),
		),
		$comment: UNION_COMMENT,
	};

	for (const type of CANONICAL_TYPE_ORDER) {
		const defName = docDefName(type);
		if (TEMPLATE_DEF_TYPES.has(type)) {
			defs[defName] = handwrittenDefs[defName];
			assertTemplateHeightRequirement(type, defName, manifest.get(type)!);
			assertTemplateTextShape(type, defName, manifest.get(type)!);
			continue;
		}
		defs[defName] = buildShapeDef(type, manifest.get(type)!);
	}

	// The document a `canvas` holds, with unions of their own that leave out every
	// type holding a nested document, and a counterpart of each type holding
	// children whose children are those of the nested document.
	const nestedDocumentTypes = DRAWING_TYPE_ORDER.filter(
		(type) => !holdsNestedDoc(manifest.get(type)!.features),
	);
	defs[NESTED_DOCUMENT_DEF_NAME] = buildNestedDocumentDef();
	defs[NESTED_ANY_OBJECT_DEF_NAME] = {
		description:
			"Any placeable object at the top level of a nested document's 'root': what AnyObjectDoc allows, less a `canvas`.",
		oneOf: nestedDocumentTypes.map((type) => ({
			$ref: `#/$defs/${nestedDocDefName(type, manifest.get(type)!)}`,
		})),
		$comment: UNION_COMMENT,
	};
	defs[NESTED_GROUP_CHILD_DEF_NAME] = {
		description:
			"Objects allowed inside a group's children in a nested document: what GroupChildDoc allows, less a `canvas`.",
		oneOf: nestedDocumentTypes
			.filter((type) => type !== "connector")
			.map((type) => ({
				$ref: `#/$defs/${nestedDocDefName(type, manifest.get(type)!)}`,
			})),
		$comment: UNION_COMMENT,
	};
	for (const type of nestedDocumentTypes) {
		const definition = manifest.get(type)!;
		if (holdsChildren(definition.features)) {
			defs[nestedDocDefName(type, definition)] = buildNestedParentDef(
				docDefName(type),
				defs[docDefName(type)],
			);
		}
	}

	const connectables = DRAWING_TYPE_ORDER.filter(
		(type) => manifest.get(type)!.features.connectable,
	);
	const nonConnectables = DRAWING_TYPE_ORDER.filter(
		(type) => !manifest.get(type)!.features.connectable,
	);
	const endpointDefNames = [
		"EndpointRef",
		"OwnedEndpointRef",
		"FreeEndpointRef",
		"OwnerRef",
		"CenterAnchorSpec",
		"ConnectPointAnchorSpec",
		"EdgeAnchorSpec",
		"FreeAnchorSpec",
		"ConnectPointId",
		"Point",
	];
	for (const defName of endpointDefNames) {
		defs[defName] = handwrittenDefs[defName];
	}
	defs.OwnerRef = {
		...handwrittenDefs.OwnerRef,
		description: `Reference to an object on the canvas by ID. The referenced object must be connectable: ${connectables.join(" / ")} (NOT ${nonConnectables.join(" / ")}).`,
	};

	const sharedStructureDefNames = [
		"PolyVertex",
		"MetaDoc",
		"StrokeStyle",
		"FillStyle",
		"TextStyle",
		"TextRun",
		"TransformStyle",
	];
	for (const defName of sharedStructureDefNames) {
		defs[defName] = handwrittenDefs[defName];
	}
	defs.ParagraphTextRun = buildParagraphTextRunDef();
	// Only the combinations some shape def extends: with four of them and the
	// shipped set using three, publishing all four would put a structure in the
	// schema that no shape has.
	const extendedDefNames = new Set(
		Object.values(defs).flatMap((def) =>
			((def.allOf ?? []) as JsonSchemaNode[]).flatMap((branch) =>
				typeof branch.$ref === "string"
					? [branch.$ref.replace("#/$defs/", "")]
					: [],
			),
		),
	);
	for (const variant of BOX_SHAPE_DEF_VARIANTS) {
		if (extendedDefNames.has(variant.name)) {
			defs[variant.name] = buildBoxShapeDef(
				variant.autoHeight,
				variant.textVerticalBasis,
			);
		}
	}
	// Published whether or not a type extends it: every `"label"` type's $def
	// refers to its `labelFill` node.
	assertLabelBoxShapeDef();
	defs[LABEL_BOX_SHAPE_DEF_NAME] = handwrittenDefs[LABEL_BOX_SHAPE_DEF_NAME];

	const enumDefNames = [
		"StrokeDashType",
		"TextAlign",
		"VerticalAlign",
		"TextVerticalBasis",
		"ArrowType",
	];
	for (const defName of enumDefNames) {
		defs[defName] = handwrittenDefs[defName];
	}

	return {
		...rootTemplate,
		$comment:
			"GENERATED FILE — shape $defs and unions are generated from the shape manifest by `pnpm generate:schema` (packages/doc-schema). Edit shape descriptions in the ObjectDocDefinition entries, and the handwritten parts under packages/doc-schema/generator/templates/.",
		$defs: defs,
	};
}

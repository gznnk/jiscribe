import { NestedCanvasObjectFactory } from "./canvas/NestedCanvasObjectFactory";
import { validateNestedCanvasDoc } from "./canvas/validateNestedCanvasDoc";
import { validateConnectorDoc } from "./connector/validateConnectorDoc";
import { calcEllipseTextRegion } from "./ellipse/calcEllipseTextRegion";
import { EllipseObjectFactory } from "./ellipse/EllipseObjectFactory";
import { validateEllipseDoc } from "./ellipse/validateEllipseDoc";
import { validateGroupDoc } from "./group/validateGroupDoc";
import { validateImageDoc } from "./image/validateImageDoc";
import { validatePageDoc } from "./page/validatePageDoc";
import { validateParagraphDoc } from "./paragraph/validateParagraphDoc";
import { PolygonObjectFactory } from "./polygon/PolygonObjectFactory";
import { validatePolygonDoc } from "./polygon/validatePolygonDoc";
import { PolylineObjectFactory } from "./polyline/PolylineObjectFactory";
import { validatePolylineDoc } from "./polyline/validatePolylineDoc";
import { RectObjectFactory } from "./rect/RectObjectFactory";
import { validateRectDoc } from "./rect/validateRectDoc";
import { validateSvgDoc } from "./svg/validateSvgDoc";
import { calcTextDocBounds } from "./text/calcTextDocBounds";
import { TextObjectFactory } from "./text/TextObjectFactory";
import { validateTextDoc } from "./text/validateTextDoc";
import {
	CONNECTOR_DOC_DEFAULTS,
	CONNECTOR_EXTRA_KEYS,
	CONNECTOR_LABEL_DEFAULTS,
	CONNECTOR_LABEL_TEXT_SLOT_ID,
	ConnectorFeatures,
} from "../../model/objects/connector/ConnectorDoc";
import {
	ELLIPSE_DOC_DEFAULTS,
	EllipseFeatures,
} from "../../model/objects/primitives/EllipseDoc";
import {
	GROUP_EXTRA_KEYS,
	GroupFeatures,
} from "../../model/objects/primitives/GroupDoc";
import {
	IMAGE_EXTRA_KEYS,
	ImageFeatures,
} from "../../model/objects/primitives/ImageDoc";
import {
	NESTED_CANVAS_DOC_DEFAULTS,
	NESTED_CANVAS_EXTRA_KEYS,
	NestedCanvasFeatures,
} from "../../model/objects/primitives/NestedCanvasDoc";
import {
	PAGE_EXTRA_KEYS,
	PageFeatures,
} from "../../model/objects/primitives/PageDoc";
import {
	PARAGRAPH_EXTRA_KEYS,
	ParagraphFeatures,
} from "../../model/objects/primitives/ParagraphDoc";
import {
	POLYGON_DOC_DEFAULTS,
	PolygonFeatures,
} from "../../model/objects/primitives/PolygonDoc";
import {
	POLYLINE_DOC_DEFAULTS,
	PolylineFeatures,
} from "../../model/objects/primitives/PolylineDoc";
import {
	RECT_DOC_DEFAULTS,
	RectFeatures,
} from "../../model/objects/primitives/RectDoc";
import {
	SVG_EXTRA_KEYS,
	SvgFeatures,
} from "../../model/objects/primitives/SvgDoc";
import {
	TEXT_DOC_DEFAULTS,
	TEXT_EXTRA_KEYS,
	TextFeatures,
} from "../../model/objects/primitives/TextDoc";
import type { ObjectDocDefinition } from "../../plugin/ObjectDocDefinition";
import { calcFullBoxTextRegion } from "../../rules/text/block/calcFullBoxTextRegion";

/**
 * One {@link ObjectDocDefinition} per built-in object type — the single source of
 * truth for the headless (doc) layer of the built-ins. The UI table
 * (`BUILTIN_OBJECT_DEFINITIONS`) spreads each entry and adds its render/interaction
 * fields, but for `page` and `paragraph`, which `<Canvas>` shows as text and not as
 * objects of a canvas, and
 * `resolveDocDefinitions` uses them verbatim as the default preset
 * that `createCanvasParser` / `createDocOps` fall back to.
 *
 * When adding a new built-in type, add its entry here (otherwise parse-time
 * structure validation and connectability checks report it as unknown). `factory`
 * is present only for types created programmatically (group / connector / svg /
 * image / page / paragraph have none).
 *
 * `textRegion` is declared by every type that holds text: it is what a headless
 * overflow check measures against (`@jiscribe/doc-tools`), and the UI table
 * registers the same calculator, so the two cannot drift. The types carrying no
 * text at all (group / polygon / polyline / svg / image / canvas / page) leave it out,
 * and so do the connector, whose label lies along its routed path rather than in a
 * box, and the paragraph, which has no box for its text to overflow.
 *
 * `bounds` is declared by every `geometry: "point"` type — text alone among the
 * built-ins — a doc of one storing no size for anything to read instead. It is
 * built on the same measurement that type's `factory` places by, so a new shape
 * lands on the box a saved one is measured by.
 *
 * `description` / `summary` / `defaults` feed the generated JSON schema and AI docs
 * (`pnpm generate:schema`); types whose schema `$def` is a handwritten template
 * (group / connector / svg / image / canvas / polyline / polygon / page / paragraph)
 * carry no `description`.
 * `defaults` is declared past that whenever the type has creation defaults to
 * state at all, the draw-time style registries reading the very same field
 * (ObjectShapeStyleDefaultsRegistry); only group, svg, image, page and paragraph
 * leave it out.
 */
export const builtinObjectDocDefinitions = {
	rect: {
		features: RectFeatures,
		validateDoc: validateRectDoc,
		factory: RectObjectFactory,
		defaults: RECT_DOC_DEFAULTS,
		textRegion: calcFullBoxTextRegion,
		description: "Rectangle shape.",
		summary: "general-purpose node / label box",
	},
	ellipse: {
		features: EllipseFeatures,
		validateDoc: validateEllipseDoc,
		factory: EllipseObjectFactory,
		defaults: ELLIPSE_DOC_DEFAULTS,
		textRegion: calcEllipseTextRegion,
		description: "Ellipse (oval) shape.",
		summary: "ellipse / oval node (center-based geometry)",
	},
	text: {
		features: TextFeatures,
		validateDoc: validateTextDoc,
		extraKeys: TEXT_EXTRA_KEYS,
		factory: TextObjectFactory,
		defaults: TEXT_DOC_DEFAULTS,
		bounds: calcTextDocBounds,
		// The box comes from the text either way — measured whole in the label
		// layout, wrapped in the stored width in the block one — so nothing can
		// overflow it; the declaration says where the text sits in the box it
		// comes to.
		textRegion: calcFullBoxTextRegion,
		description:
			'Standalone text with no box drawn around it. `x` / `y` are the top-left of the text; its width and height are measured from the content, so they are not stored and growing text extends to the right and down. Under `rotation` or a flip, "right and down" means the shape\'s own axes, `x` / `y` staying put. Set `textLayout: "block"` with a `width` for body copy instead: the text then wraps inside that width, and only the height stays measured.',
		summary: "bare text label / annotation",
	},
	group: {
		features: GroupFeatures,
		validateDoc: validateGroupDoc,
		extraKeys: GROUP_EXTRA_KEYS,
		summary: "container of child objects",
	},
	polygon: {
		features: PolygonFeatures,
		validateDoc: validatePolygonDoc,
		factory: PolygonObjectFactory,
		defaults: POLYGON_DOC_DEFAULTS,
		summary: "closed shape from points",
	},
	polyline: {
		features: PolylineFeatures,
		validateDoc: validatePolylineDoc,
		factory: PolylineObjectFactory,
		defaults: POLYLINE_DOC_DEFAULTS,
		summary: "open line",
	},
	connector: {
		features: ConnectorFeatures,
		validateDoc: validateConnectorDoc,
		extraKeys: CONNECTOR_EXTRA_KEYS,
		defaults: CONNECTOR_DOC_DEFAULTS,
		// `fontFamily` is left out as the registry leaves it out of every type's
		// (ObjectTextStyleDefaultsRegistry).
		textSlotStyleDefaults: {
			byTextSlot: {
				[CONNECTOR_LABEL_TEXT_SLOT_ID]: {
					fontColor: CONNECTOR_LABEL_DEFAULTS.fontColor,
					fontSize: CONNECTOR_LABEL_DEFAULTS.fontSize,
					fontWeight: CONNECTOR_LABEL_DEFAULTS.fontWeight,
					fontStyle: CONNECTOR_LABEL_DEFAULTS.fontStyle,
					textDecoration: CONNECTOR_LABEL_DEFAULTS.textDecoration,
					textAlign: CONNECTOR_LABEL_DEFAULTS.textAlign,
				},
			},
		},
		summary: "edge / arrow between objects",
	},
	svg: {
		features: SvgFeatures,
		validateDoc: validateSvgDoc,
		extraKeys: SVG_EXTRA_KEYS,
		summary: "raw SVG escape hatch (opaque box)",
	},
	image: {
		features: ImageFeatures,
		validateDoc: validateImageDoc,
		extraKeys: IMAGE_EXTRA_KEYS,
		summary:
			"picture file (raster or SVG) under the .jis directory (opaque box)",
	},
	canvas: {
		features: NestedCanvasFeatures,
		validateDoc: validateNestedCanvasDoc,
		extraKeys: NESTED_CANVAS_EXTRA_KEYS,
		factory: NestedCanvasObjectFactory,
		defaults: NESTED_CANVAS_DOC_DEFAULTS,
		summary: "frame holding a whole nested document, drawn scaled to fit",
	},
	page: {
		features: PageFeatures,
		validateDoc: validatePageDoc,
		extraKeys: PAGE_EXTRA_KEYS,
		summary:
			"page of text holding paragraphs, the only entry of its file's root",
	},
	paragraph: {
		features: ParagraphFeatures,
		validateDoc: validateParagraphDoc,
		extraKeys: PARAGRAPH_EXTRA_KEYS,
		summary: "paragraph, heading or list item of a page",
	},
} satisfies Readonly<Record<string, ObjectDocDefinition>>;

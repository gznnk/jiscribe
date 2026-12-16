import type { Point } from "@jiscribe/geometry";
import type { Prettify } from "@jiscribe/utility-types";

import type { FillStyleDoc } from "../base/FillStyleDoc";
import { DEFAULT_STROKE_WIDTH } from "../base/StrokeStyleDoc";
import type { StrokeStyleDoc } from "../base/StrokeStyleDoc";
import type { ConnectorRouting } from "../types/ConnectorRouting";
import type { CreateObjectType } from "../types/CreateObjectType";
import type { EndpointRef } from "../types/EndpointRef";
import type { ObjectFeatures } from "../types/ObjectFeatures";
import { DEFAULT_FONT_FAMILY } from "../types/text/CanvasFontFamily";
import { TEXT_INLINE_STYLE_KEYS } from "../types/text/InlineTextStyle";
import type { RichText } from "../types/text/RichText";
import type { TextSlotStyle } from "../types/text/TextSlot";
import { AUTO_COLOR } from "../utils/autoColor";
import { exhaustiveKeysOf } from "../utils/exhaustiveKeys";

/** Feature descriptor for the connector object type (poly geometry, strokeable, arrow ends, its label a `"pathLabel"` text, not connectable). */
export const ConnectorFeatures = {
	type: "connector",
	geometry: "poly",
	stroke: true,
	arrow: true,
	text: "pathLabel",
	connectable: false,
} as const satisfies ObjectFeatures;

/**
 * The id of the one text slot a connector holds, its label's: the key the
 * canvas state holds the label under (`ConnectorState.text`), the part id of
 * the `"textSlot"` pick that names it, and the slot its text-style defaults are
 * declared for (builtinObjectDocDefinitions).
 */
export const CONNECTOR_LABEL_TEXT_SLOT_ID = "label";

/**
 * Creation defaults of a connector, sitting where every other type's do
 * (`RECT_DOC_DEFAULTS` and friends) and reached through the type's `defaults`
 * (builtinObjectDocDefinitions).
 *
 * Only the style the type adopts is stated. Geometry and endpoints are never
 * defaulted: `source` / `target` are what the caller is creating, and `points`
 * is the route the engine chooses when nothing is stored. Arrow ends are not
 * here either — a connector drawn by dragging takes one from the gesture
 * (ConnectionAnchorEventHandler), while one created through the doc-ops
 * (`ops/connectors`) deliberately gets none.
 */
export const CONNECTOR_DOC_DEFAULTS: Required<
	Pick<ConnectorDoc, "type" | "stroke" | "strokeWidth">
> = {
	type: "connector",
	stroke: AUTO_COLOR,
	strokeWidth: DEFAULT_STROKE_WIDTH,
};

/**
 * The style fields of a connector's label text ({@link ConnectorLabel}): a slot's
 * whole typography less `verticalAlign`, the box being sized from its text so
 * there is no slack to place the block in. The same set
 * `textStyleKeysOf("pathLabel")` answers, as a literal tuple so that
 * {@link ConnectorLabel} can be typed by it.
 */
export const CONNECTOR_LABEL_TEXT_STYLE_KEYS = exhaustiveKeysOf<
	Omit<TextSlotStyle, "verticalAlign">
>()(["textAlign", ...TEXT_INLINE_STYLE_KEYS] as const);

/**
 * Annotation (label) attached to a connector.
 *
 * Held as a **single nested object** (`features.text: "pathLabel"`), distinct from a shape's body
 * text, which a root-form type spells out flat on the object (TextStyleDoc): `position` / `offset`,
 * which describe placement along the path, are connector-specific and we want the structure to make
 * ownership explicit. The text is styled as a shape's body is, in runs over part of it and with
 * {@link CONNECTOR_LABEL_TEXT_STYLE_KEYS} over the whole, but without `verticalAlign`.
 *
 * A label whose text has no characters is equivalent to "none" and is removed on save.
 *
 * Background and border borrow the same vocabulary as shapes (`fill` / `stroke` / `strokeWidth`).
 * When `fill` is omitted, the knockout that hides the line is kept, in the document's `background` when it
 * is opaque, otherwise the theme's canvas colour, with the fill of any frame the label's center lies in (a
 * container, an AWS group) over the whole box;
 * when `strokeWidth` is omitted, there is no border.
 */
export type ConnectorLabel = Pick<
	TextSlotStyle,
	(typeof CONNECTOR_LABEL_TEXT_STYLE_KEYS)[number]
> &
	Pick<FillStyleDoc, "fill"> &
	Pick<StrokeStyleDoc, "stroke" | "strokeWidth" | "strokeDashType"> & {
		/** The label's text; the run form only when part of it is styled on its own (RichText). No characters means hidden (no label). */
		text: RichText;
		/** Position along the path, as a ratio from 0 (source) to 1 (target); omitted means {@link CONNECTOR_LABEL_DEFAULTS}. */
		position?: number;
		/** Signed offset perpendicular to the path (world units); omitted means {@link CONNECTOR_LABEL_DEFAULTS}. */
		offset?: number;
	};

/**
 * Field names a label may carry. Borrowed from three vocabularies and its own two
 * placement fields, so the list is tied to {@link ConnectorLabel} rather than to
 * any of them: a name outside it is a value the next save drops (validateDocKeys).
 */
export const CONNECTOR_LABEL_KEYS = exhaustiveKeysOf<ConnectorLabel>()([
	"text",
	"position",
	"offset",
	"fontColor",
	"fontFamily",
	"fontSize",
	"fontWeight",
	"fontStyle",
	"textDecoration",
	"highlight",
	"link",
	"code",
	"textAlign",
	"fill",
	"stroke",
	"strokeWidth",
	"strokeDashType",
] as const);

/**
 * What an omitted {@link ConnectorLabel} field means to whoever reads the label.
 *
 * Distinct from {@link CONNECTOR_DOC_DEFAULTS}, which is what a newly created
 * connector is *written* with: nothing here is ever stored. A reader substitutes
 * these for keys that are not in the document, so a label reads the same outside
 * the canvas (doc-tools, the MCP tools, the AI docs) as inside it.
 *
 * Only the keys a reader has to resolve are here. `text` has no default (a label
 * without it does not exist), and `fill` / `stroke` / `strokeWidth` are absent on
 * purpose — omitting those means "no border" and "keep the knockout", which is a
 * behaviour rather than a value to substitute (see {@link ConnectorLabel}).
 */
export const CONNECTOR_LABEL_DEFAULTS: Required<
	Pick<
		ConnectorLabel,
		| "fontColor"
		| "fontSize"
		| "fontFamily"
		| "fontWeight"
		| "fontStyle"
		| "textDecoration"
		| "textAlign"
		| "position"
		| "offset"
	>
> = {
	fontColor: AUTO_COLOR,
	fontSize: 16,
	fontFamily: DEFAULT_FONT_FAMILY,
	fontWeight: "normal",
	fontStyle: "normal",
	textDecoration: "none",
	textAlign: "center",
	position: 0.5,
	offset: 0,
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
declare const ConnectorDocBrand: unique symbol;

/**
 * Doc for a connector (connection line).
 *
 * Semantics of `points`: the route's **own vertices** — the corners the line bends at — in
 * source → target order, in world coordinates. Endpoint coordinates are not included (the source of
 * truth for endpoints is the `source` / `target` EndpointRef, and owned anchors are dynamically
 * resolved at render time). Empty means the path is the engine's to choose.
 *
 * Non-empty, `points` **is** the path under either line shape: the drawn corners are exactly the
 * stored ones. Only the vertex next to each endpoint is adjusted while an endpoint moves, sliding
 * along to keep its segment axis-aligned (`alignVertexPath`); when the operation commits, that
 * adjusted list is written back here (`reconcileConnectorVertices`), so at rest the stored list
 * always matches what is drawn. Nothing else is corrected — a shape dragged across the route is
 * crossed, and a route folded back on itself stays folded. Use ResetConnectorRouteCommand to hand
 * the path back to the engine.
 *
 * Unlike polyline/polygon — whose `points` *is* the shape and is required — a connector's waypoints
 * are optional here (unspecified means none). The shared `Poly` geometry types them as required, so
 * we override just this key back to optional; `ConnectorMapper` normalizes an absent value to `[]`,
 * keeping `ConnectorState.points` always present (Doc optional → State required).
 */
export type ConnectorDoc = Prettify<
	Omit<
		CreateObjectType<
			typeof ConnectorFeatures,
			typeof ConnectorDocBrand,
			{
				source: EndpointRef;
				target: EndpointRef;
				routing?: ConnectorRouting;
				/** Annotation on the connector. Omitted means no label. */
				label?: ConnectorLabel;
			}
		>,
		"points"
	> & {
		/** The route's vertices (source → target). Omitted means the engine routes the whole path. */
		points?: Point[];
	}
>;

/**
 * Doc fields connector carries beyond the ones its features imply
 * (see ObjectDocDefinition.extraKeys). `points` is not among them: the poly geometry
 * already accounts for it.
 */
export const CONNECTOR_EXTRA_KEYS = [
	"source",
	"target",
	"routing",
	"label",
] as const satisfies readonly (keyof ConnectorDoc)[];

import {
	builtinObjectDocDefinitions,
	type ObjectDocDefinition,
	PageOnlyObjectTypes,
} from "@jiscribe/doc";
import { standardDocPlugins } from "@jiscribe/standard-shapes/doc";

/**
 * Total order of the types shipped in the official schema and AI docs. The
 * $defs ordering follows it, and so do the schema unions (AnyObjectDoc /
 * GroupChildDoc) and the ai-guide tables, through {@link DRAWING_TYPE_ORDER}. Add
 * one line here when shipping a new shape (a missing or leftover entry fails
 * generation).
 */
export const CANONICAL_TYPE_ORDER = [
	"rect",
	"markdown",
	"ellipse",
	"text",
	"diamond",
	"stadium",
	"parallelogram",
	"hexagon",
	"cloud",
	"document",
	"multiDocument",
	"actor",
	// The general-purpose pictograms of general-shapes (things, people and places, belonging to no notation)
	"bot",
	"browserWindow",
	"terminalWindow",
	"smartphone",
	"laptop",
	"server",
	"gear",
	"clock",
	"package",
	"folder",
	"file",
	"envelope",
	"queue",
	"lightning",
	"lock",
	"shield",
	// A named pictogram from the bundled Lucide set, belonging to no notation either
	"lucideIcon",
	// The general-purpose annotations of annotation-shapes (shapes that explain a diagram, belonging to no notation)
	"callout",
	"note",
	"brace",
	"bracketWithStem",
	"bracket",
	"db",
	"storedData",
	"subroutine",
	"trapezoid",
	"manualInput",
	"card",
	"delay",
	"loopLimit",
	"display",
	"extract",
	"cross",
	"offPageConnector",
	"record",
	// The rest of uml-shapes: notation shapes that are one box each, unlike record
	"umlPackage",
	"umlComponent",
	// The ER notation of er-shapes: an entity whose columns are structured data
	"erEntity",
	// The two shapes of aws-shapes: one AWS Architecture Icon, and the boundary
	// frame drawn around a group of them
	"awsIcon",
	"awsGroup",
	// azure-shapes: one Azure Architecture Icon or Microsoft Entra ID (frames come
	// from container)
	"azureIcon",
	// gcp-shapes: one Google Cloud product icon, a core product's or a
	// category's (frames come from container)
	"gcpIcon",
	"polyline",
	"polygon",
	"group",
	"container",
	"sticky",
	"table",
	"svg",
	"image",
	// The frame holding a nested document; its $def's `doc` is the nested-document
	// $def, whose unions leave it out (one level only)
	"canvas",
	"connector",
	// The two types of a page document, found in no drawing (DRAWING_TYPE_ORDER)
	"page",
	"paragraph",
] as const;

export type CanonicalType = (typeof CANONICAL_TYPE_ORDER)[number];

/**
 * {@link CANONICAL_TYPE_ORDER} less the types of a page document: what a drawing may
 * hold. Every enumeration of shapes is taken from it (the schema unions, the
 * connectable types, the ai-guide tables), a page or a paragraph fitting none of
 * them: neither may sit among shapes, and neither has a size to give.
 */
export const DRAWING_TYPE_ORDER: readonly CanonicalType[] =
	CANONICAL_TYPE_ORDER.filter(
		(type) => !(PageOnlyObjectTypes as readonly string[]).includes(type),
	);

/**
 * Types whose $def is taken verbatim from templates/handwrittenDefs.json instead
 * of being generated from features: either their structure is not the standard
 * rect/ellipse-geometry-plus-styles shape, or nearly every property description
 * is type-specific prose.
 */
export const TEMPLATE_DEF_TYPES: ReadonlySet<string> = new Set([
	"markdown",
	"record",
	"erEntity",
	"table",
	"polyline",
	"polygon",
	"group",
	"svg",
	"image",
	"canvas",
	"connector",
	"page",
	"paragraph",
]);

/**
 * Built-ins plus the standard shape set. Which plugins ship is @jiscribe/standard-shapes'
 * to say — the schema is generated from the very list the parsers are loaded with, so a
 * shape cannot reach one and miss the other. The source name is only for error messages,
 * and the order only decides which of two colliding definitions is named first.
 */
const definitionSources: ReadonlyArray<
	[
		sourceName: string,
		definitions:
			Readonly<Partial<Record<string, ObjectDocDefinition>>> | undefined,
	]
> = [
	["canvas built-in", builtinObjectDocDefinitions],
	...standardDocPlugins.map((plugin): [string, typeof plugin.objects] => [
		plugin.id,
		plugin.objects,
	]),
];

/** Merge the sources, failing on type-name collisions instead of last-wins. */
function aggregateDefinitions(
	errors: string[],
): Record<string, ObjectDocDefinition> {
	const aggregated: Record<string, ObjectDocDefinition> = {};
	const sourceByType = new Map<string, string>();
	for (const [sourceName, definitions] of definitionSources) {
		for (const [type, definition] of Object.entries(definitions ?? {})) {
			if (!definition) {
				continue;
			}
			const existingSource = sourceByType.get(type);
			if (existingSource) {
				errors.push(
					`Type "${type}" is defined twice, in ${existingSource} and ${sourceName}`,
				);
				continue;
			}
			sourceByType.set(type, sourceName);
			aggregated[type] = definition;
		}
	}
	return aggregated;
}

/**
 * Validate and return the shipped-shape manifest. Missing declarations
 * (description / summary / defaults) and mismatches between the shipped list and
 * the aggregated definitions are all detected here.
 */
export function loadManifest(): ReadonlyMap<
	CanonicalType,
	ObjectDocDefinition
> {
	const errors: string[] = [];
	const aggregated = aggregateDefinitions(errors);

	for (const type of Object.keys(aggregated)) {
		if (!(CANONICAL_TYPE_ORDER as readonly string[]).includes(type)) {
			errors.push(
				`Type "${type}" is defined but missing from CANONICAL_TYPE_ORDER (add it to include the type, or drop it from the aggregation)`,
			);
		}
	}

	const manifest = new Map<CanonicalType, ObjectDocDefinition>();
	for (const type of CANONICAL_TYPE_ORDER) {
		const definition = aggregated[type];
		if (!definition) {
			errors.push(
				`No definition found for type "${type}" listed in CANONICAL_TYPE_ORDER`,
			);
			continue;
		}
		if (!definition.summary) {
			errors.push(`Type "${type}" has no summary`);
		}
		if (!TEMPLATE_DEF_TYPES.has(type)) {
			if (!definition.description) {
				errors.push(
					`Type "${type}" has no description (required to generate its $def)`,
				);
			}
			if (!definition.defaults) {
				errors.push(
					`Type "${type}" has no defaults (required to generate its $def)`,
				);
			}
		}
		manifest.set(type, definition);
	}

	if (errors.length > 0) {
		throw new Error(
			`Shape manifest validation failed:\n- ${errors.join("\n- ")}`,
		);
	}
	return manifest;
}

/** Type name → $def name (e.g. "offPageConnector" → "OffPageConnectorDoc"). */
export function docDefName(type: string): string {
	return `${type.charAt(0).toUpperCase() + type.slice(1)}Doc`;
}

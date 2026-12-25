import { isArray, isObject, isString } from "@jiscribe/basic-validators";

import {
	isParagraphKind,
	ParagraphFeatures,
} from "../../model/objects/primitives/ParagraphDoc";
import { isArrowType } from "../../model/objects/types/ArrowType";
import { isConnectorRouting } from "../../model/objects/types/ConnectorRouting";
import { isStrokeDashType } from "../../model/objects/types/StrokeDashType";
import { isTextAlign } from "../../model/objects/types/text/TextAlign";
import { isTextLayout } from "../../model/objects/types/text/TextLayout";
import {
	hasTextLinkUrlForm,
	isTextLinkUrl,
	TEXT_LINK_URL_REQUIREMENT,
} from "../../model/objects/types/text/TextLinkUrl";
import { isTextVerticalBasis } from "../../model/objects/types/text/TextVerticalBasis";
import { isVerticalAlign } from "../../model/objects/types/text/VerticalAlign";
import type { SemanticDiagnostic } from "../../model/types/SemanticDiagnostic";
import type { ObjectTreeNode } from "../utils/mapObjectTree";

/**
 * Pure-enum doc fields: dropping a string outside the known set just falls back to
 * the default rendering, so such a value is stripped instead of rejected — a
 * document written for a newer build still opens. Only a string is stripped: a
 * value of another type is corruption rather than an unknown member, and is left in
 * place for the field's own validator to reject. Sanitization checks (isCssSafeValue) and
 * numeric range checks are deliberately NOT here — an unsafe or out-of-range value
 * stays a hard error. Nor is a paragraph's `kind`, whose name other types hold
 * something else under ({@link stripUnknownParagraphKind}).
 */
const pureEnumFields: ReadonlyMap<string, (value: unknown) => boolean> =
	new Map<string, (value: unknown) => boolean>([
		["startArrow", isArrowType],
		["endArrow", isArrowType],
		["strokeDashType", isStrokeDashType],
		["textAlign", isTextAlign],
		["textLayout", isTextLayout],
		["textVerticalBasis", isTextVerticalBasis],
		["verticalAlign", isVerticalAlign],
		["routing", isConnectorRouting],
	]);

/**
 * Keys the strip never enters: `children` is walked by the tree walk, `doc` is a
 * nested canvas's document, which the strip walks as a document of its own so a
 * warning names the object inside it rather than the canvas (stripUnknownContent),
 * and `meta` is the host's own record (see `MetaDoc`), whose values may share a
 * name with an enum field without being one.
 */
const passthroughKeys: ReadonlySet<string> = new Set([
	"children",
	"doc",
	"meta",
]);

/** Shared so a node with nothing to strip is answered without an allocation. */
const noWarnings: readonly SemanticDiagnostic[] = [];

export type StripUnknownValuesResult = {
	/** The node with the unknown values removed (the input itself when nothing was removed). */
	node: ObjectTreeNode;
	/** One diagnostic per dropped field, in the order the walk met them. */
	warnings: readonly SemanticDiagnostic[];
};

/**
 * Whether an array element is a run whose link is a URL this build does not open. A
 * newer build may admit more of them, so the link is dropped as an unknown enum value
 * is and the document opens; a `link` that is no string is corruption, left for
 * the run's validator to reject.
 *
 * A run is told by its shape alone — `text` a string — and only among the elements
 * of an array, `link` being a name a shape may hold something else under: a node, a
 * text slot held by name and a connector label carrying one are not asked. Anything
 * else of that shape in an array is, a table's cell included.
 */
const isRunWithUnknownLink = (value: unknown): value is ObjectTreeNode =>
	isObject(value) &&
	isString(value.link) &&
	isString(value.text) &&
	!isTextLinkUrl(value.link);

/** {@link containsUnknownValue} for an array element, which may be a run. */
const hasUnknownValueInElement = (element: unknown): boolean =>
	isRunWithUnknownLink(element) || containsUnknownValue(element);

/**
 * Detection of a value to strip anywhere in the subtree ({@link passthroughKeys}
 * excluded). Parsing runs per text edit in the VSCode host, so the common all-valid
 * document must not pay the copying walk below; this scan is what lets it exit with
 * reads only. The one thing it allocates is the URL a link is parsed into, so a
 * document without links pays nothing for them.
 */
const containsUnknownValue = (value: unknown): boolean => {
	if (isArray(value)) {
		return value.some(hasUnknownValueInElement);
	}
	if (!isObject(value)) {
		return false;
	}
	for (const key in value) {
		if (passthroughKeys.has(key)) {
			continue;
		}
		const isKnownEnumValue = pureEnumFields.get(key);
		const propValue = value[key];
		if (
			isKnownEnumValue !== undefined &&
			isString(propValue) &&
			!isKnownEnumValue(propValue)
		) {
			return true;
		}
		if (containsUnknownValue(propValue)) {
			return true;
		}
	}
	return false;
};

/** The warning one field holding a string outside its known set is dropped with. */
const toUnknownValueWarning = (
	key: string,
	value: string,
	path: string,
	ownerId: string | undefined,
): SemanticDiagnostic => ({
	path: `${path}.${key}`,
	message: `Unknown ${key} value "${value}": the field was ignored and will be dropped on save.`,
	severity: "warning",
	...(ownerId !== undefined ? { id: ownerId } : {}),
});

/**
 * Any value below a node: an array, a nested object, or a leaf that is left alone.
 * Reached only once {@link containsUnknownValue} has found something in the node, and
 * asks it nothing more: asked again at each level, it would judge one link as many
 * times as the link is levels deep.
 */
const stripValue = (
	value: unknown,
	path: string,
	ownerId: string | undefined,
): { value: unknown; warnings: readonly SemanticDiagnostic[] } => {
	if (isArray(value)) {
		const warnings: SemanticDiagnostic[] = [];
		let changed = false;
		const strippedElements = value.map((element, index) => {
			const elementPath = `${path}[${index}]`;
			let kept = element;
			if (isRunWithUnknownLink(element)) {
				warnings.push({
					path: `${elementPath}.link`,
					message: `A link ${TEXT_LINK_URL_REQUIREMENT}: this one was ignored and will be dropped on save.`,
					severity: "warning",
					// The schema states the form, and leaves what only a URL parser finds.
					...(hasTextLinkUrlForm(element.link as string)
						? { beyondSchema: true }
						: {}),
					...(ownerId !== undefined ? { id: ownerId } : {}),
				});
				const { link: _unknownLink, ...withoutLink } = element;
				kept = withoutLink;
			}
			const strippedElement = stripValue(kept, elementPath, ownerId);
			for (const warning of strippedElement.warnings) {
				warnings.push(warning);
			}
			changed = changed || strippedElement.value !== element;
			return strippedElement.value;
		});
		return { value: changed ? strippedElements : value, warnings };
	}
	if (!isObject(value)) {
		return { value, warnings: noWarnings };
	}
	const strippedRecord = stripRecordFields(value, path, ownerId);
	return { value: strippedRecord.node, warnings: strippedRecord.warnings };
};

/** The entries of one record, {@link passthroughKeys} copied as they are. */
const stripRecordFields = (
	record: ObjectTreeNode,
	path: string,
	ownerId: string | undefined,
): StripUnknownValuesResult => {
	const warnings: SemanticDiagnostic[] = [];
	let changed = false;
	const keptEntries: [string, unknown][] = [];
	Object.entries(record).forEach((entry) => {
		const [key, propValue] = entry;
		if (passthroughKeys.has(key)) {
			keptEntries.push(entry);
			return;
		}
		const isKnownEnumValue = pureEnumFields.get(key);
		if (
			isKnownEnumValue !== undefined &&
			isString(propValue) &&
			!isKnownEnumValue(propValue)
		) {
			warnings.push(toUnknownValueWarning(key, propValue, path, ownerId));
			changed = true;
			return;
		}
		const strippedProp = stripValue(propValue, `${path}.${key}`, ownerId);
		for (const warning of strippedProp.warnings) {
			warnings.push(warning);
		}
		changed = changed || strippedProp.value !== propValue;
		keptEntries.push([key, strippedProp.value]);
	});
	// Not assigned one by one: a file may name a key `__proto__`, which an assignment
	// takes for the prototype, its fields then read as the record's own past every
	// check of the keys.
	return {
		node: changed ? Object.fromEntries(keptEntries) : record,
		warnings,
	};
};

/**
 * Drops the `kind` of a paragraph when it is a string this build does not know, the
 * paragraph then reading as body text. A pure enum like {@link pureEnumFields}, but
 * asked of a paragraph object alone: an AWS group and a connector's anchor hold a
 * `kind` of their own.
 */
const stripUnknownParagraphKind = (
	node: ObjectTreeNode,
	path: string,
	ownerId: string | undefined,
): StripUnknownValuesResult => {
	const { type, kind } = node;
	if (
		type !== ParagraphFeatures.type ||
		!isString(kind) ||
		isParagraphKind(kind)
	) {
		return { node, warnings: noWarnings };
	}
	const { kind: _unknownKind, ...withoutKind } = node;
	return {
		node: withoutKind,
		warnings: [toUnknownValueWarning("kind", kind, path, ownerId)],
	};
};

/**
 * Removes the values this build does not know at any depth of one object node: a
 * pure-enum field holding a string outside its set (flat fields, the connector label,
 * text slots, …), a paragraph's `kind`, and the link of a run whose URL is not one it
 * opens (isTextLinkUrl). Structural recursion into group children and into a nested
 * canvas's document is owned by the tree walk, so `children` and `doc` are passed
 * through untouched, and so is the host-owned `meta`.
 *
 * @param node - The object node to strip; its `children` and `doc` are not read
 * @param path - Diagnostic path of the node, which each stripped field is appended to
 * @param ownerId - Id put on every warning so an editor can point at the object;
 *   undefined for a node without one
 * @returns The stripped node — the input itself when nothing was removed, subtrees
 *   copied only along paths where something was dropped — and one warning per field
 */
export const stripUnknownValues = (
	node: ObjectTreeNode,
	path: string,
	ownerId: string | undefined,
): StripUnknownValuesResult => {
	const kindStripped = stripUnknownParagraphKind(node, path, ownerId);
	if (!containsUnknownValue(kindStripped.node)) {
		return kindStripped;
	}
	const valuesStripped = stripRecordFields(kindStripped.node, path, ownerId);
	return {
		node: valuesStripped.node,
		warnings: [...kindStripped.warnings, ...valuesStripped.warnings],
	};
};

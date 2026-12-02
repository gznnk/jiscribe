import {
	CONNECTOR_EXTRA_KEYS,
	CONNECTOR_LABEL_KEYS,
	ConnectorFeatures,
	CONNECTOR_LABEL_TEXT_SLOT_ID,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type {
	ConnectorDoc,
	ConnectorLabel,
} from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import { pickDefined } from "@jiscribe/doc/model/objects/utils/pickDefined";
import { normalizeRichText } from "@jiscribe/doc/rules/text/rich/richText";

import {
	omitConnectorLabelPlacement,
	readConnectorLabel,
	type ConnectorState,
} from "./ConnectorState";
import type { ObjectMapperType } from "../base/MapperTypes";
import { createPolyMapper } from "../base/PolyMapper";

/**
 * The connector's own fields the poly mapper copies as they are: every one of
 * CONNECTOR_EXTRA_KEYS but `label`, which this mapper writes as the text slot.
 */
const CONNECTOR_PASSTHROUGH_KEYS = CONNECTOR_EXTRA_KEYS.filter(
	(key) => key !== "label",
);

const polyMapper = createPolyMapper<ConnectorDoc, ConnectorState>(
	ConnectorFeatures,
	CONNECTOR_PASSTHROUGH_KEYS,
);

/**
 * The label with its text in canonical form (normalizeRichText), as a body's is
 * on either side of the mapper: runs that style nothing fold back into the plain
 * string, and runs holding no character into `""`.
 */
const normalizeConnectorLabelText = (
	label: ConnectorLabel,
): ConnectorLabel => ({
	...label,
	text: normalizeRichText(label.text),
});

/**
 * The doc's `label` as the state's `text`: the one slot holding every field the
 * doc wrote, on a fresh object, its text in canonical form, an empty label
 * without its placement (see ConnectorState). The one place that conversion is
 * written, which tests building a connector state by hand go through too.
 *
 * @param label - The doc's label; undefined (no label) gives the empty one, and
 *   one whose text holds no character (`""`, or runs of `""`) keeps its styles but not its `position` / `offset`
 * @returns `text` holding the `label` slot (text "" when there is none), without the keys the doc leaves out
 */
export const connectorLabelToState = (
	label: ConnectorLabel | undefined,
): Pick<ConnectorState, "text"> => {
	const slot = normalizeConnectorLabelText({
		text: "",
		...(label && pickDefined(label, CONNECTOR_LABEL_KEYS)),
	});
	return {
		text: {
			[CONNECTOR_LABEL_TEXT_SLOT_ID]:
				slot.text === "" ? omitConnectorLabelPlacement(slot) : slot,
		},
	};
};

/**
 * The doc's `label` read back off the slot, in the doc's own key order, its
 * text in canonical form; undefined for a label with no text and no other
 * field, which is how the doc says "no label".
 */
const connectorLabelToDoc = (
	state: Pick<ConnectorState, "text">,
): ConnectorLabel | undefined => {
	const label = normalizeConnectorLabelText({
		text: "",
		...pickDefined(readConnectorLabel(state), CONNECTOR_LABEL_KEYS),
	});
	return label.text === "" && Object.keys(label).length === 1
		? undefined
		: label;
};

/**
 * ConnectorDoc ↔ ConnectorState conversion (Poly-family common logic generated from features).
 *
 * `points` holds only the intermediate waypoints in source → target order (the authoritative
 * endpoints are the source / target EndpointRefs). Doc-side points is optional; `createPolyMapper`
 * normalizes an absent value to [] so State always has it.
 *
 * source / target / routing are the connector's own fields the poly mapper copies, taken
 * from the one declaration of them (CONNECTOR_EXTRA_KEYS), which the doc definition
 * passes to doc-ops as well. The arrowheads are not among them: `features.arrow` puts
 * them in the style groups `collectStyleKeys` derives.
 *
 * The doc's `label` becomes the text slot `text.label` (see ConnectorState) and
 * never a top-level field of the state. Back on the doc the slot is `label`
 * again, written only when it has text or any other field, so a doc's
 * `label: { text: "" }` with nothing beside it reads back as no label at all.
 */
export const {
	toState: connectorToState,
	toDoc: connectorToDoc,
}: ObjectMapperType<ConnectorDoc, ConnectorState> = {
	toState: (doc) => ({
		...polyMapper.toState(doc),
		...connectorLabelToState(doc.label),
	}),
	toDoc: (state) => {
		const doc = polyMapper.toDoc(state);
		const label = connectorLabelToDoc(state);
		return label === undefined ? doc : { ...doc, label };
	},
};

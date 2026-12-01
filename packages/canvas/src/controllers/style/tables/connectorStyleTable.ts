import { CONNECTOR_LABEL_TEXT_SLOT_ID } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import type { ConnectorLabel } from "@jiscribe/doc/model/objects/connector/ConnectorDoc";
import {
	remapRichText,
	richTextToPlain,
} from "@jiscribe/doc/rules/text/rich/richText";

import {
	readConnectorLabel,
	type ConnectorState,
} from "../../../states/objects/connector/ConnectorState";
import { clearConnectorLabel } from "../../utils/clearConnectorLabel";
import { declaredFieldEntry } from "../entries/declaredFieldEntry";
import type { DeclaredStyleEntry, DeclaredStyleTable } from "../StyleEntry";

/**
 * A label box style row: the field of the label's text slot
 * (`text.label.<field>`, ConnectorState), declared as writing the doc's `label`,
 * which is where the mapper puts it back (ConnectorMapper).
 */
const labelFieldEntry = <TValueType extends "string" | "number">(
	field: Extract<
		keyof ConnectorLabel,
		"fill" | "stroke" | "strokeWidth" | "strokeDashType"
	>,
	valueType: TValueType,
) => ({
	...declaredFieldEntry<ConnectorState, TValueType>(
		["text", CONNECTOR_LABEL_TEXT_SLOT_ID, field],
		valueType,
	),
	fields: ["label"],
});

/**
 * The label's text, for the programmatic route a host has to it
 * (`onStyleIntent` / `set:text:…`), in place of the core row
 * (textContentEntry), read and compared as plain characters as that row is: an
 * empty string takes the label away the way Delete of the picked label does
 * (clearConnectorLabel), its placement dropped with it, since an empty label
 * holds none (ConnectorState); any other string is written as the label's text
 * alone, the characters it kept keeping their runs (remapRichText), its
 * placement and style left as they are.
 */
const connectorLabelTextContentEntry: DeclaredStyleEntry<
	ConnectorState,
	string
> = {
	apply: (connector, _pick, text) => {
		const label = readConnectorLabel(connector);
		if (richTextToPlain(label.text) === text) {
			return connector;
		}
		if (text === "") {
			return clearConnectorLabel(connector);
		}
		return {
			...connector,
			text: {
				[CONNECTOR_LABEL_TEXT_SLOT_ID]: {
					...label,
					text: remapRichText(label.text, text),
				},
			},
		};
	},
	read: (connector) => [richTextToPlain(readConnectorLabel(connector).text)],
	fields: ["label"],
};

/**
 * What a connector answers for beyond its features: the box its label is drawn
 * in, which no `ObjectFeatures` flag speaks for, and the label's text written
 * through the content row. The label's typography is the core text rows'
 * (textStyleTable for `features.text: "pathLabel"`).
 *
 * Each box kind lands through the nested path it names, so a write never
 * fabricates a parent (declaredFieldEntry merges into an existing one); the
 * state always carries the label's slot, so every connector takes them. Handed
 * to the type through `ObjectTypeDefinition.styleEntries` (applyObjectDefinition)
 * and read through by the rows that state these values — the ObjectMenu's
 * LabelStyleMenu and the sidebar's ConnectorLabelItems — so one declaration
 * types the write and the read alike.
 */
export const CONNECTOR_STYLE_TABLE = {
	textContent: connectorLabelTextContentEntry,
	"label.fill": labelFieldEntry("fill", "string"),
	"label.stroke": labelFieldEntry("stroke", "string"),
	"label.strokeWidth": labelFieldEntry("strokeWidth", "number"),
	"label.strokeDashType": labelFieldEntry("strokeDashType", "string"),
} satisfies DeclaredStyleTable<ConnectorState>;

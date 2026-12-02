import type { ObjectDoc } from "@jiscribe/doc";
import { describe, expect, it } from "vitest";

import { calcConnectorLabelFit, indexObjectsById } from "../connectorLabelFit";

/** Two boxes standing across from each other and a connector between them carrying `label`. */
const objectsWithLabel = (label: Record<string, unknown>): ObjectDoc[] =>
	[
		{ id: "s", type: "rect", x: 0, y: 0, width: 100, height: 60 },
		{ id: "t", type: "rect", x: 400, y: 0, width: 100, height: 60 },
		{
			id: "c",
			type: "connector",
			points: [],
			source: {
				owner: { id: "s" },
				anchor: { kind: "connectPoint", id: "rightCenter" },
			},
			target: {
				owner: { id: "t" },
				anchor: { kind: "connectPoint", id: "leftCenter" },
			},
			label,
		},
	] as unknown as ObjectDoc[];

const fitOf = (label: Record<string, unknown>) => {
	const objects = objectsWithLabel(label);
	return calcConnectorLabelFit(objects[2], indexObjectsById(objects));
};

describe("calcConnectorLabelFit", () => {
	it("measures the label in its own fontStyle, the italic face measuring apart from the upright one", () => {
		const upright = fitOf({ text: "Approved with a retry" });
		const italic = fitOf({
			text: "Approved with a retry",
			fontStyle: "italic",
		});
		expect(upright).not.toBeNull();
		expect(italic?.textWidth).not.toBe(upright?.textWidth);
	});

	it("names a label styled in runs by its characters", () => {
		expect(
			fitOf({ text: [{ text: "Yes", fontWeight: "bold" }, { text: " / No" }] })
				?.text,
		).toBe("Yes / No");
	});
});

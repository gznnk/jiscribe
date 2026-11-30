import type { CanvasDoc, ObjectDoc } from "@jiscribe/doc";
import { calcObjectRotatedBounds, readFlowSpacing } from "@jiscribe/doc";
import { standardObjectDocDefinitions } from "@jiscribe/standard-shapes/doc";

import type { Diagnostic } from "./Diagnostic";
import { offerNodeTextMeasurement } from "./measureWrappedText";

/**
 * How far past the room inside a flow's padding a child may reach before it is
 * reported, in px: a turned box is read back through trigonometry, so one put
 * exactly at the edge can measure a float tail past it.
 */
const FLOW_OVERFLOW_TOLERANCE = 1e-6;

const readNumber = (value: unknown): number =>
	typeof value === "number" && Number.isFinite(value) ? value : 0;

/**
 * One warning per child of a flow whose box — turned with it, as the flow stacks
 * it — reaches past the right edge of the room inside the flow's padding. A flow
 * keeps a child narrower than that room left-aligned and runs a wider one past it
 * unshrunk, so the child is drawn over the flow's padding or outside the flow
 * altogether. A text the flow lays out at that very width fits unless it is
 * turned. Keyed by the child, for the caller to report on it in document order.
 *
 * @param doc - A parsed document; only flows at the root are looked at, the one place a flow may sit
 * @returns The finding per overflowing child; empty when every child fits
 */
export const diagnoseFlowOverflow = (
	doc: CanvasDoc,
): Map<ObjectDoc, Diagnostic> => {
	offerNodeTextMeasurement();
	const findings = new Map<ObjectDoc, Diagnostic>();
	for (const flow of doc.root) {
		if (
			standardObjectDocDefinitions.get(flow.type)?.features.children !== "flow"
		) {
			continue;
		}
		const record = flow as ObjectDoc & Record<string, unknown>;
		const { padding } = readFlowSpacing(record);
		const width = readNumber(record.width);
		const innerRight = readNumber(record.x) + width - padding;
		const children = Array.isArray(record.children)
			? (record.children as ObjectDoc[])
			: [];
		for (const child of children) {
			const box = calcObjectRotatedBounds(child, standardObjectDocDefinitions);
			if (box === null) {
				continue;
			}
			const overflow = box.x + box.width - innerRight;
			if (overflow <= FLOW_OVERFLOW_TOLERANCE) {
				continue;
			}
			findings.set(child, {
				severity: "warning",
				objectId: child.id,
				message: `${child.type} is ${box.width.toFixed(1)}px wide as flow "${flow.id}" stacks it, wider than the ${(width - 2 * padding).toFixed(1)}px inside its padding, so it runs ${overflow.toFixed(1)}px past that room: narrow it, or widen the flow`,
			});
		}
	}
	return findings;
};

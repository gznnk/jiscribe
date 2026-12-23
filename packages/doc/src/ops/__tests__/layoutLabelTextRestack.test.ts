import { describe, expect, it } from "vitest";

import { OVER_ARGUMENT_LIMIT } from "./support/overArgumentLimit";
import { resolveDocDefinitions } from "../../definitions/resolveDocDefinitions";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";
import { restackConnectorsUnderLabelTexts } from "../utils/layoutLabelTextRestack";

describe("restackConnectorsUnderLabelTexts", () => {
	it("restacks more connectors than a call can take as arguments", () => {
		const root: ObjectDoc[] = [
			{ id: "captioned", type: "rect" },
			{ id: "other", type: "rect" },
		];
		const routedEdges: Parameters<
			typeof restackConnectorsUnderLabelTexts
		>[1][number][] = [];
		const graphEdges: { id: string; sourceId: string; targetId: string }[] = [];
		for (let index = 0; index < OVER_ARGUMENT_LIMIT; index += 1) {
			const id = `c${index}`;
			root.push({ id, type: "connector" });
			routedEdges.push({
				id,
				source: { side: "bottom", t: 0.5 },
				target: { side: "top", t: 0.5 },
			});
			graphEdges.push({ id, sourceId: "captioned", targetId: "other" });
		}
		const doc: CanvasDoc = { version: 1, root };

		const movedIds = restackConnectorsUnderLabelTexts(
			doc,
			routedEdges,
			graphEdges,
			[{ id: "captioned", visualMargin: { bottom: 20 } }, { id: "other" }],
			() => true,
			resolveDocDefinitions(undefined),
		);

		const lastId = `c${OVER_ARGUMENT_LIMIT - 1}`;
		expect(movedIds).toHaveLength(OVER_ARGUMENT_LIMIT);
		expect(movedIds[0]).toBe("c0");
		expect(doc.root).toBe(root);
		expect(root).toHaveLength(OVER_ARGUMENT_LIMIT + 2);
		expect(root[0].id).toBe("c0");
		expect(root.slice(-3).map(({ id }) => id)).toEqual([
			lastId,
			"captioned",
			"other",
		]);
	}, 20_000);
});

import type { CanvasDoc } from "@jiscribe/doc";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { diagnoseDoc } from "../diagnoseDoc";
import type { TempCanvasWorkspace } from "../file/__tests__/tempCanvasWorkspace";
import { createTempCanvasWorkspace } from "../file/__tests__/tempCanvasWorkspace";
import { loadCanvasFile } from "../file/canvasStore";
import { validateDoc } from "../validateDoc";

/** A flow at (0, 0), 200 wide with padding 10, stacking `children`; its height left out. */
const flowFile = (children: Record<string, unknown>[]) => ({
	version: 1,
	root: [
		{
			id: "flow-1",
			type: "flow",
			x: 0,
			y: 0,
			width: 200,
			padding: 10,
			gap: 5,
			children,
		},
	],
});

const parseDoc = (source: object): CanvasDoc => {
	const result = validateDoc(JSON.stringify(source));
	if (result.doc === undefined) {
		throw new Error(
			result.diagnostics.map((diagnostic) => diagnostic.message).join("; "),
		);
	}
	return result.doc;
};

const rect = (
	id: string,
	width: number,
	over: Record<string, unknown> = {},
) => ({
	id,
	type: "rect",
	x: 10,
	y: 10,
	width,
	height: 20,
	...over,
});

describe("diagnoseDoc on a flow", () => {
	it("warns on a child wider than the room inside the flow's padding", () => {
		const findings = diagnoseDoc(
			parseDoc(flowFile([rect("fits", 180), rect("wide", 230)])),
		);

		expect(findings).toEqual([
			{
				severity: "warning",
				objectId: "wide",
				message:
					'rect is 230.0px wide as flow "flow-1" stacks it, wider than the 180.0px inside its padding, so it runs 50.0px past that room: narrow it, or widen the flow',
			},
		]);
	});

	it("measures a turned child by the box it fills once turned", () => {
		const findings = diagnoseDoc(
			parseDoc(flowFile([rect("turned", 230, { rotation: 90 })])),
		);

		expect(findings).toEqual([]);
	});

	it("checks the text of what a flow holds, as it checks a group's", () => {
		const findings = diagnoseDoc(
			parseDoc(
				flowFile([
					rect("cramped", 60, {
						height: 10,
						text: "far more text than this little box has room for",
					}),
				]),
			),
		);

		expect(
			findings.map(({ objectId, severity }) => [objectId, severity]),
		).toEqual([["cramped", "error"]]);
	});
});

describe("loadCanvasFile on a flow", () => {
	let workspace: TempCanvasWorkspace;

	beforeEach(async () => {
		workspace = await createTempCanvasWorkspace();
	});

	afterEach(async () => {
		await workspace.remove();
	});

	it("settles the flows of the document it hands back, the text kept as the file's", async () => {
		const path = await workspace.writeDoc(
			"flow.jis.json",
			flowFile([
				rect("first", 50, { x: 900, y: 900 }),
				rect("second", 50, { x: -40, y: 3 }),
			]),
		);

		const loaded = await loadCanvasFile(path);

		const [flow] = loaded.doc.root as unknown as {
			height: number;
			children: { x: number; y: number }[];
		}[];
		expect(flow.children.map(({ x, y }) => ({ x, y }))).toEqual([
			{ x: 10, y: 10 },
			{ x: 10, y: 35 },
		]);
		expect(flow.height).toBe(10 + 20 + 5 + 20 + 10);
		expect(loaded.text).not.toContain('"height": 65');
	});
});

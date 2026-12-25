import { createCanvasParser } from "@jiscribe/doc";

import type { CanvasDoc } from "../../src";
import { Canvas } from "../../src";

// Two-canvas setup for verifying keyboard scoping, where only the focused Canvas handles
// shortcuts. Shape IDs are unique across the page so selectors cannot collide, and the doc goes
// through the parser as the Canvas contract requires.
const canvasParser = createCanvasParser();

const parseMultiDoc = (rectId: string): CanvasDoc => {
	const result = canvasParser.parse(
		JSON.stringify({
			version: 1,
			root: [
				{ id: rectId, type: "rect", x: 100, y: 100, width: 120, height: 80 },
			],
		}),
	);
	if (result.kind !== "ok") {
		throw new Error(`invalid multi-canvas doc: ${result.kind}`);
	}
	return result.doc;
};

const multiDocA = parseMultiDoc("rect-a");
const multiDocB = parseMultiDoc("rect-b");

/**
 * Page for verifying multiple embedded Canvases. autoFocus is off, as the host owns focus.
 *
 * @param props.doc - What both show, in place of a drawing with one rectangle each
 */
export function MultiCanvasApp({ doc }: { doc?: CanvasDoc }) {
	return (
		<div className="app" style={{ display: "flex" }}>
			<div data-testid="canvas-a" style={{ flex: 1, minWidth: 0 }}>
				<Canvas doc={doc ?? multiDocA} autoFocus={false} />
			</div>
			<div data-testid="canvas-b" style={{ flex: 1, minWidth: 0 }}>
				<Canvas doc={doc ?? multiDocB} autoFocus={false} />
			</div>
		</div>
	);
}

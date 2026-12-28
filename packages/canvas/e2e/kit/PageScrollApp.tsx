import { createCanvasParser } from "@jiscribe/doc";

import type { CanvasDoc } from "../../src";
import { Canvas } from "../../src";

// Page for verifying gestureHandling="cooperative": a canvas embedded in a
// document that scrolls, the way a landing page or an article figure embeds one.
// The spacers make the document taller than the window, so window.scrollY is a
// direct readout of whether a gesture (wheel or touch drag) reached the page or
// was trapped by the canvas. The embedded rect is what the touch specs grab to
// show a shape drag survives on a scrolling page, and the links in the other rect
// and on the connector what they tap in preview (?pageScroll&viewOnly) to show a
// link still opens on one.
const canvasParser = createCanvasParser();

const parseEmbeddedDoc = (): CanvasDoc => {
	const result = canvasParser.parse(
		JSON.stringify({
			version: 1,
			root: [
				{
					id: "rect-embedded",
					type: "rect",
					x: 100,
					y: 100,
					width: 120,
					height: 80,
				},
				{
					id: "link-embedded",
					type: "rect",
					x: 300,
					y: 100,
					width: 120,
					height: 80,
					text: [{ text: "linked", link: "https://example.com/embedded" }],
				},
				{
					id: "connector-embedded",
					type: "connector",
					source: {
						owner: { id: "rect-embedded" },
						anchor: { kind: "center" },
					},
					target: {
						owner: { id: "link-embedded" },
						anchor: { kind: "center" },
					},
					label: {
						text: [
							{ text: "label", link: "https://example.com/embedded-label" },
						],
						position: 0.5,
					},
				},
			],
		}),
	);
	if (result.kind !== "ok") {
		throw new Error(`invalid page-scroll doc: ${result.kind}`);
	}
	return result.doc;
};

const embeddedDoc = parseEmbeddedDoc();

/** Spacer tall enough that the page scrolls in both directions around the canvas. */
const spacerStyle = { height: "150vh" } as const;

type PageScrollAppProps = {
	/** The embedded canvas's `viewOnly` */
	isViewOnly: boolean;
};

export function PageScrollApp({ isViewOnly }: PageScrollAppProps) {
	return (
		<div data-testid="scrolling-page">
			<div data-testid="spacer-above" style={spacerStyle} />
			<div data-testid="embedded-canvas" style={{ height: "60vh" }}>
				<Canvas
					doc={embeddedDoc}
					gestureHandling="cooperative"
					autoFocus={false}
					viewOnly={isViewOnly}
				/>
			</div>
			<div data-testid="spacer-below" style={spacerStyle} />
		</div>
	);
}

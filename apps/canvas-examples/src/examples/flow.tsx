import { Canvas } from "@jiscribe/canvas";
import type { CanvasDoc } from "@jiscribe/canvas";

/**
 * A flow stacking a heading, a paragraph, a figure holding two steps and a closing
 * paragraph. Every child is written at 0: the canvas works out where each one sits,
 * and the flow's height, when it opens the document. The steps are placed against
 * the figure's own 0, and move with it.
 */
const flowDoc = {
	version: 1,
	root: [
		{
			id: "flow",
			type: "flow",
			x: 80,
			y: 80,
			width: 420,
			fill: "#ffffff",
			children: [
				{
					id: "heading",
					type: "text",
					x: 0,
					y: 0,
					text: "Release checklist",
					fontSize: 22,
					fontWeight: "bold",
				},
				{
					id: "paragraph",
					type: "text",
					x: 0,
					y: 0,
					text: "Type into a paragraph and what follows it moves down as you type. Drag the flow's right edge and the paragraphs wrap again.",
				},
				{
					id: "figure",
					type: "figure",
					x: 0,
					y: 0,
					width: 372,
					height: 80,
					children: [
						{
							id: "build",
							type: "rect",
							x: 56,
							y: 20,
							width: 100,
							height: 40,
							text: "Build",
						},
						{
							id: "publish",
							type: "rect",
							x: 216,
							y: 20,
							width: 100,
							height: 40,
							text: "Publish",
						},
					],
				},
				{
					id: "closing",
					type: "text",
					x: 0,
					y: 0,
					text: "The shapes in the figure move freely; the figure keeps its place in the column.",
				},
			],
		},
		{
			id: "build-to-publish",
			type: "connector",
			source: {
				owner: { id: "build" },
				anchor: { kind: "edge", side: "right", t: 0.5 },
			},
			target: {
				owner: { id: "publish" },
				anchor: { kind: "edge", side: "left", t: 0.5 },
			},
		},
	],
} as unknown as CanvasDoc;

/**
 * A flow: a column that stacks paragraphs and figures top to bottom. Its height and
 * each child's place are laid out, on opening and after every edit, so the
 * paragraphs wrap at the flow's width and what follows a longer one moves down.
 */
export function FlowExample() {
	return <Canvas doc={flowDoc} />;
}

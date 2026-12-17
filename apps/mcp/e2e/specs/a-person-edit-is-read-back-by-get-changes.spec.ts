import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectNoViewerError,
	objectCenter,
	test,
} from "../support/fixtures";

/** How far the person drags the rectangle, well past any snap distance */
const DRAG_DELTA = { x: 150, y: 100 } as const;

// open_canvas is the one file tool called before the drag: it is what has to
// start the session's reading, or the first get_changes would start after the
// edit and say nothing of it.
test("tells the AI what a person's drag changed, as the viewer's write", async ({
	page,
	canvas,
	mcp,
	workspace,
	openInViewer,
}) => {
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);
	await openInViewer(filePath);

	const from = await objectCenter(canvas, SINGLE_RECT.id);
	await canvas.drag(from, {
		x: from.x + DRAG_DELTA.x,
		y: from.y + DRAG_DELTA.y,
	});

	// Polled: the drag reaches the file after the save debounce, and a call made
	// before that finds nothing yet without moving past the edit
	let changes: unknown[] = [];
	await expect
		.poll(
			async () => {
				const reply = await mcp.callTool("get_changes", { path: filePath });
				expect(reply.isError).toBe(false);
				changes = (JSON.parse(reply.text) as { changes: unknown[] }).changes;
				return changes.length;
			},
			{ message: "get_changes lists the drag once it is in the file" },
		)
		.toBe(1);
	const { x: movedX, y: movedY } = (await workspace.readDoc(filePath)).root[0];
	expect(changes).toEqual([
		{
			by: "viewer",
			changed: [
				{
					id: SINGLE_RECT.id,
					type: "rect",
					keys: expect.objectContaining({
						x: { before: SINGLE_RECT.x, after: movedX },
						y: { before: SINGLE_RECT.y, after: movedY },
					}),
				},
			],
		},
	]);
	expect(Number(movedX)).toBeGreaterThan(SINGLE_RECT.x + DRAG_DELTA.x / 2);
	await expectNoViewerError(page);
});

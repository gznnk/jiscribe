import { SINGLE_RECT, singleRectDoc } from "../support/canvasDocs";
import {
	expect,
	expectNoViewerError,
	objectCenter,
	test,
} from "../support/fixtures";

/** How far the person drags the rectangle, well past any snap distance */
const DRAG_DELTA = { x: 150, y: 100 } as const;

// The AI's undo takes back its own write by what that write changed, so a
// person's drag of another shape in between neither blocks it nor is lost.
test("undoes the AI's add after a person dragged another shape, keeping the drag", async ({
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

	// With text: one added without is written with `text: ""`, which the
	// viewer's save drops, and that counts as the person touching it
	const added = await mcp.callTool("add_objects", {
		path: filePath,
		objects: [
			{ type: "ellipse", x: 400, y: 300, width: 80, height: 80, text: "A" },
		],
	});
	expect(added.text).not.toMatch(/^error:/);
	await expect(canvas.objectById("ellipse-1")).toBeVisible();

	const from = await objectCenter(canvas, SINGLE_RECT.id);
	await canvas.drag(from, {
		x: from.x + DRAG_DELTA.x,
		y: from.y + DRAG_DELTA.y,
	});
	// The drag reaches the file after the save debounce
	await expect
		.poll(
			async () =>
				(await workspace.readDoc(filePath)).root.find(
					(object) => object.id === SINGLE_RECT.id,
				)?.x,
			{ message: "the drag is in the file" },
		)
		.not.toBe(SINGLE_RECT.x);

	const undone = await mcp.callTool("undo", { path: filePath });

	expect(undone.text).toBe("undid your last change");
	const { root } = await workspace.readDoc(filePath);
	expect(root.map((object) => object.id)).toEqual([SINGLE_RECT.id]);
	expect(Number(root[0].x)).toBeGreaterThan(SINGLE_RECT.x + DRAG_DELTA.x / 2);
	await expect(canvas.objectById("ellipse-1")).toHaveCount(0);
	await expectNoViewerError(page);
});

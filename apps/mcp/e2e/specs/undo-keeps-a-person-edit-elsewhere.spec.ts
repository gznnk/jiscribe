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

	// Without text, so its empty body has to be spelled the way the viewer's save
	// spells it, or the save would count as the person touching it
	const added = await mcp.callTool("add_objects", {
		path: filePath,
		objects: [{ type: "ellipse", x: 400, y: 300, width: 80, height: 80 }],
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

// A connector the AI drew stores no waypoints, which the viewer's save writes back
// as it was, so a person's save elsewhere leaves it the AI's to take back.
test("undoes the AI's connectors after a person dragged an unrelated shape", async ({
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

	const added = await mcp.callTool("add_objects", {
		path: filePath,
		objects: [
			{ type: "rect", x: 500, y: 300, width: 100, height: 60, text: "from" },
			{ type: "rect", x: 800, y: 300, width: 100, height: 60, text: "to" },
		],
	});
	expect(added.text).not.toMatch(/^error:/);
	const connected = await mcp.callTool("connect_many", {
		path: filePath,
		entries: [
			{ sourceId: "rect-1", targetId: "rect-2" },
			{
				sourceId: "rect-1",
				targetId: "rect-2",
				sourceAnchor: "bottomCenter",
				targetAnchor: "bottomCenter",
			},
		],
	});
	expect(connected.text).not.toMatch(/^error:/);
	await expect(canvas.objectById("connector-2")).toHaveCount(1);

	const from = await objectCenter(canvas, SINGLE_RECT.id);
	await canvas.drag(from, {
		x: from.x + DRAG_DELTA.x,
		y: from.y + DRAG_DELTA.y,
	});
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
	expect(root.map((object) => object.id)).toEqual([
		SINGLE_RECT.id,
		"rect-1",
		"rect-2",
	]);
	expect(Number(root[0].x)).toBeGreaterThan(SINGLE_RECT.x + DRAG_DELTA.x / 2);
	await expect(canvas.objectById("connector-1")).toHaveCount(0);
	await expectNoViewerError(page);
});

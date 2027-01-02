import { singleRectDoc } from "../support/canvasDocs";
import { expect, test } from "../support/fixtures";
import {
	canStartHeadlessChromium,
	headlessChromiumPath,
	NO_HEADLESS_CHROMIUM_REASON,
} from "../support/headlessChromium";

/** The first bytes of every PNG, which is how the answer is checked to be one */
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

test.use({ mcpEnv: { JISCRIBE_MCP_BROWSER: headlessChromiumPath } });

// Nothing here touches the browser Playwright drives: the window under test is one
// the host launched itself, through the launcher a user's machine goes through.
// What it shows is that a canvas nobody can see still answers the 16 tools that
// need one, and that such a window really does close when asked.
test("opens a window nobody can see and answers from it", async ({
	mcp,
	workspace,
}) => {
	test.skip(!canStartHeadlessChromium, NO_HEADLESS_CHROMIUM_REASON);
	const filePath = await workspace.writeDoc(
		"drawing.jis.json",
		singleRectDoc(),
	);

	const opened = await mcp.callTool("open_canvas", {
		path: filePath,
		headless: true,
	});
	expect(opened.text).not.toContain("error:");
	expect(opened.text).toContain("headless viewer");

	const captured = await mcp.callTool("capture_canvas", {});
	const imagePart = captured.parts.find((part) => part.type === "image");
	expect(
		imagePart,
		`capture_canvas answered with ${captured.text}`,
	).toBeDefined();
	const png = Buffer.from(String(imagePart?.data), "base64");
	expect(png.subarray(0, PNG_SIGNATURE.length)).toEqual(PNG_SIGNATURE);

	// A headless window honours closeViewer, so unlike the page Playwright drives it
	// really does go, and the host folds up with it
	const closed = await mcp.callTool("close_canvas", {});
	expect(closed.text).toContain("stopped the local server");
});

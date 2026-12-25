import { beforeEach, describe, expect, it, vi } from "vitest";

import { createViewerWindows } from "../viewerWindows";

type WindowOpenHandler = (details: { url: string }) => { action: string };
type NavigateListener = (
	event: { preventDefault: () => void },
	url: string,
) => void;

const electronFake = vi.hoisted(() => ({
	openExternal: vi.fn(() => Promise.resolve()),
	windowOpenHandler: null as unknown,
	navigateListener: null as unknown,
}));

// The parts of Electron the main window is made of, the page's two ways out kept
// for the tests to call.
vi.mock("electron", () => ({
	BrowserWindow: class {
		webContents = {
			setWindowOpenHandler: (handler: unknown) => {
				electronFake.windowOpenHandler = handler;
			},
			on: (_eventName: "will-navigate", listener: unknown) => {
				electronFake.navigateListener = listener;
			},
		};
		on = () => {};
		loadURL = () => Promise.resolve();
	},
	session: {
		defaultSession: {
			setPermissionRequestHandler: () => {},
			setPermissionCheckHandler: () => {},
		},
	},
	shell: { openExternal: electronFake.openExternal },
}));

beforeEach(() => {
	electronFake.openExternal.mockClear();
	createViewerWindows("http://127.0.0.1:5191/mcp");
});

describe("a link pressed in the main window", () => {
	const OPENED_OUTSIDE = [
		"https://example.com/docs",
		"HTTP://example.com",
		"mailto:someone@example.com",
		"MailTo:someone@example.com",
	];
	const NOT_OPENED = [
		"file:///etc/hosts",
		"vscode://file/etc/hosts",
		"tel:+15550100",
		"javascript:alert(1)",
		"x-mailto:someone@example.com",
	];

	it.each([
		...OPENED_OUTSIDE.map((url) => [url, [[url]]] as const),
		...NOT_OPENED.map((url) => [url, []] as const),
	])(
		"%s opens no window here, and outside only by its scheme",
		(url, openedOutside) => {
			const handleWindowOpen =
				electronFake.windowOpenHandler as WindowOpenHandler;
			expect(handleWindowOpen({ url })).toEqual({ action: "deny" });
			expect(electronFake.openExternal.mock.calls).toEqual(openedOutside);
		},
	);

	it("goes the same way when it navigates the window itself", () => {
		const listenToNavigate = electronFake.navigateListener as NavigateListener;
		const preventDefault = vi.fn();

		listenToNavigate({ preventDefault }, "mailto:someone@example.com");
		listenToNavigate({ preventDefault }, "file:///etc/hosts");

		expect(preventDefault).toHaveBeenCalledTimes(2);
		expect(electronFake.openExternal.mock.calls).toEqual([
			["mailto:someone@example.com"],
		]);
	});
});

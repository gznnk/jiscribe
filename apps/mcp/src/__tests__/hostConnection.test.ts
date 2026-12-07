import { describe, expect, it } from "vitest";

import { isConnectedToDocHost } from "../viewer/hostConnection";

const identity = { sessionToken: "token-a", relPath: "drawing.jis.json" };

const connectionOf = (readyState: number, sessionToken: string) => ({
	socket: { readyState, send: () => {}, close: () => {} },
	sessionToken,
});

describe("isConnectedToDocHost", () => {
	it("lets a frame out on an open socket to the document's host", () => {
		expect(
			isConnectedToDocHost(connectionOf(WebSocket.OPEN, "token-a"), identity),
		).toBe(true);
	});

	it("holds it back when the socket is to another host", () => {
		expect(
			isConnectedToDocHost(connectionOf(WebSocket.OPEN, "token-b"), identity),
		).toBe(false);
	});

	it.each([
		["connecting", WebSocket.CONNECTING],
		["closing", WebSocket.CLOSING],
		["closed", WebSocket.CLOSED],
	])("holds it back while the socket is %s", (_label, readyState) => {
		expect(
			isConnectedToDocHost(connectionOf(readyState, "token-a"), identity),
		).toBe(false);
	});

	it("holds it back with no connection", () => {
		expect(isConnectedToDocHost(null, identity)).toBe(false);
	});
});

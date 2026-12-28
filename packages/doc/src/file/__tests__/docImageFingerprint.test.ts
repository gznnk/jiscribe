import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
	isDocImageFingerprint,
	takeDocImageFingerprint,
} from "../docImageFingerprint";

describe("takeDocImageFingerprint", () => {
	it("names the file and hashes its bytes as node's own sha256 does", async () => {
		const bytes = new Uint8Array([0, 1, 2, 250, 255]);

		expect(await takeDocImageFingerprint(new File([bytes], "図.png"))).toEqual({
			fileName: "図.png",
			byteLength: 5,
			sha256: createHash("sha256").update(bytes).digest("hex"),
		});
	});
});

describe("isDocImageFingerprint", () => {
	const fingerprint = {
		fileName: "a.png",
		byteLength: 3,
		sha256: "0f".repeat(32),
	};

	it("accepts a fingerprint", () => {
		expect(isDocImageFingerprint(fingerprint)).toBe(true);
	});

	it.each([
		["null", null],
		["a missing name", { ...fingerprint, fileName: undefined }],
		["a length as text", { ...fingerprint, byteLength: "3" }],
		["a negative length", { ...fingerprint, byteLength: -1 }],
		["a fractional length", { ...fingerprint, byteLength: 1.5 }],
		["an upper-case hash", { ...fingerprint, sha256: "0F".repeat(32) }],
		["a short hash", { ...fingerprint, sha256: "0f" }],
	])("rejects %s", (_name, value) => {
		expect(isDocImageFingerprint(value)).toBe(false);
	});
});

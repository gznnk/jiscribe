import { describe, expect, it } from "vitest";

import { classifyHostDoc } from "../classifyHostDoc";
import { createSelfSaveNonceTracker } from "../createSelfSaveNonceTracker";

/** The nonce of a save delivered to the host and not handed back yet. */
const OWN_NONCE = "nonce-own";

const trackerAwaitingOwnSave = () => {
	const tracker = createSelfSaveNonceTracker();
	tracker.register(OWN_NONCE);
	return tracker;
};

describe("classifyHostDoc", () => {
	it.each([
		{ kind: "mount", previousLoad: null },
		{ kind: "load", previousLoad: { docLoadId: "file-b" } },
	])(
		"takes the first run and a declared load for what they are even with the nonce of our own save, and leaves the nonce to its fold-back ($kind)",
		({ kind, previousLoad }) => {
			const passed = {
				docLoadId: "file-a",
				syncNonce: OWN_NONCE,
				selfSaveNonceTracker: trackerAwaitingOwnSave(),
			};
			expect(classifyHostDoc({ ...passed, previousLoad })).toBe(kind);
			expect(
				classifyHostDoc({
					...passed,
					previousLoad: { docLoadId: "file-a" },
				}),
			).toBe("selfSave");
		},
	);

	it.each([
		{ previousDocLoadId: "file-a", docLoadId: "file-b" },
		// A host that starts or stops declaring its loads.
		{ previousDocLoadId: undefined, docLoadId: "file-a" },
		{ previousDocLoadId: "file-a", docLoadId: undefined },
	])(
		"takes a change of docLoadId for a load ($previousDocLoadId to $docLoadId)",
		({ previousDocLoadId, docLoadId }) => {
			expect(
				classifyHostDoc({
					previousLoad: { docLoadId: previousDocLoadId },
					docLoadId,
					syncNonce: undefined,
					selfSaveNonceTracker: createSelfSaveNonceTracker(),
				}),
			).toBe("load");
		},
	);

	it("knows our own save by its nonce once, the same nonce again being an edit from outside", () => {
		const passOwnNonce = {
			previousLoad: { docLoadId: "file-a" },
			docLoadId: "file-a",
			syncNonce: OWN_NONCE,
			selfSaveNonceTracker: trackerAwaitingOwnSave(),
		};
		expect(classifyHostDoc(passOwnNonce)).toBe("selfSave");
		expect(classifyHostDoc(passOwnNonce)).toBe("externalEdit");
	});

	it.each([
		{ docLoadId: "file-a", syncNonce: "nonce-other" },
		{ docLoadId: "file-a", syncNonce: undefined },
		// A host that never opts in to docLoadId.
		{ docLoadId: undefined, syncNonce: undefined },
	])(
		"takes the rest for an edit from outside (docLoadId $docLoadId, syncNonce $syncNonce)",
		({ docLoadId, syncNonce }) => {
			expect(
				classifyHostDoc({
					previousLoad: { docLoadId },
					docLoadId,
					syncNonce,
					selfSaveNonceTracker: trackerAwaitingOwnSave(),
				}),
			).toBe("externalEdit");
		},
	);
});

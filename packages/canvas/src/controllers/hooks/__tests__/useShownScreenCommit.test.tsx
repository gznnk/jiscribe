// @vitest-environment jsdom

import type { CanvasDoc } from "@jiscribe/doc";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

import type { CanvasProps } from "../../CanvasProps";
import type { FileScreenKind } from "../../utils/resolveFileScreenKind";
import { useShownScreenCommit } from "../useShownScreenCommit";

/** Which saves of a screen that delivers as it unmounts reach the host. */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const doc: CanvasDoc = { version: 1, root: [] };

const commitInfo = { undoStepKey: "step" };

type ScreenProps = Pick<CanvasProps, "onCommit"> & { kind: FileScreenKind };

/** Saves when told to by a click, and once more from the cleanup of a passive effect. */
const SavingScreen = ({ kind, onCommit }: ScreenProps) => {
	useEffect(
		() => () => {
			onCommit?.(doc, `${kind} leaving`, commitInfo);
		},
		[kind, onCommit],
	);
	return (
		<button
			type="button"
			onClick={() => {
				onCommit?.(doc, `${kind} saved`, commitInfo);
			}}
		/>
	);
};

const Probe = ({ kind, onCommit }: ScreenProps) => {
	const commitFromShownScreen = useShownScreenCommit(kind, onCommit);
	return (
		<SavingScreen key={kind} kind={kind} onCommit={commitFromShownScreen} />
	);
};

const renderHook = (onCommit: CanvasProps["onCommit"]) => {
	const container = document.createElement("div");
	const root = createRoot(container);
	const rerender = (kind: FileScreenKind) => {
		act(() => {
			root.render(<Probe kind={kind} onCommit={onCommit} />);
		});
	};
	rerender("canvas");
	return {
		rerender,
		save: () => {
			act(() => {
				container
					.querySelector("button")!
					.dispatchEvent(new MouseEvent("click", { bubbles: true }));
			});
		},
		unmount: () => {
			act(() => {
				root.unmount();
			});
		},
	};
};

describe("useShownScreenCommit", () => {
	it("lets the screen in sight through, and none that has left", () => {
		const onCommit = vi.fn<NonNullable<CanvasProps["onCommit"]>>();
		const hook = renderHook(onCommit);
		const nonces = () => onCommit.mock.calls.map(([, saveNonce]) => saveNonce);

		hook.save();
		expect(nonces()).toEqual(["canvas saved"]);

		hook.rerender("page");
		expect(nonces()).toEqual(["canvas saved"]);

		hook.save();
		expect(nonces()).toEqual(["canvas saved", "page saved"]);
	});

	it("lets the last save through when the canvas itself is unmounted", () => {
		const onCommit = vi.fn<NonNullable<CanvasProps["onCommit"]>>();
		renderHook(onCommit).unmount();
		expect(onCommit).toHaveBeenCalledExactlyOnceWith(
			doc,
			"canvas leaving",
			commitInfo,
		);
	});

	it("passes none where the host passes none", () => {
		const commits: unknown[] = [];
		const BareProbe = () => {
			commits.push(useShownScreenCommit("page", undefined));
			return null;
		};
		const root = createRoot(document.createElement("div"));
		act(() => {
			root.render(<BareProbe />);
		});
		expect(commits).toEqual([undefined]);
		act(() => {
			root.unmount();
		});
	});
});

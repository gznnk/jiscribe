// @vitest-environment jsdom

import { act, type RefObject, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
	insideFrame,
	openedOn,
	outerDoc,
} from "../../reducer/__tests__/support/nestedCanvas";
import type { SnapshotRenderScope } from "../../utils/SnapshotRenderScope";
import type {
	SnapshotRequest,
	WithSnapshotRenderScope,
} from "../useSnapshotRenderScope";
import { useSnapshotRenderScope } from "../useSnapshotRenderScope";
import type { WritableCanvasZoomStore } from "../utils/createCanvasZoomStore";
import { createCanvasZoomStore } from "../utils/createCanvasZoomStore";
import type { ExportableCanvasState } from "../utils/resolveExportOptions";

// Without this React treats every `act` below as unsupported and warns.
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type ScopeProbe = {
	/** The live view's scope on the newest render */
	latestScope: () => SnapshotRenderScope | null;
	/** Every live scope rendered so far, the mount's included */
	renderedScopes: (SnapshotRenderScope | null)[];
	/** The zoom store the hook was handed */
	zoomStore: WritableCanvasZoomStore;
	/** The `<svg>` standing for the live view */
	liveSvg: () => SVGSVGElement | null;
	/** What the second drawing is of, read off the DOM; null while it is not mounted */
	drawnWholeFile: () => { rootIds: string; renderScope: string } | null;
	withSnapshotRenderScope: WithSnapshotRenderScope;
};

let unmount: (() => void) | null = null;

afterEach(() => {
	unmount?.();
	unmount = null;
});

const WHOLE_FILE_SELECTOR = "svg[data-whole-file]";

/** Stands for WholeFileDrawing: an `<svg>` naming what it was asked to draw. */
const WholeFileProbe = ({
	state,
	renderScope,
	svgRef,
}: {
	state: ExportableCanvasState;
	renderScope: SnapshotRenderScope;
	svgRef: RefObject<SVGSVGElement | null>;
}) => (
	<svg
		ref={svgRef}
		data-whole-file={state.rootIds.join(" ")}
		data-render-scope={
			renderScope === "all" ? renderScope : [...renderScope].join(" ")
		}
	/>
);

const mountScope = (): ScopeProbe => {
	const renderedScopes: (SnapshotRenderScope | null)[] = [];
	const snapshotRunners: WithSnapshotRenderScope[] = [];
	const zoomStore = createCanvasZoomStore(1);
	const svgRef: RefObject<SVGSVGElement | null> = { current: null };
	const Probe = () => {
		const snapshotScope = useSnapshotRenderScope(svgRef, zoomStore);
		renderedScopes.push(snapshotScope.snapshotRenderScope);
		snapshotRunners.push(snapshotScope.withSnapshotRenderScope);
		return (
			<>
				<svg ref={svgRef} data-live="" />
				{snapshotScope.wholeFileSnapshot !== null && (
					<WholeFileProbe
						{...snapshotScope.wholeFileSnapshot}
						svgRef={snapshotScope.wholeFileSvgRef}
					/>
				)}
			</>
		);
	};
	const container = document.createElement("div");
	const root = createRoot(container);
	act(() => root.render(<Probe />));
	unmount = () => act(() => root.unmount());
	return {
		latestScope: () => renderedScopes.at(-1) ?? null,
		renderedScopes,
		zoomStore,
		liveSvg: () => container.querySelector("svg[data-live]"),
		drawnWholeFile: () => {
			const svg = container.querySelector(WHOLE_FILE_SELECTOR);
			return svg === null
				? null
				: {
						rootIds: svg.getAttribute("data-whole-file") ?? "",
						renderScope: svg.getAttribute("data-render-scope") ?? "",
					};
		},
		// Inside act, so the clear the hook schedules has landed when this returns
		withSnapshotRenderScope: (request, snapshot) => {
			const run = snapshotRunners.at(-1);
			if (!run) {
				throw new Error("the probe has not rendered");
			}
			// A throw is carried out of act rather than through it, which would
			// abandon the queued clear
			type Outcome =
				| { threw: false; value: ReturnType<typeof snapshot> }
				| { threw: true; error: unknown };
			// Typed by assertion: an assignment inside the callback is not seen by narrowing
			let outcome = null as Outcome | null;
			act(() => {
				try {
					outcome = { threw: false, value: run(request, snapshot) };
				} catch (error) {
					outcome = { threw: true, error };
				}
			});
			if (outcome === null) {
				throw new Error("the snapshot did not run");
			}
			if (outcome.threw) {
				throw outcome.error;
			}
			return outcome.value;
		},
	};
};

describe("useSnapshotRenderScope", () => {
	it("holds no scope while no snapshot runs", () => {
		const probe = mountScope();
		expect(probe.latestScope()).toBeNull();
	});

	it("has the snapshot's scope rendered before the snapshot runs, and clears it afterwards", () => {
		const probe = mountScope();
		const renderScope = new Set(["off-screen"]);
		const seen = probe.withSnapshotRenderScope({ renderScope }, () =>
			probe.latestScope(),
		);
		expect(seen).toBe(renderScope);
		expect(probe.latestScope()).toBeNull();
	});

	it("holds the zoom store in its snapshot state for the snapshot alone", () => {
		const probe = mountScope();
		const seen = probe.withSnapshotRenderScope({ renderScope: "all" }, () =>
			probe.zoomStore.isSnapshotRendering(),
		);
		expect(seen).toBe(true);
		expect(probe.zoomStore.isSnapshotRendering()).toBe(false);
	});

	it("clears the scope and the snapshot state when the snapshot throws", () => {
		const probe = mountScope();
		expect(() =>
			probe.withSnapshotRenderScope({ renderScope: "all" }, () => {
				throw new Error("clone failed");
			}),
		).toThrow("clone failed");
		expect(probe.latestScope()).toBeNull();
		expect(probe.zoomStore.isSnapshotRendering()).toBe(false);
	});

	it("hands the live svg to a snapshot of the document being edited, with no second drawing", () => {
		const probe = mountScope();
		const seen = probe.withSnapshotRenderScope(
			{ renderScope: "all" },
			(svg) => ({ svg, wholeFile: probe.drawnWholeFile() }),
		);
		expect(seen.svg).toBe(probe.liveSvg());
		expect(seen.wholeFile).toBeNull();
	});

	describe("a snapshot of the whole file", () => {
		const wholeFileRequest = (
			state: ExportableCanvasState,
			renderScope: SnapshotRenderScope = "all",
		): SnapshotRequest => ({ renderScope, wholeFileState: state });

		it("draws the state handed in under its scope, and hands that svg over", () => {
			const probe = mountScope();
			const state = openedOn(outerDoc());
			const seen = probe.withSnapshotRenderScope(
				wholeFileRequest(state, new Set(["outer-1"])),
				(svg) => ({ svg, wholeFile: probe.drawnWholeFile() }),
			);
			expect(seen.svg.matches(WHOLE_FILE_SELECTOR)).toBe(true);
			expect(seen.wholeFile).toEqual({
				rootIds: state.rootIds.join(" "),
				renderScope: "outer-1",
			});
			expect(probe.drawnWholeFile()).toBeNull();
		});

		it("leaves the live view's scope and zoom store alone", () => {
			const probe = mountScope();
			const seen = probe.withSnapshotRenderScope(
				wholeFileRequest(openedOn(outerDoc())),
				() => probe.zoomStore.isSnapshotRendering(),
			);
			expect(seen).toBe(false);
			expect(probe.renderedScopes.every((scope) => scope === null)).toBe(true);
		});

		it("takes the drawing away before it returns, also when the snapshot throws", () => {
			const probe = mountScope();
			const drawnAfter: (ReturnType<ScopeProbe["drawnWholeFile"]> | "unset")[] =
				[];
			act(() => {
				// Read inside act: nothing but the hook has flushed anything yet
				expect(() =>
					probe.withSnapshotRenderScope(
						wholeFileRequest(openedOn(outerDoc())),
						() => {
							throw new Error("clone failed");
						},
					),
				).toThrow("clone failed");
				drawnAfter.push(probe.drawnWholeFile());
			});
			expect(drawnAfter).toEqual([null]);
		});

		it("draws each of two in turn, and one between ordinary ones", () => {
			const probe = mountScope();
			const drawn = [
				wholeFileRequest(openedOn(outerDoc())),
				{ renderScope: "all" } satisfies SnapshotRequest,
				wholeFileRequest(insideFrame()),
			].map((request) =>
				probe.withSnapshotRenderScope(
					request,
					() => probe.drawnWholeFile()?.rootIds,
				),
			);
			expect(drawn).toEqual([
				"outer-1 outer-group frame-1 frame-2",
				undefined,
				"inner-1 inner-2 inner-group",
			]);
			expect(probe.drawnWholeFile()).toBeNull();
			expect(probe.latestScope()).toBeNull();
		});

		it("throws rather than hand over nothing when asked for while React commits, which cannot mount it", () => {
			const reactError = vi.spyOn(console, "error").mockReturnValue();
			const snapshot = vi.fn();
			const thrown: unknown[] = [];
			const zoomStore = createCanvasZoomStore(1);
			const liveSvgRef = {
				current: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
			};
			const CommittingProbe = () => {
				const { withSnapshotRenderScope } = useSnapshotRenderScope(
					liveSvgRef,
					zoomStore,
				);
				useLayoutEffect(() => {
					try {
						withSnapshotRenderScope(
							wholeFileRequest(openedOn(outerDoc())),
							snapshot,
						);
					} catch (error) {
						thrown.push(error);
					}
				}, [withSnapshotRenderScope]);
				return null;
			};
			const root = createRoot(document.createElement("div"));
			act(() => root.render(<CommittingProbe />));
			unmount = () => act(() => root.unmount());

			expect(String(thrown[0])).toContain("not mounted");
			expect(snapshot).not.toHaveBeenCalled();
			reactError.mockRestore();
		});
	});
});

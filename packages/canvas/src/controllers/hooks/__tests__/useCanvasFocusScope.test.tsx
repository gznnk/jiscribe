// @vitest-environment jsdom

import { act, useCallback, useRef } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useCanvasFocusScope } from "../useCanvasFocusScope";

/**
 * A screen whose focus belongs to one element in it: which of the two decides that
 * the focus is with the screen, and which one gets it.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type ScopedScreenProps = { autoFocus?: boolean; hasField?: boolean };

const ScopedScreen = ({
	autoFocus = false,
	hasField = false,
}: ScopedScreenProps) => {
	const containerRef = useRef<HTMLDivElement>(null);
	const screenRef = useRef<HTMLDivElement>(null);
	const targetRef = useRef<HTMLDivElement>(null);
	useCanvasFocusScope(
		containerRef,
		useCallback(() => screenRef.current, []),
		useCallback(() => targetRef.current, []),
		autoFocus,
	);
	return (
		<div ref={containerRef}>
			<button type="button" id="in-another-screen" />
			<div ref={screenRef} id="screen" tabIndex={0}>
				<div ref={targetRef} id="target" tabIndex={0} />
				{hasField && <input id="field" />}
			</div>
		</div>
	);
};

const roots: { unmount: () => void }[] = [];

beforeEach(() => {
	// jsdom answers false until something on the page was focused.
	vi.spyOn(document, "hasFocus").mockReturnValue(true);
});

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
	document.body.replaceChildren();
	vi.restoreAllMocks();
});

const mountScreen = (props: ScopedScreenProps) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const render = (nextProps: ScopedScreenProps) => {
		act(() => {
			root.render(<ScopedScreen {...nextProps} />);
		});
	};
	render(props);
	return { render };
};

const focusElement = (id: string) => {
	act(() => {
		document.getElementById(id)!.focus();
	});
};

const focusedId = () => document.activeElement?.id;

describe("useCanvasFocusScope", () => {
	it("puts the initial focus on the target, not on the screen around it", () => {
		mountScreen({ autoFocus: true });
		expect(focusedId()).toBe("target");
	});

	it("leaves the focus on a control of the screen that is not in the target", () => {
		const { render } = mountScreen({ hasField: true });
		focusElement("field");
		render({ hasField: true });
		expect(focusedId()).toBe("field");
	});

	it("puts the focus a removed control held on the target", () => {
		const { render } = mountScreen({ hasField: true });
		focusElement("field");
		render({ hasField: false });
		expect(focusedId()).toBe("target");
	});

	it("puts the focus left in another screen on the target", () => {
		const { render } = mountScreen({});
		focusElement("in-another-screen");
		render({});
		expect(focusedId()).toBe("target");
	});
});

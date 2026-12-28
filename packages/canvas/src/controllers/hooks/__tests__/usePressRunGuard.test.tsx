// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePressRunGuard } from "../usePressRunGuard";

/**
 * What only the browser's own `click` shows: a host's button (a toolbar `slot`) acts
 * on that, not on the pointer events the canvas's controls do.
 */

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

type GuardedProps = {
	screenKey: number;
	onHostClick: () => void;
	onHistoryCommand: (commandId: string) => void;
	pressedAction?: string;
};

const Guarded = ({
	screenKey,
	onHostClick,
	onHistoryCommand,
	pressedAction,
}: GuardedProps) => (
	<div {...usePressRunGuard(screenKey, onHistoryCommand)}>
		<button
			type="button"
			data-kind="menu"
			data-id="toolbar"
			data-action={pressedAction}
			onClick={onHostClick}
		/>
	</div>
);

const roots: { unmount: () => void }[] = [];

afterEach(() => {
	act(() => {
		roots.splice(0).forEach((root) => {
			root.unmount();
		});
	});
	document.body.replaceChildren();
});

const mountGuarded = (props: Omit<GuardedProps, "screenKey">) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const show = (screenKey: number, nextProps = props) => {
		act(() => {
			root.render(<Guarded {...nextProps} screenKey={screenKey} />);
		});
	};
	show(0);
	/** One press of the button, `time` ms into the test. */
	const press = (time: number) => {
		act(() => {
			for (const type of ["pointerdown", "click"]) {
				const event = new MouseEvent(type, {
					bubbles: true,
					cancelable: true,
					clientX: 10,
					clientY: 10,
				});
				Object.defineProperty(event, "timeStamp", { value: time });
				Object.defineProperty(event, "pointerType", { value: "mouse" });
				container.querySelector("button")!.dispatchEvent(event);
			}
		});
	};
	return { show, press };
};

describe("usePressRunGuard", () => {
	it("keeps the rest of a run from a host's button the switched screen brought there", () => {
		const onHostClick = vi.fn();
		const onHistoryCommand = vi.fn();
		const { show, press } = mountGuarded({ onHostClick, onHistoryCommand });
		press(1000);
		expect(onHostClick).toHaveBeenCalledTimes(1);

		show(1);
		press(1200);
		press(1400);
		expect(onHostClick).toHaveBeenCalledTimes(1);
		expect(onHistoryCommand).not.toHaveBeenCalled();

		// The run is over, and the next press is one on this screen.
		press(2400);
		expect(onHostClick).toHaveBeenCalledTimes(2);
	});

	it("lets a run on one screen through", () => {
		const onHostClick = vi.fn();
		const { press } = mountGuarded({ onHostClick, onHistoryCommand: vi.fn() });
		press(1000);
		press(1200);
		expect(onHostClick).toHaveBeenCalledTimes(2);
	});

	it("carries a run on undo over as undo, and presses nothing", () => {
		const onHostClick = vi.fn();
		const onHistoryCommand = vi.fn();
		const props = { onHostClick, onHistoryCommand };
		const { show, press } = mountGuarded({
			...props,
			pressedAction: "command:undo",
		});
		press(1000);
		show(1, props);
		press(1200);
		expect(onHistoryCommand).toHaveBeenCalledWith("undo");
		expect(onHostClick).toHaveBeenCalledTimes(1);
	});
});

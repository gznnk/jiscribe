// PROTOTYPE: the thin header of the word-mode example — the document's name,
// whether it is saved, and the file actions. What acts on the document's
// content lives in the canvas (the toolbar pill and the text menu); this part
// is the host's, coloured from the canvas theme so the two read as one.
import { lightCanvasTheme } from "@jiscribe/canvas";
import { useEffect, useRef, useState } from "react";

const tokens = lightCanvasTheme.tokens;

type BridgeState = {
	selection: { objectIds: string[] };
	objects: Record<string, { type: string; parentId?: string }>;
};
type Bridge = { getState: () => BridgeState };

const bridge = (): Bridge | undefined =>
	(globalThis as { __jiscribeWord?: Bridge }).__jiscribeWord;

/** Whether the selection sits inside a figure (the stencil bar shows then). */
const readFigureActive = (): boolean => {
	const state = bridge()?.getState();
	if (!state) {
		return false;
	}
	return state.selection.objectIds.some((id) => {
		let object: BridgeState["objects"][string] | undefined = state.objects[id];
		while (object) {
			if (object.type === "figure") {
				return true;
			}
			object = object.parentId ? state.objects[object.parentId] : undefined;
		}
		return false;
	});
};

type HeaderButtonProps = {
	title: string;
	onClick: () => void;
	testId: string;
	children: React.ReactNode;
};

/** A text button in the canvas toolbar's look (ToolbarIconButton, widened). */
const HeaderButton = ({
	title,
	onClick,
	testId,
	children,
}: HeaderButtonProps) => {
	const [hover, setHover] = useState(false);
	return (
		<button
			type="button"
			title={title}
			data-testid={testId}
			onClick={onClick}
			onPointerEnter={() => setHover(true)}
			onPointerLeave={() => setHover(false)}
			style={{
				height: 28,
				padding: "0 10px",
				border: "1px solid transparent",
				borderRadius: tokens.radius,
				background: hover ? tokens.surfaceHover : "transparent",
				color: tokens.foreground,
				font: "13px system-ui, sans-serif",
				cursor: "pointer",
				whiteSpace: "nowrap",
			}}
		>
			{children}
		</button>
	);
};

type WordHeaderProps = {
	docName: string;
	onDocNameChange: (name: string) => void;
	saveState: "saved" | "saving";
	onNew: () => void;
	onReset: () => void;
	onDownload: () => void;
	/** Reports whether a figure is being edited, for the stencil bar. */
	onFigureActiveChange: (active: boolean) => void;
	/** Set while one figure is open on its own canvas: the header then leads back. */
	figureLabel?: string;
	onBack: () => void;
};

export function WordHeader({
	docName,
	onDocNameChange,
	saveState,
	onNew,
	onReset,
	onDownload,
	onFigureActiveChange,
	figureLabel,
	onBack,
}: WordHeaderProps) {
	const figureRef = useRef(false);

	// Cheap: poll the canvas for whether a figure is being edited.
	useEffect(() => {
		const timer = window.setInterval(() => {
			const next = readFigureActive();
			if (next !== figureRef.current) {
				figureRef.current = next;
				onFigureActiveChange(next);
			}
		}, 120);
		return () => window.clearInterval(timer);
	}, [onFigureActiveChange]);

	if (figureLabel !== undefined) {
		return (
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: 8,
					height: 40,
					padding: "0 12px",
					boxSizing: "border-box",
					background: tokens.surface,
					borderBottom: `1px solid ${tokens.border}`,
					font: "13px system-ui, sans-serif",
					color: tokens.foreground,
					flexShrink: 0,
				}}
				data-testid="word-header"
			>
				<HeaderButton title="文書に戻る" onClick={onBack} testId="word-back">
					← 文書に戻る
				</HeaderButton>
				<span style={{ color: tokens.foregroundMuted }}>{docName}</span>
				<span style={{ color: tokens.foregroundMuted }}>/</span>
				<span style={{ fontWeight: 600 }} data-testid="word-figure-label">
					{figureLabel}
				</span>
				<span style={{ color: tokens.foregroundMuted, fontSize: 12 }}>
					{saveState === "saving" ? "保存中…" : "保存済み"}
				</span>
			</div>
		);
	}

	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				gap: 4,
				height: 40,
				padding: "0 12px",
				boxSizing: "border-box",
				background: tokens.surface,
				borderBottom: `1px solid ${tokens.border}`,
				font: "13px system-ui, sans-serif",
				color: tokens.foreground,
				flexShrink: 0,
			}}
			data-testid="word-header"
		>
			<input
				value={docName}
				onChange={(event) => onDocNameChange(event.target.value)}
				style={{
					width: 220,
					height: 28,
					boxSizing: "border-box",
					border: "1px solid transparent",
					borderRadius: tokens.radius,
					padding: "0 8px",
					font: "600 13px system-ui, sans-serif",
					color: tokens.foreground,
					background: "transparent",
					outline: "none",
				}}
				onFocus={(event) => {
					event.currentTarget.style.borderColor = tokens.accent;
					event.currentTarget.style.background = tokens.inputBg;
				}}
				onBlur={(event) => {
					event.currentTarget.style.borderColor = "transparent";
					event.currentTarget.style.background = "transparent";
				}}
				title="文書名"
			/>
			<span style={{ color: tokens.foregroundMuted, fontSize: 12 }}>
				{saveState === "saving" ? "保存中…" : "保存済み"}
			</span>
			<div style={{ flex: 1 }} />
			<HeaderButton title="新しい文書" onClick={onNew} testId="word-new">
				新規
			</HeaderButton>
			<HeaderButton
				title="見本の文書に戻す"
				onClick={onReset}
				testId="word-reset"
			>
				見本に戻す
			</HeaderButton>
			<HeaderButton
				title=".jis としてダウンロード"
				onClick={onDownload}
				testId="word-download"
			>
				.jis ダウンロード
			</HeaderButton>
		</div>
	);
}

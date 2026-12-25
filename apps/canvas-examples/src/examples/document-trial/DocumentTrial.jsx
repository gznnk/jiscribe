/* eslint-disable */
// A throwaway trial of the document mode: the text is a ProseMirror editor, and a
// figure in it is a real <Canvas> edited where it stands. Not the shape of the code to
// come: no part of the engine knows about it.
import { Canvas, lightCanvasTheme } from "@jiscribe/canvas";
import { baseKeymap } from "prosemirror-commands";
import {
	closeHistory,
	history,
	redo,
	redoDepth,
	undo,
	undoDepth,
} from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { EditorState, NodeSelection, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal, flushSync } from "react-dom";

import { clipboardSerializer, transformPastedHTML } from "./clipboard.js";
import { docToNode, nodeToDoc } from "./convert.js";
import {
	alone,
	applyDocument,
	editingKeys,
	handlePaste,
	idsPlugin,
	prefixRules,
	setKind,
	style,
} from "./editing.js";
import { blockViews, markersPlugin } from "./numbering.js";
import { makeLong, sample } from "./sample.js";
import { kindOf, schema } from "./schema.js";
import "./document-trial.css";

const KINDS = [
	["title", "表題"],
	["heading1", "見出し 1"],
	["heading2", "見出し 2"],
	["heading3", "見出し 3"],
	["body", "本文"],
	["bullet", "箇条書き"],
	["numbered", "番号付きリスト"],
	["quote", "引用"],
	["code", "コードブロック"],
];

const HELP = [
	["行の頭で # と空白", "見出し 1。## と ### で 2 と 3"],
	[
		"- と空白 / 1. と空白",
		"箇条書き / 番号付きリスト。Tab と Shift+Tab で深さ",
	],
	["> と空白 / ``` と空白", "引用 / コードブロック"],
	["Shift+Enter", "段落の中で改行"],
	[
		"段落をまたいでドラッグ",
		"文字単位で選べる。太字・コピー・削除がまとめて効く",
	],
	["図の中の図形を押す", "その場で直せる。図の外を押すか Esc で文章へ戻る"],
	["Ctrl+Z", "文章も図も一続きで元に戻る"],
];

const DRAFT_KEY = "jiscribe-document-trial";
const MAX_DRAFT_BLOCKS = 1000;

const readDraft = () => {
	try {
		const draft = JSON.parse(localStorage.getItem(DRAFT_KEY));
		if (!draft) {
			return null;
		}
		docToNode(draft).check();
		return draft;
	} catch {
		return null;
	}
};

const writeDraft = (doc) => {
	try {
		if (doc) {
			localStorage.setItem(DRAFT_KEY, JSON.stringify(doc));
		} else {
			localStorage.removeItem(DRAFT_KEY);
		}
	} catch {
		// The page works without it.
	}
};

/** A figure of the document: drawn shrunk to the column, and edited in place while active. */
const Figure = ({ figure, isActive, onActivate, onUndo, onRedo }) => {
	const { node, dom, commit, leave } = figure;
	const { id, width, height, doc } = node.attrs;
	const canvasRef = useRef(null);
	const [columnWidth, setColumnWidth] = useState(0);
	useLayoutEffect(() => {
		const observer = new ResizeObserver(() => setColumnWidth(dom.clientWidth));
		observer.observe(dom);
		setColumnWidth(dom.clientWidth);
		return () => observer.disconnect();
	}, [dom]);

	// The scale stands still while the figure is being edited.
	const fittedScale = Math.min(1, columnWidth / width);
	const heldScaleRef = useRef(fittedScale);
	if (!isActive) {
		heldScaleRef.current = fittedScale;
	}
	const scale = heldScaleRef.current;
	useEffect(() => {
		canvasRef.current?.viewport.setViewport({ minX: 0, minY: 0, zoom: scale });
	}, [scale, isActive]);

	if (columnWidth === 0) {
		return null;
	}
	return (
		<div
			className={isActive ? "trial-frame active" : "trial-frame"}
			style={{ width: width * scale, height: height * scale }}
			// One press both starts the editing and reaches the shape under it; a touch
			// starts it on the tap, so that scrolling over a figure does not.
			onPointerDownCapture={(event) => {
				if (isActive || event.pointerType !== "mouse") {
					return;
				}
				flushSync(() => onActivate(id));
				// The shapes take no press while the canvas is only shown, so this one was
				// aimed at the ground: it is sent again at what lies under it now.
				event.stopPropagation();
				const { nativeEvent } = event;
				document
					.elementFromPoint(nativeEvent.clientX, nativeEvent.clientY)
					?.dispatchEvent(new PointerEvent("pointerdown", nativeEvent));
			}}
			onClickCapture={() => {
				if (!isActive) {
					onActivate(id);
				}
			}}
			onKeyDownCapture={(event) => {
				const canvas = canvasRef.current;
				if (
					event.key === "Escape" &&
					canvas !== null &&
					canvas.selection.getSelectedIds().length === 0 &&
					canvas.interaction.getStatus().editingTextId === null
				) {
					event.stopPropagation();
					leave();
				}
			}}
		>
			<Canvas
				ref={canvasRef}
				doc={doc}
				onCommit={commit}
				viewOnly={!isActive}
				theme={lightCanvasTheme}
				locale="ja"
				autoFocus={false}
				gestureHandling="cooperative"
				toolbar={{ show: false }}
				stencilBar={{ show: false }}
				initialConfig={{ viewport: { minX: 0, minY: 0, zoom: scale } }}
				onUndo={onUndo}
				onRedo={onRedo}
			/>
		</div>
	);
};

/** Whether the whole selection has the style, or what is typed at the caret would get it. */
const hasStyle = (state, key) => {
	const { from, to, empty, $from } = state.selection;
	const type = schema.marks[key];
	if (empty) {
		return !!type.isInSet(state.storedMarks ?? $from.marks());
	}
	let isEverywhere = true;
	state.doc.nodesBetween(from, to, (node) => {
		if (node.isText && !type.isInSet(node.marks)) {
			isEverywhere = false;
		}
	});
	return isEverywhere;
};

const BarButton = ({ label, title, isOn, disabled, run }) => (
	<button
		type="button"
		title={title}
		disabled={disabled}
		className={isOn ? "on" : ""}
		// The press must not take the focus off the text.
		onMouseDown={(event) => {
			event.preventDefault();
			run();
		}}
	>
		{label}
	</button>
);

export function DocumentTrial() {
	// The document's fields outside the text: what the editor's own state leaves out.
	const fileRef = useRef(null);
	fileRef.current ??= readDraft() ?? sample;
	const rootRef = useRef(null);
	const contentRef = useRef(null);
	const viewRef = useRef(null);
	const isPressingRef = useRef(false);
	const draftTimerRef = useRef(0);
	const [state, setState] = useState(null);
	const [figures, setFigures] = useState([]);
	const [activeId, setActiveId] = useState(null);
	const [isKindMenuOpen, setIsKindMenuOpen] = useState(false);
	const [isHelpOpen, setIsHelpOpen] = useState(false);
	const [bubble, setBubble] = useState(null);
	const [hasHeadingNumbers, setHasHeadingNumbers] = useState(
		fileRef.current.root[0].headingNumbers === true,
	);

	const run = useCallback((command) => {
		const view = viewRef.current;
		command(view.state, view.dispatch, view);
		view.focus();
	}, []);

	const saveDraftSoon = useCallback(() => {
		clearTimeout(draftTimerRef.current);
		draftTimerRef.current = setTimeout(() => {
			const view = viewRef.current;
			if (view !== null && view.state.doc.childCount < MAX_DRAFT_BLOCKS) {
				writeDraft(nodeToDoc(view.state.doc, fileRef.current));
			}
		}, 500);
	}, []);

	/** Puts the text menu over the selection; nothing while the pointer is still dragging it. */
	const placeBubble = useCallback((view) => {
		const { selection } = view.state;
		if (
			isPressingRef.current ||
			selection.empty ||
			!(selection instanceof TextSelection)
		) {
			setBubble(null);
			return;
		}
		const start = view.coordsAtPos(selection.from);
		const end = view.coordsAtPos(selection.to);
		const content = contentRef.current.getBoundingClientRect();
		const x =
			start.top === end.top ? (start.left + end.left) / 2 : start.left + 120;
		setBubble({
			x: Math.min(Math.max(x - content.left, 100), content.width - 100),
			y: Math.max(start.top - content.top, 110),
		});
	}, []);

	const openFile = useCallback((file) => {
		clearTimeout(draftTimerRef.current);
		fileRef.current = file;
		const view = viewRef.current;
		const opened = EditorState.create({
			doc: docToNode(file),
			plugins: view.state.plugins,
		});
		view.updateState(opened);
		setState(opened);
		setActiveId(null);
		setBubble(null);
		setIsHelpOpen(false);
		setHasHeadingNumbers(file.root[0].headingNumbers === true);
		view.focus();
		contentRef.current.parentElement.scrollTo(0, 0);
	}, []);

	const mountEditor = useCallback((element) => {
		const startedAt = performance.now();
		const view = new EditorView(element, {
			state: EditorState.create({
				doc: docToNode(fileRef.current),
				plugins: [
					history({ depth: 500, newGroupDelay: 1000 }),
					prefixRules,
					keymap(editingKeys),
					keymap(baseKeymap),
					idsPlugin,
					markersPlugin,
				],
			}),
			attributes: {
				class: "trial-page",
				role: "textbox",
				"aria-multiline": "true",
				"aria-label": "文書",
				spellcheck: "false",
			},
			clipboardSerializer,
			transformPastedHTML,
			handlePaste,
			nodeViews: {
				...blockViews,
				figure: (node, editorView, getPos) => {
					const dom = document.createElement("div");
					dom.className = "trial-figure";
					dom.contentEditable = "false";
					const commit = (doc) =>
						editorView.dispatch(
							alone(editorView.state.tr).setNodeAttribute(getPos(), "doc", doc),
						);
					const leave = () => {
						setActiveId(null);
						editorView.dispatch(
							editorView.state.tr.setSelection(
								NodeSelection.create(editorView.state.doc, getPos()),
							),
						);
						editorView.focus();
					};
					// React must not be asked to draw inside its own rendering.
					const show = (shownNode) =>
						queueMicrotask(() =>
							setFigures((shown) => [
								...shown.filter((figure) => figure.dom !== dom),
								{ dom, node: shownNode, commit, leave },
							]),
						);
					show(node);
					return {
						dom,
						update: (nextNode) => {
							if (nextNode.type !== node.type) {
								return false;
							}
							show(nextNode);
							return true;
						},
						stopEvent: () => true,
						ignoreMutation: () => true,
						destroy: () =>
							queueMicrotask(() =>
								setFigures((shown) =>
									shown.filter((figure) => figure.dom !== dom),
								),
							),
					};
				},
			},
			dispatchTransaction(tr) {
				const next = this.state.apply(tr);
				this.updateState(next);
				setState(next);
				if (tr.docChanged) {
					saveDraftSoon();
				}
				if (tr.getMeta("alone")) {
					this.dispatch(closeHistory(next.tr));
					return;
				}
				placeBubble(this);
			},
		});
		viewRef.current = view;
		setState(view.state);
		element.getBoundingClientRect();
		// For the checks run from outside.
		window.trial = {
			view,
			mountMs: performance.now() - startedAt,
			readDoc: () => nodeToDoc(view.state.doc, fileRef.current),
			applyDoc: (doc) => {
				const tr = applyDocument(view.state, docToNode(doc));
				if (tr) {
					view.dispatch(tr);
				}
			},
			openFile,
			readFile: () => fileRef.current,
			undo: () => undo(view.state, view.dispatch),
			TextSelection,
		};
		return () => {
			clearTimeout(draftTimerRef.current);
			viewRef.current = null;
			view.destroy();
		};
	}, []);

	useEffect(() => {
		const handlePress = (event) => {
			if (!(event.target instanceof Element)) {
				return;
			}
			isPressingRef.current = event.target.closest(".trial-page") !== null;
			if (!event.target.closest(".trial-frame")) {
				setActiveId(null);
			}
			if (!event.target.closest(".trial-kinds")) {
				setIsKindMenuOpen(false);
			}
			if (!event.target.closest(".trial-help")) {
				setIsHelpOpen(false);
			}
		};
		const handleRelease = () => {
			if (!isPressingRef.current) {
				return;
			}
			isPressingRef.current = false;
			// The browser reports the selection of a click after the release.
			setTimeout(() => {
				if (viewRef.current !== null) {
					placeBubble(viewRef.current);
				}
			}, 0);
		};
		document.addEventListener("pointerdown", handlePress, true);
		document.addEventListener("pointerup", handleRelease, true);
		document.addEventListener("pointercancel", handleRelease, true);
		return () => {
			document.removeEventListener("pointerdown", handlePress, true);
			document.removeEventListener("pointerup", handleRelease, true);
			document.removeEventListener("pointercancel", handleRelease, true);
		};
	}, []);

	const toggleHeadingNumbers = () => {
		const file = fileRef.current;
		fileRef.current = {
			...file,
			root: [{ ...file.root[0], headingNumbers: !hasHeadingNumbers }],
		};
		setHasHeadingNumbers(!hasHeadingNumbers);
		saveDraftSoon();
	};

	const caretBlock =
		state === null
			? null
			: state.selection.$from.depth > 0
				? state.selection.$from.node(1)
				: (state.selection.node ?? state.doc.firstChild);
	const kind = caretBlock === null ? null : kindOf(caretBlock);

	return (
		<div className="trial" ref={rootRef}>
			<div className="trial-scroller">
				<div className="trial-content" ref={contentRef}>
					<div
						ref={mountEditor}
						className={hasHeadingNumbers ? "" : "no-numbers"}
					/>
					{bubble !== null && activeId === null && (
						<div
							className="trial-pill trial-bubble"
							style={{ left: bubble.x, top: bubble.y - 46 }}
						>
							<BarButton
								label={<b>B</b>}
								title="太字"
								isOn={hasStyle(state, "fontWeight")}
								run={() => run(style("fontWeight", "bold"))}
							/>
							<BarButton
								label={<em>I</em>}
								title="斜体"
								isOn={hasStyle(state, "fontStyle")}
								run={() => run(style("fontStyle", "italic"))}
							/>
							<BarButton
								label={<s>S</s>}
								title="取り消し線"
								isOn={hasStyle(state, "textDecoration")}
								run={() => run(style("textDecoration", "line-through"))}
							/>
							<BarButton
								label={<code>{"<>"}</code>}
								title="インラインコード"
								isOn={hasStyle(state, "code")}
								run={() => run(style("code", true))}
							/>
							<BarButton
								label={<mark>A</mark>}
								title="ハイライト"
								isOn={hasStyle(state, "highlight")}
								run={() => run(style("highlight", "#fff3a3"))}
							/>
						</div>
					)}
				</div>
			</div>
			<div className="trial-pill trial-tools">
				<BarButton
					label="↶"
					title="元に戻す"
					disabled={state === null || undoDepth(state) === 0}
					run={() => run(undo)}
				/>
				<BarButton
					label="↷"
					title="やり直す"
					disabled={state === null || redoDepth(state) === 0}
					run={() => run(redo)}
				/>
				<i />
				<div className="trial-kinds">
					<button
						type="button"
						className="trial-kind"
						onMouseDown={(event) => {
							event.preventDefault();
							setIsKindMenuOpen(!isKindMenuOpen);
						}}
					>
						{KINDS.find(([id]) => id === kind)?.[1] ?? "図"}
						<span>▾</span>
					</button>
					{isKindMenuOpen && (
						<div className="trial-menu">
							{KINDS.map(([id, label]) => (
								<BarButton
									key={id}
									label={label}
									isOn={id === kind}
									run={() => {
										setIsKindMenuOpen(false);
										run(setKind(id));
									}}
								/>
							))}
						</div>
					)}
				</div>
				<BarButton
					label="1.1"
					title="章番号"
					isOn={hasHeadingNumbers}
					run={toggleHeadingNumbers}
				/>
			</div>
			<div className="trial-pill trial-help">
				<button
					type="button"
					className={isHelpOpen ? "on" : ""}
					onClick={() => setIsHelpOpen(!isHelpOpen)}
				>
					試し方
				</button>
				{isHelpOpen && (
					<div className="trial-menu trial-sheet">
						<dl>
							{HELP.map(([term, text]) => (
								<div key={term}>
									<dt>{term}</dt>
									<dd>{text}</dd>
								</div>
							))}
						</dl>
						<p>書いた内容は、このブラウザにだけ残ります。</p>
						<button
							type="button"
							onClick={() => {
								writeDraft(null);
								openFile(sample);
							}}
						>
							最初の文書に戻す
						</button>
						<button type="button" onClick={() => openFile(makeLong(3000))}>
							3,000 段落の文書を開く
						</button>
					</div>
				)}
			</div>
			{figures.map((figure) =>
				createPortal(
					<Figure
						figure={figure}
						isActive={activeId === figure.node.attrs.id}
						onActivate={setActiveId}
						onUndo={() => undo(viewRef.current.state, viewRef.current.dispatch)}
						onRedo={() => redo(viewRef.current.state, viewRef.current.dispatch)}
					/>,
					figure.dom,
					figure.node.attrs.id,
				),
			)}
		</div>
	);
}

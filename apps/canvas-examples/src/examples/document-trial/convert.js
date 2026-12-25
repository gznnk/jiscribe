/* eslint-disable */
// The file's shape and the editable one, block by block; a block is converted once.
import { schema } from "./schema.js";
const docByNode = new WeakMap();
const nodeByDoc = new WeakMap();
const sameStyle = (a, b) => {
	const { text: _, ...style } = a;
	return JSON.stringify(style) === JSON.stringify(b);
};
const toInline = (text, inCode) =>
	(typeof text === "string" ? [{ text }] : text).flatMap(
		({ text: chars, ...style }) => {
			const marks = Object.entries(style).map(([key, value]) =>
				schema.marks[key].create({ value }),
			);
			if (inCode) return chars === "" ? [] : [schema.text(chars, marks)];
			return chars
				.split("\n")
				.flatMap((line, i) => [
					...(i > 0 ? [schema.nodes.hardBreak.create(null, null, marks)] : []),
					...(line === "" ? [] : [schema.text(line, marks)]),
				]);
		},
	);
const toRichText = (node) => {
	const runs = [];
	node.forEach((child) => {
		const chars = child.isText ? child.text : "\n";
		const style = Object.fromEntries(
			child.marks.map((mark) => [mark.type.name, mark.attrs.value]),
		);
		const last = runs.at(-1);
		if (last && sameStyle(last, style)) last.text += chars;
		else runs.push({ text: chars, ...style });
	});
	return runs.length === 0
		? ""
		: runs.length === 1 && Object.keys(runs[0]).length === 1
			? runs[0].text
			: runs;
};
const blockToNode = (block) => {
	let node = nodeByDoc.get(block);
	if (!node) {
		const base = { id: block.id, meta: block.meta ?? null };
		node =
			block.type === "canvas"
				? schema.nodes.figure.create({
						...base,
						width: block.width,
						height: block.height,
						doc: block.doc,
					})
				: block.kind === "code"
					? schema.nodes.codeBlock.create(
							base,
							toInline(block.text ?? "", true),
						)
					: schema.nodes.paragraph.create(
							{
								...base,
								kind: block.kind ?? "body",
								listLevel: block.listLevel ?? 0,
							},
							toInline(block.text ?? "", false),
						);
		nodeByDoc.set(block, node);
		docByNode.set(node, block);
	}
	return node;
};
const nodeToBlock = (node) => {
	let block = docByNode.get(node);
	if (!block) {
		const {
			id,
			meta,
			kind = "code",
			listLevel = 0,
			width,
			height,
			doc,
		} = node.attrs;
		block = { id, type: "paragraph" };
		if (node.type.name === "figure")
			Object.assign(block, { type: "canvas", width, height, doc });
		else {
			if (kind !== "body") block.kind = kind;
			if (listLevel > 0) block.listLevel = listLevel;
			if (node.childCount > 0) block.text = toRichText(node);
		}
		if (meta) block.meta = meta;
		docByNode.set(node, block);
		nodeByDoc.set(block, node);
	}
	return block;
};
export const docToNode = (file) =>
	schema.node(
		"doc",
		null,
		file.root[0].children.length === 0
			? [schema.node("paragraph")]
			: file.root[0].children.map(blockToNode),
	);
export const nodeToDoc = (node, file) => {
	const children = [];
	node.forEach((child) => children.push(nodeToBlock(child)));
	return { ...file, root: [{ ...file.root[0], children }] };
};

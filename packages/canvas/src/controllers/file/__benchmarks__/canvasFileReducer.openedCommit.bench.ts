import type { CanvasDoc } from "@jiscribe/doc";
import { bench, describe } from "vitest";

import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createInitialControllerState } from "../../reducer/createInitialControllerState";
import {
	command,
	createFile,
	docOf,
	fileTestRegistries,
	frameHolding,
	nestedCanvasContentCache,
	nestedTestRegistries,
	onOpened,
	openFrame,
	rect,
	select,
} from "../__tests__/support/fileTestKit";
import { createCanvasFileReducer } from "../canvasFileReducer";

const SHAPE_COUNT = 2000;

const shapes = Array.from({ length: SHAPE_COUNT }, (_, index) =>
	rect(`s-${index}`, (index % 50) * 60, Math.floor(index / 50) * 60),
);
const nudge = command("move-right");

const shapesDoc: CanvasDoc = docOf(shapes);
const reduceAlone = createCanvasReducer(fileTestRegistries);
const alone = reduceAlone(
	createInitialControllerState(shapesDoc, fileTestRegistries),
	select("s-0"),
);
const nudgedAlone = reduceAlone(alone, nudge);
// Not the kit's reduceFile, which freezes the state each time.
const reduceFile = createCanvasFileReducer(
	fileTestRegistries,
	nestedTestRegistries,
	nestedCanvasContentCache.readState,
);
const opened = reduceFile(
	openFrame(createFile(docOf([frameHolding(shapes)]))),
	onOpened(select("s-0")),
);
const nudgedOpened = reduceFile(opened, onOpened(nudge));

// What one repeat of a held arrow key costs in the reducer: the document opened
// as the file, and the same one in a canvas object, where each repeat is an edit
// of the frame as well. The second starts from an edit made already, as every
// repeat but the first does.
describe("a held arrow key on one of 2000 shapes", () => {
	bench("in the file's own document", () => {
		reduceAlone(nudgedAlone, nudge);
	});

	bench("in an opened canvas", () => {
		reduceFile(nudgedOpened, onOpened(nudge));
	});
});

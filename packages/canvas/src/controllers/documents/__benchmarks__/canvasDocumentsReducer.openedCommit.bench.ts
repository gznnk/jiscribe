import type { CanvasDoc } from "@jiscribe/doc";
import { bench, describe } from "vitest";

import { createCanvasReducer } from "../../reducer/canvasReducer";
import { createInitialControllerState } from "../../reducer/createInitialControllerState";
import {
	command,
	createDocuments,
	docOf,
	mainTestRegistries,
	canvasHolding,
	embeddedCanvasContentCache,
	embeddedTestRegistries,
	onOpened,
	openEmbeddedCanvas,
	rect,
	reduceOnShown,
	select,
} from "../__tests__/support/documentsTestKit";
import { createCanvasDocumentsReducer } from "../canvasDocumentsReducer";

const SHAPE_COUNT = 2000;

const shapes = Array.from({ length: SHAPE_COUNT }, (_, index) =>
	rect(`s-${index}`, (index % 50) * 60, Math.floor(index / 50) * 60),
);
const nudge = command("move-right");

const shapesDoc: CanvasDoc = docOf(shapes);
const reduceAlone = createCanvasReducer(mainTestRegistries);
const alone = reduceAlone(
	createInitialControllerState(shapesDoc, mainTestRegistries),
	select("s-0"),
);
const nudgedAlone = reduceAlone(alone, nudge);
// Not the kit's reduceDocuments, which freezes the state each time.
const reduceDocuments = createCanvasDocumentsReducer(
	mainTestRegistries,
	embeddedTestRegistries,
	embeddedCanvasContentCache,
);
const opened = reduceDocuments(
	openEmbeddedCanvas(createDocuments(docOf([canvasHolding(shapes)]))),
	onOpened(select("s-0")),
);
const nudgedOpened = reduceDocuments(opened, onOpened(nudge));

const openedInner = reduceDocuments(
	reduceOnShown(
		openEmbeddedCanvas(
			createDocuments(
				docOf([
					canvasHolding([
						...shapes,
						canvasHolding([rect("deep", 0, 0)], { id: "inner-frame" }),
					]),
				]),
			),
		),
		select("inner-frame"),
		command("openCanvas"),
	),
	onOpened(select("deep"), 2),
);
const nudgedInner = reduceDocuments(openedInner, onOpened(nudge, 2));

// What one repeat of a held arrow key costs in the reducer: the document opened
// as the file, and the same one in a canvas object, where each repeat is an edit
// of the frame as well. The second starts from an edit made already, as every
// repeat but the first does. The third is on the one shape of a canvas inside that
// one, whose 2000 shapes are what lies around it.
describe("a held arrow key on one of 2000 shapes", () => {
	bench("in the main document", () => {
		reduceAlone(nudgedAlone, nudge);
	});

	bench("in an opened canvas", () => {
		reduceDocuments(nudgedOpened, onOpened(nudge));
	});

	bench("in a canvas inside an opened one", () => {
		reduceDocuments(nudgedInner, onOpened(nudge, 2));
	});
});

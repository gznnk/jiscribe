// Relative, never through @jiscribe/canvas-sdk: canvas may not depend on the kit it ships.
import type { PickedImage, StencilCategory } from "../../src";
import { basicStencilCategory } from "../../src";
import {
	specBrowseStencilCategory,
	specShapesPlugin,
	specShapesStencilCategory,
} from "../plugins/specShapesPlugin";
import { mountPluginHarness } from "../testing-harness";

// Core owns ten primitive types; everything richer lives in plugins, so the specs that
// need a category, a click-placed type, a <g>-rooted render or a text slot get them from
// specShapesPlugin — a test-only stand-in this package defines, not a shipped plugin.
// No shipped plugin is registered here: each one owns its e2e suite, and the seven
// mounted together are covered by apps/canvas-examples.

// The shape library sidebar is declared as a host would, rather than left to the default
// one (which ?noStencilLibrary shows). Core's primitives and the same test-only category
// give the specs both a section of shapes and a category living on the bar and in the
// sidebar at once; a third test-only category, kept off the bar, offers the "show all"
// view.
//
// The presets sit on the stencil bar, as the shipped hosts put them, and the category
// flyout stays on the top bar, so both bars are under test.
const librarySections: StencilCategory[] = [
	basicStencilCategory,
	specShapesStencilCategory,
	specBrowseStencilCategory,
];

// A 1x1 transparent PNG, the smallest file an <image> can actually draw. The
// page resolves two names and rejects everything else: one to that PNG, and one
// to bytes that arrive but are no image. So a spec can put every outcome of the
// contract — a file that draws, one that arrives undrawable, and one that does
// not arrive — on one canvas.
const OK_IMAGE_SRC = "ok.png";
const OK_IMAGE_BYTES =
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4z8AAAAMBAQDuFqDsAAAAAElFTkSuQmCC";
const BROKEN_IMAGE_SRC = "broken.png";

const resolveHarnessImage = async (src: string): Promise<Blob> => {
	if (src === BROKEN_IMAGE_SRC) {
		return new Blob(["not a png"], { type: "image/png" });
	}
	if (src !== OK_IMAGE_SRC) {
		throw new Error(`no such image: ${src}`);
	}
	const response = await fetch(`data:image/png;base64,${OK_IMAGE_BYTES}`);
	return response.blob();
};

/**
 * Stands in for a host whose document folder holds the one file `ok.png`: by its
 * name alone, a page having no folder to compare the bytes with.
 */
const findHarnessImageSrc = async (image: File): Promise<string | null> =>
	image.name === OK_IMAGE_SRC ? OK_IMAGE_SRC : null;

/** Stands in for a user who chooses `ok.png` as soon as the picker opens. */
const pickHarnessImage = async (): Promise<PickedImage> => ({
	src: OK_IMAGE_SRC,
	blob: await resolveHarnessImage(OK_IMAGE_SRC),
});

mountPluginHarness({
	plugins: [specShapesPlugin],
	resolveImage: resolveHarnessImage,
	findImageSrc: findHarnessImageSrc,
	pickImage: pickHarnessImage,
	toolbarItems: [
		{ type: "stencilCategory", category: specShapesStencilCategory },
	],
	stencilBarPresetIds: [
		"rect",
		"ellipse",
		"polyline",
		"polygon",
		"text",
		"canvas",
		"pin",
		"card",
		"memo",
	],
	stencilLibrarySections: librarySections,
});

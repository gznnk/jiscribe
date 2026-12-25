import { fileURLToPath } from "node:url";

import js from "@eslint/js";
import prettierConfig from "eslint-config-prettier";
import importPlugin from "eslint-plugin-import";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Reading tseslint.configs.* registers the accessing config file's directory as a
// candidate tsconfigRootDir in a module-global set; with two or more candidates the
// root cannot be inferred and parsing throws. A CLI run loads only one config so it
// never happens there, but the VSCode ESLint extension loads this config and the
// private repository's in one process. Setting it explicitly skips the inference
// (both configs need to do so).
const tsconfigRootDir = fileURLToPath(new URL(".", import.meta.url));

// @jiscribe/doc has two entries in its package.json: the root and the one that
// carries what the root must not (the testing kit). The package map already
// refuses any other subpath; this pattern says so at lint time, with the way out
// in the message.
const docCuratedEntriesOnly = {
	group: ["@jiscribe/doc/**", "!@jiscribe/doc/testing"],
	message:
		"@jiscribe/doc has no deep import surface. Take it from @jiscribe/doc, or the testing kit from @jiscribe/doc/testing.",
};

// The no-restricted-imports patterns of every file. The last block setting the rule
// wins whole, so a block adding to them for some of the files has to spread them.
const packageEntriesOnly = [
	{
		group: ["@jiscribe/*/src/*"],
		message:
			"Import through the package root (for example @jiscribe/geometry). Reaching into src/ is not allowed.",
	},
	docCuratedEntriesOnly,
];

/**
 * The stack inside packages/canvas/src/controllers, low to high. A layer may not
 * import a *value* from a layer above it; types are allowed. That is the invariant
 * the code already holds — every backward edge in the folder graph is a type
 * contract (ObjectBehaviorTypes, SelectionControlRegistry, CanvasActions …), which
 * is what keeps the folder-level two-way pairs from being concrete import cycles,
 * the same trick applyObjectDefinition plays for plugin <-> registries.
 *
 * Left out on purpose:
 * - registries/ is the wiring layer; reaching into every layer is its job.
 * - the files directly under controllers/ are shared vocabulary (CanvasTypes) and
 *   the composition roots (Canvas.tsx, CanvasFile.tsx, CanvasScreen.tsx), not a layer.
 *
 * madge (pnpm dep:check) only reports cycles, so nothing else catches a value edge
 * that runs the wrong way.
 */
const CONTROLLER_LAYERS = [
	"utils",
	// controllers/parts is two entries (see controllers/parts/MODULE.md).
	"parts/utils",
	"selection",
	"textEdit",
	"style",
	"parts/kinds",
	"behaviors",
	// Its position: see controllers/history/MODULE.md.
	"history",
	"commands",
	"gestures",
	// Just below reducer, the one layer that runs the settling.
	"settle",
	"reducer",
	// Runs the reducer once per document of a file.
	"file",
	"notices",
	"hooks",
	"handles",
	"ui",
	// The screen of a page document; what it may take from the layers under it is
	// narrower than from them all (pageScreenFences).
	"page",
];

// What "**/<layer>/**" cannot match: a sibling under controllers/parts is imported
// as "../kinds/…", with no "parts/" in the specifier.
const CONTROLLER_LAYER_SIBLING_PATTERNS = {
	"parts/utils": ["../kinds/**"],
};

// The patterns match the import specifier, which is relative here, so they are
// written as "**/<layer>/**" rather than by full path.
const controllerLayerFences = CONTROLLER_LAYERS.slice(0, -1).map(
	(layer, i) => ({
		files: [`packages/canvas/src/controllers/${layer}/**`],
		ignores: ["**/__tests__/**", "**/__benchmarks__/**"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							// A layer name can recur inside a package subpath;
							// the fences are about this package's own layers only.
							group: [
								...CONTROLLER_LAYERS.slice(i + 1).map((up) => `**/${up}/**`),
								...(CONTROLLER_LAYER_SIBLING_PATTERNS[layer] ?? []),
								"!@jiscribe/**",
							],
							allowTypeImports: true,
							message: `controllers/${layer} is below these layers and cannot import a value from them (types are allowed). Move the value down, or take it as a type.`,
						},
					],
				},
			],
		},
	}),
);

/**
 * What fences controllers/page off, beside the layers under it not importing from it.
 * A page document has a state of its own, so its screen takes no value from what
 * works on a canvas's. And ProseMirror, which holds that state, is known to
 * page/editor/ alone, types included: everything else asks what that folder gives out.
 */
const pageScreenFences = [
	{
		files: ["packages/canvas/src/controllers/page/**"],
		ignores: ["**/__tests__/**", "**/__benchmarks__/**"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"**/reducer/**",
								"**/gestures/**",
								"**/file/**",
								"**/registries",
								"**/registries/**",
								"**/states/**",
								"!@jiscribe/**",
							],
							allowTypeImports: true,
							message:
								"These work on the state of a canvas, which a page document has none of. controllers/page cannot take a value from them (types are allowed).",
						},
					],
				},
			],
		},
	},
	{
		files: ["packages/canvas/src/**"],
		ignores: ["packages/canvas/src/controllers/page/editor/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						...packageEntriesOnly,
						{
							group: ["prosemirror-*"],
							message:
								"ProseMirror stays inside controllers/page/editor. Take what you need from there, in terms of the document.",
						},
					],
				},
			],
		},
	},
];

/**
 * The stack inside packages/doc/src, low to high (the "Directory structure" table of
 * packages/doc/README.md). A folder may not import from a folder above it, and types
 * count: a type two folders need lives in the lower one. Tests are left out, since a
 * test checks its subject against the built-in definitions and the parser.
 *
 * Left out on purpose: the files directly under src/ are the package's entries, which
 * reach into every folder.
 */
const DOC_LAYERS = [
	"model",
	"plugin",
	"rules",
	"validators",
	"definitions",
	"registries",
	"parse",
	"ops",
];

/**
 * file/ reads and writes the bytes a document is saved in and stands beside the stack:
 * it imports model/ alone, and nothing below parse/ imports it.
 */
const DOC_FILE_LAYER = "file";
const DOC_LAYERS_BELOW_PARSE = DOC_LAYERS.slice(0, DOC_LAYERS.indexOf("parse"));

const docLayerForbiddenImports = {
	...Object.fromEntries(
		DOC_LAYERS.map((layer, i) => [
			layer,
			[
				...DOC_LAYERS.slice(i + 1),
				...(DOC_LAYERS_BELOW_PARSE.includes(layer) ? [DOC_FILE_LAYER] : []),
			],
		]),
	),
	[DOC_FILE_LAYER]: DOC_LAYERS.filter((layer) => layer !== "model"),
};

// The specifiers are relative, as for the controller fences above.
const docLayerFences = Object.entries(docLayerForbiddenImports)
	.filter(([, forbidden]) => forbidden.length > 0)
	.map(([layer, forbidden]) => ({
		files: [`packages/doc/src/${layer}/**`],
		ignores: ["**/__tests__/**", "**/__benchmarks__/**"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							// "**/<layer>" is the folder's own index ("../ops").
							group: [
								...forbidden.flatMap((up) => [`**/${up}`, `**/${up}/**`]),
								"!@jiscribe/**",
							],
							message: `doc/src/${layer} cannot import from these folders (types included); see "Directory structure" in packages/doc/README.md. Move what both sides need down to a folder both may import.`,
						},
					],
				},
			],
		},
	}));

/** The stages of layout/src/routing, which only routeEdgesAroundNodes joins. */
const LAYOUT_ROUTING_STAGES = ["search", "nudge", "labels"];

const LAYOUT_ROUTING_FORBIDDEN_IMPORTS = ["**/layered/**"];

/**
 * The layout package's two features share only shared/: routing never reaches into
 * layered/ or the other way round, and shared/ reaches into neither. Types count, so a
 * type two features need has to live in shared/ too. Inside routing/, no stage imports
 * another stage or the orchestration. A stage's list starts from routing/'s because
 * its block comes after routing/'s and replaces that block's options for the same rule.
 */
const LAYOUT_FOLDER_FORBIDDEN_IMPORTS = {
	shared: ["**/layered/**", "**/routing/**"],
	layered: ["**/routing/**"],
	routing: LAYOUT_ROUTING_FORBIDDEN_IMPORTS,
	...Object.fromEntries(
		LAYOUT_ROUTING_STAGES.map((stage) => [
			`routing/${stage}`,
			[
				...LAYOUT_ROUTING_FORBIDDEN_IMPORTS,
				...LAYOUT_ROUTING_STAGES.filter((other) => other !== stage).map(
					(other) => `**/${other}/**`,
				),
				"**/routeEdgesAroundNodes",
				"**/endCandidates",
			],
		]),
	),
};

// The specifiers are relative, as for the controller fences above.
const layoutFolderFences = Object.entries(LAYOUT_FOLDER_FORBIDDEN_IMPORTS).map(
	([folder, forbidden]) => ({
		files: [`packages/layout/src/${folder}/**`],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [...forbidden, "!@jiscribe/**"],
							message: `layout/src/${folder} cannot import this. Move what both sides need to where both may import it: shared/, or routing/ for its stages.`,
						},
					],
				},
			],
		},
	}),
);

/** The folders of the Doc<->State boundary, where double casts are banned. */
const DOC_STATE_BOUNDARY_FOLDERS = [
	"packages/canvas/src/states",
	"packages/doc/src/model",
	"packages/doc/src/rules",
	"packages/doc/src/validators",
	"packages/doc/src/definitions",
	"packages/doc/src/plugin",
	"packages/doc/src/registries",
	"packages/doc/src/parse",
];

/** Where a WeakMap may be made: the file of a cache, and a benchmark's own scaffolding. */
const WEAK_MAP_ALLOWED_FILES = [
	"**/readCached*.{ts,tsx}",
	"**/__benchmarks__/**",
];

const noDoubleCast = {
	selector:
		'TSAsExpression > TSAsExpression[typeAnnotation.type="TSUnknownKeyword"]',
	message:
		"Double casts (as unknown as) are not allowed. Use rebrand<T>() when all you need is to attach a brand (#207).",
};

const weakMapInReadCachedFileOnly = {
	selector: 'NewExpression[callee.name="WeakMap"]',
	message:
		"A WeakMap cache lives in a file of its own named after the function that reads it, readCached*.ts (CONTRIBUTING.md, Caches).",
};

export default tseslint.config(
	{
		ignores: [
			"**/dist",
			"**/node_modules",
			".dependency-graph",
			// Playwright output: the html reporter (CI) writes bundled JS into
			// playwright-report/, and test-results/ carries traces — both generated.
			"**/playwright-report",
			"**/test-results",
			// VSCode extension e2e tests: the bundled test files, and the VSCode
			// builds @vscode/test-electron downloads next to them.
			"apps/vscode-extension/out",
			"apps/vscode-extension/.vscode-test",
			// The desktop app's electron-vite output, and what is staged into it.
			"apps/desktop/out",
		],
	},
	{
		extends: [
			js.configs.recommended,
			...tseslint.configs.recommended,
			prettierConfig,
		],
		files: ["**/*.{js,jsx,mjs,cjs,ts,tsx}"],
		languageOptions: {
			ecmaVersion: 2023,
			globals: globals.browser,
			parserOptions: {
				ecmaFeatures: {
					jsx: true,
				},
				tsconfigRootDir,
			},
		},
		plugins: {
			react,
			"react-hooks": reactHooks,
			import: importPlugin,
		},
		settings: {
			react: {
				version: "detect",
			},
		},
		rules: {
			// React rules
			...react.configs.recommended.rules,
			...react.configs["jsx-runtime"].rules,
			"react/prop-types": "off",

			// React hooks rules
			...reactHooks.configs.recommended.rules,
			"react-hooks/set-state-in-effect": "off",
			"react-hooks/refs": "off",
			"react-hooks/immutability": "off",

			// Import rules
			"import/order": [
				"error",
				{
					groups: [
						"builtin",
						"external",
						"internal",
						["parent", "sibling"],
						"index",
					],
					"newlines-between": "always",
					alphabetize: {
						order: "asc",
						caseInsensitive: true,
					},
				},
			],
			"import/newline-after-import": "error",
			"import/no-duplicates": "error",
			"no-restricted-imports": ["error", { patterns: packageEntriesOnly }],

			// TypeScript rules
			"@typescript-eslint/no-unused-vars": [
				"error",
				{
					argsIgnorePattern: "^_",
					varsIgnorePattern: "^_",
				},
			],
			"@typescript-eslint/no-explicit-any": "error",
			"@typescript-eslint/consistent-type-imports": [
				"error",
				{
					prefer: "type-imports",
					disallowTypeAnnotations: true,
					fixStyle: "separate-type-imports",
				},
			],

			// General rules
			"prefer-const": "error",
			"no-var": "error",
			"object-shorthand": "error",
			"prefer-template": "error",
			curly: ["error", "all"],
			"no-nested-ternary": "error",
		},
	},
	{
		// Node.js build scripts (esbuild): they run in Node, not in a browser
		files: ["**/*.mjs", "**/*.cjs"],
		languageOptions: {
			globals: globals.node,
		},
	},
	{
		// e2e suites: a Playwright fixture's use() is mistaken for a React Hook. The
		// glob also covers the VSCode extension's e2e/, where the rule has nothing to match.
		files: ["**/e2e/**", "**/playwright*.config.ts"],
		rules: {
			"react-hooks/rules-of-hooks": "off",
		},
	},
	{
		// @jiscribe/doc is the headless (doc) layer in full. The package boundary is the
		// primary fence — canvas depends on doc and nothing carries the reverse edge —
		// and this block adds what a package boundary cannot say: no react / @emotion,
		// and no reaching back into the canvas through any of its entry points.
		files: ["packages/doc/src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: ["@jiscribe/*/src/*"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["react", "react/*", "react-dom", "react-dom/*"],
							message:
								"Do not pull in react / react-dom; it would break the headless (doc) layer.",
						},
						{
							group: ["@emotion/*"],
							message:
								"Do not pull in @emotion; it would break the headless (doc) layer.",
						},
						{
							group: ["@jiscribe/canvas", "@jiscribe/canvas/*"],
							message:
								"The headless (doc) layer cannot depend on the canvas — the dependency runs the other way. Anything needed from the canvas belongs on this side of the split.",
						},
					],
				},
			],
		},
	},
	...controllerLayerFences,
	...pageScreenFences,
	...docLayerFences,
	...layoutFolderFences,
	{
		// rendering/ is the pure drawing layer: components that draw what their Props hand
		// them and reach no controller, so a shape can be drawn by the export path and by
		// isolated tests with nothing wired up. What separates it from controllers/ui is purity,
		// not the kind of component — the menus, modals, icons and editors live under
		// controllers/ui precisely because they are not pure. export/ sits here for the same
		// reason: it turns what these components draw into PNG / SVG without a controller.
		// Types are allowed: a drawing component takes controller-owned types as Props.
		files: ["packages/canvas/src/rendering/**"],
		ignores: ["**/__tests__/**", "**/__benchmarks__/**"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: ["**/controllers/**"],
							allowTypeImports: true,
							message:
								"rendering is the pure drawing layer and cannot take a value from controllers. A component that needs state or a command belongs under controllers/ui.",
						},
					],
				},
			],
		},
	},
	// rendering/objects/connector/geometry/ is the connector geometry — endpoint
	// resolution, orthogonal routing and label placement. None of it draws, and it is
	// read by the drawing components and, just as much, by ui / gestures /
	// controllers-utils. It takes no value from outside its own folder other than
	// states/ and foundation/: a specifier that climbs out of geometry/ and does not
	// head for those two is rejected. Types are allowed: the resolvers take ObjectState
	// and the per-shape registries as parameters. The climb is one "../" deeper for
	// files in a subfolder, hence the two blocks.
	...[
		["packages/canvas/src/rendering/objects/connector/geometry/*", "\\.\\./"],
		[
			"packages/canvas/src/rendering/objects/connector/geometry/*/**",
			"\\.\\./\\.\\./",
		],
	].map(([files, climbOut]) => ({
		files: [files],
		ignores: ["**/__tests__/**", "**/__benchmarks__/**"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							regex: `^${climbOut}(?!(?:\\.\\./)*(?:states|foundation)/)`,
							allowTypeImports: true,
							message:
								"Connector geometry cannot take a value from outside its folder other than states/ and foundation/. Take what you need as a parameter (the registries already arrive that way).",
						},
					],
				},
			],
		},
	})),
	{
		// foundation/ is the base that knows no canvas component and no document: color
		// strings, the theme, the messages and hooks that know nothing of the canvas. It
		// depends on external packages only, types included, so every other folder can
		// build on it.
		files: ["packages/canvas/src/foundation/**"],
		rules: {
			"@typescript-eslint/no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"**/states/**",
								"**/rendering/**",
								"**/controllers/**",
								"**/bootstrap/**",
								"**/plugin/**",
								"**/index",
								"!@jiscribe/**",
							],
							message:
								"foundation knows no canvas component. Move what needs this import out of foundation.",
						},
						{
							// Only the engine packages that sit below the document and the canvas.
							group: [
								"@jiscribe/*",
								"@jiscribe/*/**",
								"!@jiscribe/geometry",
								"!@jiscribe/basic-validators",
								"!@jiscribe/utility-types",
							],
							message:
								"foundation knows no document and no canvas. Move what needs this import out of foundation.",
						},
					],
				},
			],
		},
	},
	{
		// The headless (doc / tools) entry points that are not the doc package itself: the
		// shipped set's headless half, whose whole point is that a Node host can take the
		// eight plugins without a rendering layer coming with them. They may name
		// @jiscribe/doc and @jiscribe/ai-tools-sdk, and nothing else that drags the UI in.
		files: [
			"packages/standard-shapes/src/doc.ts",
			"packages/standard-shapes/src/tools.ts",
		],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: ["@jiscribe/*/src/*"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["react", "react/*", "react-dom", "react-dom/*"],
							message:
								"Do not pull in react / react-dom; it would break the headless (doc) layer.",
						},
						{
							group: ["@emotion/*"],
							message:
								"Do not pull in @emotion; it would break the headless (doc) layer.",
						},
						{
							group: ["**/rendering/**", "**/controllers/**", "**/states/**"],
							message:
								"The headless (doc) layer cannot depend on the rendering / control / state layers.",
						},
						docCuratedEntriesOnly,
					],
				},
			],
		},
	},
	{
		// @jiscribe/ai-tools-sdk is headless in full: the contract runs wherever the
		// document is applied, a Node MCP server included. It sits under the canvas and
		// beside the doc model, so it names @jiscribe/doc and nothing that drags the UI in.
		files: ["packages/ai-tools-sdk/src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: ["@jiscribe/*/src/*"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["react", "react/*", "react-dom", "react-dom/*"],
							message:
								"Do not pull in react / react-dom; it would break the headless (doc) layer.",
						},
						{
							group: ["@emotion/*"],
							message:
								"Do not pull in @emotion; it would break the headless (doc) layer.",
						},
						{
							group: ["@jiscribe/canvas", "@jiscribe/canvas/*"],
							message:
								"The headless (doc) layer cannot depend on the canvas. Take types from @jiscribe/doc.",
						},
						docCuratedEntriesOnly,
					],
				},
			],
		},
	},
	{
		// A WeakMap is only ever a cache here, and a cache is found by the name of its file
		// (CONTRIBUTING.md, "Caches"). The rule cannot see a cache kept in a plain Map, which
		// looks like any other.
		files: ["{packages,plugins,apps}/*/src/**/*.{ts,tsx}"],
		ignores: ["**/__tests__/**", ...WEAK_MAP_ALLOWED_FILES],
		rules: {
			"no-restricted-syntax": ["error", weakMapInReadCachedFileOnly],
		},
	},
	{
		// The canvas Doc<->State boundary: double casts (as unknown as) are banned (#207).
		// Brand crossings are collected in states/objects/utils/rebrand.ts, which keeps
		// field type checking intact. Only the two files listed in ignores are exempt:
		// the features-generic mapper bodies are beyond what TypeScript can check in
		// principle (conditional types are not reduced while the type argument is
		// unresolved), which each file states in its JSDoc.
		// When adding an exemption, write down on the spot why it cannot be checked.
		files: DOC_STATE_BOUNDARY_FOLDERS.map((folder) => `${folder}/**`),
		ignores: [
			"**/__tests__/**",
			"packages/canvas/src/states/objects/base/FrameMapper.ts",
			"packages/canvas/src/states/objects/base/PolyMapper.ts",
		],
		rules: {
			"no-restricted-syntax": [
				"error",
				noDoubleCast,
				weakMapInReadCachedFileOnly,
			],
		},
	},
	{
		// The files of that boundary a WeakMap is allowed in. A later no-restricted-syntax
		// replaces an earlier one whole, so the double-cast half is stated again.
		files: DOC_STATE_BOUNDARY_FOLDERS.flatMap((folder) =>
			WEAK_MAP_ALLOWED_FILES.map((pattern) => `${folder}/${pattern}`),
		),
		ignores: ["**/__tests__/**"],
		rules: {
			"no-restricted-syntax": ["error", noDoubleCast],
		},
	},
	{
		// canvas-sdk is a pseudo-external consumer of canvas
		// (packages/canvas/docs/13-authoring-plugins.md): like a plugin, it only sees
		// the public canvas entry points.
		files: ["packages/canvas-sdk/src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					patterns: [
						{
							group: [
								"@jiscribe/canvas/**",
								// The ./testing/* entries are re-exported as @jiscribe/canvas-sdk/testing/*,
								// which is the surface a plugin author writes an e2e suite against.
								"!@jiscribe/canvas/testing",
								"!@jiscribe/canvas/testing/harness",
								"!@jiscribe/canvas/testing/playwright-config",
								"!@jiscribe/canvas/testing/vite-config",
								"**/canvas/src/**",
							],
							message:
								"The internals of canvas are out of reach. Only @jiscribe/canvas and ./testing/* are available; the headless half is @jiscribe/doc.",
						},
						{
							group: ["@jiscribe/*/src/*"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						docCuratedEntriesOnly,
					],
				},
			],
		},
	},
	{
		// The canvas-sdk headless (doc / tools) layer: ban the canvas UI entry point,
		// react / @emotion, and reach into this package's own presentation layer.
		files: [
			"packages/canvas-sdk/src/doc.ts",
			"packages/canvas-sdk/src/tools.ts",
			"packages/canvas-sdk/src/schema/**",
		],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "@jiscribe/canvas",
							message:
								"This would break the headless (doc) layer. Take types and values from @jiscribe/doc.",
						},
					],
					patterns: [
						{
							group: ["@jiscribe/*/src/*", "**/canvas/src/**"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["react", "react/*", "react-dom", "react-dom/*"],
							message:
								"Do not pull in react / react-dom; it would break the headless (doc) layer.",
						},
						{
							group: ["@emotion/*"],
							message:
								"Do not pull in @emotion; it would break the headless (doc) layer.",
						},
						{
							group: ["**/presentation/**"],
							message:
								"The headless (doc) layer cannot depend on the presentation layer.",
						},
						docCuratedEntriesOnly,
					],
				},
			],
		},
	},
	{
		// doc-tools and the CLI on top of it run in Node: they must not pull in react
		// / @emotion or the canvas UI entry points, or the CLI stops being something
		// that can run without a browser. @jiscribe/doc is their whole contact with the
		// document layer, and the plugins' /doc entries with the shape set.
		files: ["packages/doc-tools/src/**", "apps/cli/src/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "@jiscribe/canvas",
							message:
								"This would pull the React canvas into a Node tool. Take types and values from @jiscribe/doc.",
						},
					],
					patterns: [
						{
							group: ["@jiscribe/*/src/*", "**/canvas/src/**"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["react", "react/*", "react-dom", "react-dom/*"],
							message: "Do not pull in react / react-dom; this is a Node tool.",
						},
						{
							group: ["@emotion/*"],
							message: "Do not pull in @emotion; this is a Node tool.",
						},
						docCuratedEntriesOnly,
					],
				},
			],
		},
	},
	{
		// Node programs, not browser ones: process / console are theirs to use.
		files: [
			"packages/doc-tools/src/**",
			"apps/cli/src/**",
			"apps/desktop/src/**",
		],
		languageOptions: {
			globals: globals.node,
		},
	},
	{
		// Plugins do not look at the canvas, the document layer or the AI tool contract
		// directly: the shape-authoring kit (@jiscribe/canvas-sdk) is their only contact
		// with them, its /doc with @jiscribe/doc and its ./tools with
		// @jiscribe/ai-tools-sdk. The subpaths of the two packages are shut with them,
		// and a plugin's e2e suite is held to the same line as its source.
		files: ["plugins/*/src/**", "plugins/*/e2e/**"],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "@jiscribe/canvas",
							message: "Use @jiscribe/canvas-sdk instead.",
						},
						{
							name: "@jiscribe/doc",
							message: "Use @jiscribe/canvas-sdk/doc instead.",
						},
						{
							name: "@jiscribe/ai-tools-sdk",
							message: "Use @jiscribe/canvas-sdk/tools instead.",
						},
					],
					patterns: [
						{
							group: ["@jiscribe/*/src/*"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["@jiscribe/canvas/**"],
							message: "Use @jiscribe/canvas-sdk instead.",
						},
						{
							group: ["@jiscribe/doc/**"],
							message: "Use @jiscribe/canvas-sdk/doc instead.",
						},
					],
				},
			],
		},
	},
	{
		// The plugin headless (schema / doc / tools) layer: ban the canvas / canvas-sdk UI
		// entry points, react / @emotion, and relative reach into this package's own UI
		// layer; only @jiscribe/canvas-sdk/doc (/tools) is allowed. This block's paths
		// replace the ones above rather than adding to them, so it states the canvas and
		// doc bans again.
		files: [
			"plugins/*/src/schema/**",
			"plugins/*/src/doc.ts",
			"plugins/*/src/tools.ts",
			"plugins/*/src/tools/**",
		],
		rules: {
			"no-restricted-imports": [
				"error",
				{
					paths: [
						{
							name: "@jiscribe/canvas",
							message:
								"This would break the headless (doc) layer. Use @jiscribe/canvas-sdk/doc.",
						},
						{
							name: "@jiscribe/doc",
							message: "Use @jiscribe/canvas-sdk/doc instead.",
						},
						{
							name: "@jiscribe/ai-tools-sdk",
							message: "Use @jiscribe/canvas-sdk/tools instead.",
						},
						{
							name: "@jiscribe/canvas-sdk",
							message:
								"This would break the headless (doc) layer. Use @jiscribe/canvas-sdk/doc.",
						},
					],
					patterns: [
						{
							group: ["@jiscribe/*/src/*"],
							message:
								"Import through the package root. Reaching into src/ is not allowed.",
						},
						{
							group: ["@jiscribe/canvas/**"],
							message:
								"This would break the headless (doc) layer. Use @jiscribe/canvas-sdk/doc.",
						},
						{
							group: ["@jiscribe/doc/**"],
							message: "Use @jiscribe/canvas-sdk/doc instead.",
						},
						{
							group: ["react", "react/*", "react-dom", "react-dom/*"],
							message:
								"Do not pull in react / react-dom; it would break the headless (doc) layer.",
						},
						{
							group: ["@emotion/*"],
							message:
								"Do not pull in @emotion; it would break the headless (doc) layer.",
						},
						{
							group: [
								"**/presentation/**",
								"**/state/**",
								"**/stencil/**",
								"**/controls/**",
								"**/menu/**",
								"**/propertyPanel/**",
							],
							message:
								"The headless (doc) layer cannot depend on the presentation / state / stencil / controls / menu / propertyPanel layers.",
						},
						{
							// An icon set's drawings are megabytes of a vendor's work; the headless
							// side reads the catalog of names alone.
							group: ["**/drawing/**"],
							message:
								"The headless (doc) layer cannot load an icon set's drawings. Read the generated catalog instead.",
						},
						docCuratedEntriesOnly,
					],
				},
			],
		},
	},
);

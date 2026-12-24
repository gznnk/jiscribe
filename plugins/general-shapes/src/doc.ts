// Headless (UI-independent) entry point. It mirrors the canvas package's own ./doc: an
// entry point for consumers that want to take part in parse-time validation without going
// through definition.ts (which pulls in React components) — the MCP server, the Node-side
// diagnostics of the VSCode extension, and the like. It imports only ./schema/** and
// @jiscribe/doc / @jiscribe/canvas-sdk/doc, and never pulls in
// presentation / state / stencil.
import { createFrameObjectDoc } from "@jiscribe/canvas-sdk/doc";
import type {
	CanvasDocPlugin,
	ObjectDocDefinition,
} from "@jiscribe/canvas-sdk/doc";

import { ACTOR_DOC_DEFAULTS, ActorFeatures } from "./schema/actor/ActorDoc";
import { BOT_DOC_DEFAULTS, BotFeatures } from "./schema/bot/BotDoc";
import { botOutline } from "./schema/bot/botOutline";
import {
	BROWSER_WINDOW_DOC_DEFAULTS,
	BrowserWindowFeatures,
} from "./schema/browserWindow/BrowserWindowDoc";
import { browserWindowOutline } from "./schema/browserWindow/browserWindowOutline";
import { CLOCK_DOC_DEFAULTS, ClockFeatures } from "./schema/clock/ClockDoc";
import { clockOutline } from "./schema/clock/clockOutline";
import { CLOUD_DOC_DEFAULTS, CloudFeatures } from "./schema/cloud/CloudDoc";
import { cloudOutline } from "./schema/cloud/cloudOutline";
import {
	ENVELOPE_DOC_DEFAULTS,
	EnvelopeFeatures,
} from "./schema/envelope/EnvelopeDoc";
import { envelopeOutline } from "./schema/envelope/envelopeOutline";
import { FILE_DOC_DEFAULTS, FileFeatures } from "./schema/file/FileDoc";
import { fileOutline } from "./schema/file/fileOutline";
import { FOLDER_DOC_DEFAULTS, FolderFeatures } from "./schema/folder/FolderDoc";
import { folderOutline } from "./schema/folder/folderOutline";
import { GEAR_DOC_DEFAULTS, GearFeatures } from "./schema/gear/GearDoc";
import { gearOutline } from "./schema/gear/gearOutline";
import { LAPTOP_DOC_DEFAULTS, LaptopFeatures } from "./schema/laptop/LaptopDoc";
import { laptopOutline } from "./schema/laptop/laptopOutline";
import {
	LIGHTNING_DOC_DEFAULTS,
	LightningFeatures,
} from "./schema/lightning/LightningDoc";
import { lightningOutline } from "./schema/lightning/lightningOutline";
import { LOCK_DOC_DEFAULTS, LockFeatures } from "./schema/lock/LockDoc";
import { lockOutline } from "./schema/lock/lockOutline";
import {
	PACKAGE_DOC_DEFAULTS,
	PackageFeatures,
} from "./schema/package/PackageDoc";
import { packageOutline } from "./schema/package/packageOutline";
import { QUEUE_DOC_DEFAULTS, QueueFeatures } from "./schema/queue/QueueDoc";
import { queueOutline } from "./schema/queue/queueOutline";
import { SERVER_DOC_DEFAULTS, ServerFeatures } from "./schema/server/ServerDoc";
import { serverOutline } from "./schema/server/serverOutline";
import { SHIELD_DOC_DEFAULTS, ShieldFeatures } from "./schema/shield/ShieldDoc";
import { shieldOutline } from "./schema/shield/shieldOutline";
import {
	SMARTPHONE_DOC_DEFAULTS,
	SmartphoneFeatures,
} from "./schema/smartphone/SmartphoneDoc";
import { smartphoneOutline } from "./schema/smartphone/smartphoneOutline";
import {
	TERMINAL_WINDOW_DOC_DEFAULTS,
	TerminalWindowFeatures,
} from "./schema/terminalWindow/TerminalWindowDoc";
import { terminalWindowOutline } from "./schema/terminalWindow/terminalWindowOutline";
import {
	calcCloudTextRegion,
	calcFileTextRegion,
	calcFolderTextRegion,
	calcLaptopTextRegion,
	calcShieldTextRegion,
	calcSmartphoneTextRegion,
	calcWindowTextRegion,
} from "./schema/textRegions";

/**
 * Every shape here shares the rect geometry (x/y/width/height) of RectDoc and
 * only swaps the rendering, so the sentence saying so is factored out of the 18
 * descriptions rather than repeated in each.
 */
const RECT_GEOMETRY_NOTE =
	"Uses the same rect-based geometry (x/y/width/height) as RectDoc; only the rendering differs.";

/** Suffix for the shapes whose drawing takes the whole box and whose text becomes a caption. */
const BELOW_LABEL_NOTE =
	"Text is drawn as a label below the box, auto-sized to the text itself, so the box may be kept small without making the text unreadable.";

export const actorDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: ActorFeatures,
	defaults: ACTOR_DOC_DEFAULTS,
	description: `Actor (stick figure) shape, typically used for users/roles in use-case diagrams or stakeholders in business diagrams. ${RECT_GEOMETRY_NOTE} The stick figure fills the whole box. "fill" paints the head circle only — the limbs are strokes and take no fill. ${BELOW_LABEL_NOTE} A portrait aspect ratio (e.g. 80x100) looks best. Prefer "bot" for an AI agent or an automated bot rather than a person.`,
	summary: "user, role, stakeholder",
});

/**
 * The antenna encloses nothing, so `outline` traces the head with a post standing
 * on it in place of the antenna (botOutline).
 */
export const botDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: BotFeatures,
	defaults: BOT_DOC_DEFAULTS,
	outline: botOutline,
	description: `Robot head shape (a rounded head with an antenna and two eyes), typically used for AI agents, LLMs and automation bots. ${RECT_GEOMETRY_NOTE} The head spans the full width, with the antenna standing above it. "fill" paints the head only — the antenna and the eyes are strokes and take no fill. ${BELOW_LABEL_NOTE} A square aspect ratio (e.g. 100x100) looks best. Prefer "actor" for a person or a human role.`,
	summary: "AI agent, LLM, automation bot",
});

/**
 * `outline` is what attaches a connector's center anchor to the bumpy silhouette
 * instead of the bounding box (cloudOutline).
 */
export const cloudDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: CloudFeatures,
	defaults: CLOUD_DOC_DEFAULTS,
	outline: cloudOutline,
	textRegion: calcCloudTextRegion,
	description:
		"Cloud shape, typically used for external systems/networks in architecture diagrams or fuzzy concepts in brainstorming. Uses the same rect-based geometry (x/y/width/height) as RectDoc; only the rendering is a cloud. Text is laid out in a reduced central region inside the bumps, so give it generous width/height for longer text.",
	summary: "external system, fuzzy concept",
});

/** `outline` rounds the rack's corners. */
export const serverDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: ServerFeatures,
	defaults: SERVER_DOC_DEFAULTS,
	outline: serverOutline,
	description: `Server rack shape (a box divided into stacked units, each with a status light), typically used for hosts, nodes and long-running processes in architecture diagrams. ${RECT_GEOMETRY_NOTE} ${BELOW_LABEL_NOTE} A portrait aspect ratio (e.g. 90x110) looks best. Prefer "package" for something that is deployed rather than something that runs.`,
	summary: "host, node, running process",
});

export const browserWindowDocDefinition: ObjectDocDefinition =
	createFrameObjectDoc({
		features: BrowserWindowFeatures,
		defaults: BROWSER_WINDOW_DOC_DEFAULTS,
		outline: browserWindowOutline,
		textRegion: calcWindowTextRegion,
		description: `Browser window shape (a frame with a title bar carrying three window buttons): the symbol that stands for a web UI, e.g. to show which screen calls which service. Its title bar and buttons are fractions of the box, so it reads at around its default size and turns into a giant bar with giant buttons when blown up — it is a node to point at, not a frame to lay a screen out inside. For a screen mockup, draw the regions with rect (or container for a titled one). ${RECT_GEOMETRY_NOTE} Text is laid out in the content area below the title bar, so a landscape aspect ratio (e.g. 160x110) suits it.`,
		summary: "web UI node (a symbol, not a frame to lay a screen out in)",
	});

export const terminalWindowDocDefinition: ObjectDocDefinition =
	createFrameObjectDoc({
		features: TerminalWindowFeatures,
		defaults: TERMINAL_WINDOW_DOC_DEFAULTS,
		outline: terminalWindowOutline,
		textRegion: calcWindowTextRegion,
		description: `Terminal window shape (the same frame as browserWindow, with a shell prompt in the title bar instead of the window buttons), typically used for CLIs, shell sessions and scripts. ${RECT_GEOMETRY_NOTE} Text is laid out in the content area below the title bar, so a landscape aspect ratio (e.g. 160x110) suits it.`,
		summary: "CLI, shell session",
	});

/** `outline` puts a connector's center anchor on the tab's slanted edge. */
export const folderDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: FolderFeatures,
	defaults: FOLDER_DOC_DEFAULTS,
	outline: folderOutline,
	textRegion: calcFolderTextRegion,
	description: `Folder shape (a tab on the top-left corner), typically used for directories and for grouping. ${RECT_GEOMETRY_NOTE} Text is laid out below the tab. For a frame that other objects are placed inside, use a container shape instead — this one is a plain icon and does not hold children.`,
	summary: "directory, grouping",
});

/** `outline` puts a connector's center anchor on the folded corner's diagonal. */
export const fileDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: FileFeatures,
	defaults: FILE_DOC_DEFAULTS,
	outline: fileOutline,
	textRegion: calcFileTextRegion,
	description: `File shape (a folded top-right corner), typically used for source files and configuration. ${RECT_GEOMETRY_NOTE} Text is laid out below the fold, so a portrait aspect ratio (e.g. 100x120) looks best. Distinct from the flowchart "document" (wavy bottom edge, a flowchart step) and "card" (clipped top-left corner), and from "note", which folds the same corner but is a comment box about the diagram rather than a thing the diagram is about.`,
	summary: "source file, configuration",
});

/**
 * The hexagon leaves every corner of the bounding box empty, so `outline` is
 * what keeps a connector from stopping in mid-air.
 */
export const packageDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: PackageFeatures,
	defaults: PACKAGE_DOC_DEFAULTS,
	outline: packageOutline,
	description: `Isometric box shape, typically used for libraries, build artifacts and deployment units. ${RECT_GEOMETRY_NOTE} ${BELOW_LABEL_NOTE} The hexagon is a cube in isometric projection, so it reads as a cube only when the box is slightly taller than wide (e.g. 95x110); a square box widens it. Prefer "server" for something that runs rather than something that is deployed.`,
	summary: "library, artifact, deployment unit",
});

export const envelopeDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: EnvelopeFeatures,
	defaults: ENVELOPE_DOC_DEFAULTS,
	outline: envelopeOutline,
	description: `Closed envelope shape, typically used for a single message or event. ${RECT_GEOMETRY_NOTE} ${BELOW_LABEL_NOTE} A landscape aspect ratio (e.g. 120x84) looks best. Prefer "queue" for the buffer messages sit in rather than for one message, and "lightning" for the event or trigger that sets work off rather than the message it carries.`,
	summary: "message, event",
});

export const queueDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: QueueFeatures,
	defaults: QUEUE_DOC_DEFAULTS,
	outline: queueOutline,
	description: `Queue shape (a row of cells), typically used for job queues, message queues and topics. ${RECT_GEOMETRY_NOTE} ${BELOW_LABEL_NOTE} It carries no direction mark, so which end is the head is whatever the connectors say. A wide, short aspect ratio (e.g. 160x70) looks best.`,
	summary: "job queue, message queue",
});

/**
 * `outline` follows the teeth: the gear never reaches a corner of its box, so the
 * bounding box overshoots it by more than 40% on the diagonals (gearOutline).
 */
export const gearDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: GearFeatures,
	defaults: GEAR_DOC_DEFAULTS,
	outline: gearOutline,
	description: `Gear shape, typically used for services, batch jobs and daemons — work that runs on its own rather than being called through a UI. ${RECT_GEOMETRY_NOTE} ${BELOW_LABEL_NOTE} A square aspect ratio (e.g. 100x100) looks best; a stretched box gives a stretched gear.`,
	summary: "service, batch job, daemon",
});

/**
 * `outline` follows the face: a round drawing never reaches a corner of its box
 * (clockOutline).
 */
export const clockDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: ClockFeatures,
	defaults: CLOCK_DOC_DEFAULTS,
	outline: clockOutline,
	description: `Clock shape (a round face with hour and minute hands), typically used for schedulers, cron jobs, periodic runs, timers and timeouts. ${RECT_GEOMETRY_NOTE} The face fills the whole box. "fill" paints the face only — the hands and the quarter marks are strokes and take no fill. ${BELOW_LABEL_NOTE} A square aspect ratio (e.g. 100x100) looks best. Distinct from the flowchart "delay", a notation shape for a waiting step in a flow: a clock is the thing that keeps the time.`,
	summary: "scheduler, cron, timer, timeout",
});

/**
 * The bolt touches each box edge at a single point, so `outline` is what keeps a
 * connector from stopping in mid-air (lightningOutline).
 */
export const lightningDocDefinition: ObjectDocDefinition = createFrameObjectDoc(
	{
		features: LightningFeatures,
		defaults: LIGHTNING_DOC_DEFAULTS,
		outline: lightningOutline,
		description: `Lightning bolt shape, typically used for events, triggers and webhooks — something that happens and sets work off. ${RECT_GEOMETRY_NOTE} "fill" paints the bolt. ${BELOW_LABEL_NOTE} A portrait aspect ratio (e.g. 70x100) looks best. Prefer "envelope" for a single message as a thing that is sent, and "queue" for the buffer messages sit in.`,
		summary: "event, trigger, webhook",
	},
);

/**
 * The shackle encloses nothing, so there is no silhouette to copy; `outline`
 * traces the visible envelope instead — the body block with the arch on it
 * (lockOutline).
 */
export const lockDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: LockFeatures,
	defaults: LOCK_DOC_DEFAULTS,
	outline: lockOutline,
	description: `Padlock shape, typically used for authentication steps and protected resources. ${RECT_GEOMETRY_NOTE} ${BELOW_LABEL_NOTE} A portrait aspect ratio (e.g. 80x100) looks best. Prefer "shield" for a boundary that other things sit behind.`,
	summary: "authentication, protected resource",
});

/** `outline` follows the taper, which leaves the bottom corners of the box empty. */
export const shieldDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: ShieldFeatures,
	defaults: SHIELD_DOC_DEFAULTS,
	outline: shieldOutline,
	textRegion: calcShieldTextRegion,
	description: `Shield shape, typically used for security boundaries and trust zones. ${RECT_GEOMETRY_NOTE} Text is laid out in the upper 70% of the box, clear of the tip the lower part tapers to, and about three quarters of its width — keep it short, or make the shape larger. Prefer "lock" for a single protected resource.`,
	summary: "security boundary, trust zone",
});

export const smartphoneDocDefinition: ObjectDocDefinition =
	createFrameObjectDoc({
		features: SmartphoneFeatures,
		defaults: SMARTPHONE_DOC_DEFAULTS,
		outline: smartphoneOutline,
		textRegion: calcSmartphoneTextRegion,
		description: `Smartphone shape, typically used for mobile clients. ${RECT_GEOMETRY_NOTE} Text is laid out on the screen, which is narrow — keep it to a word or two, or widen the box. A portrait aspect ratio (e.g. 70x120) looks best.`,
		summary: "mobile client",
	});

/**
 * The drawing is two pieces, but their union is one closed polygon and only the
 * base spans the full width, so `outline` is what keeps a connector off the empty
 * top corners (laptopOutline).
 */
export const laptopDocDefinition: ObjectDocDefinition = createFrameObjectDoc({
	features: LaptopFeatures,
	defaults: LAPTOP_DOC_DEFAULTS,
	outline: laptopOutline,
	textRegion: calcLaptopTextRegion,
	description: `Laptop shape (screen over a splayed base), typically used for desktop and web clients. ${RECT_GEOMETRY_NOTE} Text is laid out on the screen, so the base band at the bottom of the box stays clear. A landscape aspect ratio (e.g. 140x100) looks best.`,
	summary: "desktop client, web client",
});

/**
 * Headless `CanvasDocPlugin` for the general shapes: the doc-layer view of
 * `generalPlugin`, teaching `createCanvasParser` the types without loading any
 * React / presentation code (packages/canvas/docs/12-plugin-architecture.md).
 */
export const generalDocPlugin: CanvasDocPlugin = {
	id: "general-shapes",
	objects: {
		actor: actorDocDefinition,
		bot: botDocDefinition,
		browserWindow: browserWindowDocDefinition,
		clock: clockDocDefinition,
		cloud: cloudDocDefinition,
		envelope: envelopeDocDefinition,
		file: fileDocDefinition,
		folder: folderDocDefinition,
		gear: gearDocDefinition,
		laptop: laptopDocDefinition,
		lightning: lightningDocDefinition,
		lock: lockDocDefinition,
		package: packageDocDefinition,
		queue: queueDocDefinition,
		server: serverDocDefinition,
		shield: shieldDocDefinition,
		smartphone: smartphoneDocDefinition,
		terminalWindow: terminalWindowDocDefinition,
	},
};

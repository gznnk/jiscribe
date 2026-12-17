import type { ObjectTypeDefinition } from "@jiscribe/canvas-sdk";
import {
	createFrameObjectDefinition,
	createTypeStencils,
} from "@jiscribe/canvas-sdk";

import {
	actorDocDefinition,
	botDocDefinition,
	browserWindowDocDefinition,
	clockDocDefinition,
	cloudDocDefinition,
	envelopeDocDefinition,
	fileDocDefinition,
	folderDocDefinition,
	gearDocDefinition,
	laptopDocDefinition,
	lightningDocDefinition,
	lockDocDefinition,
	packageDocDefinition,
	queueDocDefinition,
	serverDocDefinition,
	shieldDocDefinition,
	smartphoneDocDefinition,
	terminalWindowDocDefinition,
} from "./doc";
import { Actor } from "./presentation/Actor";
import { Bot } from "./presentation/Bot";
import { BrowserWindow } from "./presentation/BrowserWindow";
import { Clock } from "./presentation/Clock";
import { Cloud } from "./presentation/Cloud";
import { Envelope } from "./presentation/Envelope";
import { File } from "./presentation/File";
import { Folder } from "./presentation/Folder";
import { Gear } from "./presentation/Gear";
import { Laptop } from "./presentation/Laptop";
import { Lightning } from "./presentation/Lightning";
import { Lock } from "./presentation/Lock";
import { Package } from "./presentation/Package";
import { Queue } from "./presentation/Queue";
import { Server } from "./presentation/Server";
import { Shield } from "./presentation/Shield";
import { Smartphone } from "./presentation/Smartphone";
import { TerminalWindow } from "./presentation/TerminalWindow";
import type { ActorDoc } from "./schema/actor/ActorDoc";
import type { BotDoc } from "./schema/bot/BotDoc";
import type { BrowserWindowDoc } from "./schema/browserWindow/BrowserWindowDoc";
import type { ClockDoc } from "./schema/clock/ClockDoc";
import type { CloudDoc } from "./schema/cloud/CloudDoc";
import type { EnvelopeDoc } from "./schema/envelope/EnvelopeDoc";
import type { FileDoc } from "./schema/file/FileDoc";
import type { FolderDoc } from "./schema/folder/FolderDoc";
import type { GearDoc } from "./schema/gear/GearDoc";
import type { LaptopDoc } from "./schema/laptop/LaptopDoc";
import type { LightningDoc } from "./schema/lightning/LightningDoc";
import type { LockDoc } from "./schema/lock/LockDoc";
import type { PackageDoc } from "./schema/package/PackageDoc";
import type { QueueDoc } from "./schema/queue/QueueDoc";
import type { ServerDoc } from "./schema/server/ServerDoc";
import type { ShieldDoc } from "./schema/shield/ShieldDoc";
import type { SmartphoneDoc } from "./schema/smartphone/SmartphoneDoc";
import type { TerminalWindowDoc } from "./schema/terminalWindow/TerminalWindowDoc";
import {
	calcCloudTextRegion,
	calcFileTextRegion,
	calcFolderTextRegion,
	calcLaptopTextRegion,
	calcShieldTextRegion,
	calcSmartphoneTextRegion,
	calcWindowTextRegion,
} from "./schema/textRegions";
import type { ActorState } from "./state/actor/ActorState";
import type { BotState } from "./state/bot/BotState";
import type { BrowserWindowState } from "./state/browserWindow/BrowserWindowState";
import type { ClockState } from "./state/clock/ClockState";
import type { CloudState } from "./state/cloud/CloudState";
import type { EnvelopeState } from "./state/envelope/EnvelopeState";
import type { FileState } from "./state/file/FileState";
import type { FolderState } from "./state/folder/FolderState";
import type { GearState } from "./state/gear/GearState";
import type { LaptopState } from "./state/laptop/LaptopState";
import type { LightningState } from "./state/lightning/LightningState";
import type { LockState } from "./state/lock/LockState";
import type { PackageState } from "./state/package/PackageState";
import type { QueueState } from "./state/queue/QueueState";
import type { ServerState } from "./state/server/ServerState";
import type { ShieldState } from "./state/shield/ShieldState";
import type { SmartphoneState } from "./state/smartphone/SmartphoneState";
import type { TerminalWindowState } from "./state/terminalWindow/TerminalWindowState";
import { ActorIcon } from "./stencil/ActorIcon";
import { BotIcon } from "./stencil/BotIcon";
import { BrowserWindowIcon } from "./stencil/BrowserWindowIcon";
import { ClockIcon } from "./stencil/ClockIcon";
import { CloudIcon } from "./stencil/CloudIcon";
import { EnvelopeIcon } from "./stencil/EnvelopeIcon";
import { FileIcon } from "./stencil/FileIcon";
import { FolderIcon } from "./stencil/FolderIcon";
import { GearIcon } from "./stencil/GearIcon";
import { LaptopIcon } from "./stencil/LaptopIcon";
import { LightningIcon } from "./stencil/LightningIcon";
import { LockIcon } from "./stencil/LockIcon";
import { PackageIcon } from "./stencil/PackageIcon";
import { QueueIcon } from "./stencil/QueueIcon";
import { ServerIcon } from "./stencil/ServerIcon";
import { ShieldIcon } from "./stencil/ShieldIcon";
import { SmartphoneIcon } from "./stencil/SmartphoneIcon";
import { TerminalWindowIcon } from "./stencil/TerminalWindowIcon";

/**
 * The label hangs below the box (`features.text: "label"`, which the core
 * places). `menu` stays undeclared, so it is derived from the features as before
 * the move.
 */
export const actorDefinition: ObjectTypeDefinition<ActorDoc, ActorState> =
	createFrameObjectDefinition<ActorDoc, ActorState>({
		doc: actorDocDefinition,
		component: Actor,
		stencils: createTypeStencils({
			objectType: "actor",
			label: { en: "Actor", ja: "アクター" },
			icon: ActorIcon,
		}),
	});

/** The head fills the box's width, so the label hangs below it. */
export const botDefinition: ObjectTypeDefinition<BotDoc, BotState> =
	createFrameObjectDefinition<BotDoc, BotState>({
		doc: botDocDefinition,
		component: Bot,
		stencils: createTypeStencils({
			objectType: "bot",
			label: { en: "Bot", ja: "ボット" },
			icon: BotIcon,
		}),
	});

/** `menu` stays undeclared, so it is derived from the features as before the move. */
export const cloudDefinition: ObjectTypeDefinition<CloudDoc, CloudState> =
	createFrameObjectDefinition<CloudDoc, CloudState>({
		doc: cloudDocDefinition,
		component: Cloud,
		textRegion: calcCloudTextRegion,
		stencils: createTypeStencils({
			objectType: "cloud",
			label: { en: "Cloud", ja: "雲" },
			icon: CloudIcon,
		}),
	});

/** Rack units fill the box, so the label hangs below it. */
export const serverDefinition: ObjectTypeDefinition<ServerDoc, ServerState> =
	createFrameObjectDefinition<ServerDoc, ServerState>({
		doc: serverDocDefinition,
		component: Server,
		stencils: createTypeStencils({
			objectType: "server",
			label: { en: "Server", ja: "サーバー" },
			icon: ServerIcon,
		}),
	});

/** Text goes in the content area under the title bar (calcWindowTextRegion). */
export const browserWindowDefinition: ObjectTypeDefinition<
	BrowserWindowDoc,
	BrowserWindowState
> = createFrameObjectDefinition<BrowserWindowDoc, BrowserWindowState>({
	doc: browserWindowDocDefinition,
	component: BrowserWindow,
	textRegion: calcWindowTextRegion,
	stencils: createTypeStencils({
		objectType: "browserWindow",
		label: { en: "Browser window", ja: "ブラウザ画面" },
		icon: BrowserWindowIcon,
	}),
});

/** Shares the browser's frame and therefore its text region. */
export const terminalWindowDefinition: ObjectTypeDefinition<
	TerminalWindowDoc,
	TerminalWindowState
> = createFrameObjectDefinition<TerminalWindowDoc, TerminalWindowState>({
	doc: terminalWindowDocDefinition,
	component: TerminalWindow,
	textRegion: calcWindowTextRegion,
	stencils: createTypeStencils({
		objectType: "terminalWindow",
		label: { en: "Terminal", ja: "端末" },
		icon: TerminalWindowIcon,
	}),
});

/**
 * `textRegion` places the text in the body below the tab, so a first line
 * cannot run into the notch the tab leaves on the top-right.
 */
export const folderDefinition: ObjectTypeDefinition<FolderDoc, FolderState> =
	createFrameObjectDefinition<FolderDoc, FolderState>({
		doc: folderDocDefinition,
		component: Folder,
		textRegion: calcFolderTextRegion,
		stencils: createTypeStencils({
			objectType: "folder",
			label: { en: "Folder", ja: "フォルダ" },
			icon: FolderIcon,
		}),
	});

export const fileDefinition: ObjectTypeDefinition<FileDoc, FileState> =
	createFrameObjectDefinition<FileDoc, FileState>({
		doc: fileDocDefinition,
		component: File,
		textRegion: calcFileTextRegion,
		stencils: createTypeStencils({
			objectType: "file",
			label: { en: "File", ja: "ファイル" },
			icon: FileIcon,
		}),
	});

export const packageDefinition: ObjectTypeDefinition<PackageDoc, PackageState> =
	createFrameObjectDefinition<PackageDoc, PackageState>({
		doc: packageDocDefinition,
		component: Package,
		stencils: createTypeStencils({
			objectType: "package",
			label: { en: "Package", ja: "パッケージ" },
			icon: PackageIcon,
		}),
	});

/** The flap crosses the whole body, so the label hangs below the box. */
export const envelopeDefinition: ObjectTypeDefinition<
	EnvelopeDoc,
	EnvelopeState
> = createFrameObjectDefinition<EnvelopeDoc, EnvelopeState>({
	doc: envelopeDocDefinition,
	component: Envelope,
	stencils: createTypeStencils({
		objectType: "envelope",
		label: { en: "Envelope", ja: "封筒" },
		icon: EnvelopeIcon,
	}),
});

/** The cells fill the box, so the label hangs below it. */
export const queueDefinition: ObjectTypeDefinition<QueueDoc, QueueState> =
	createFrameObjectDefinition<QueueDoc, QueueState>({
		doc: queueDocDefinition,
		component: Queue,
		stencils: createTypeStencils({
			objectType: "queue",
			label: { en: "Queue", ja: "キュー" },
			icon: QueueIcon,
		}),
	});

export const gearDefinition: ObjectTypeDefinition<GearDoc, GearState> =
	createFrameObjectDefinition<GearDoc, GearState>({
		doc: gearDocDefinition,
		component: Gear,
		stencils: createTypeStencils({
			objectType: "gear",
			label: { en: "Gear", ja: "歯車" },
			icon: GearIcon,
		}),
	});

export const clockDefinition: ObjectTypeDefinition<ClockDoc, ClockState> =
	createFrameObjectDefinition<ClockDoc, ClockState>({
		doc: clockDocDefinition,
		component: Clock,
		stencils: createTypeStencils({
			objectType: "clock",
			label: { en: "Clock", ja: "時計" },
			icon: ClockIcon,
		}),
	});

export const lightningDefinition: ObjectTypeDefinition<
	LightningDoc,
	LightningState
> = createFrameObjectDefinition<LightningDoc, LightningState>({
	doc: lightningDocDefinition,
	component: Lightning,
	stencils: createTypeStencils({
		objectType: "lightning",
		label: { en: "Lightning", ja: "稲妻" },
		icon: LightningIcon,
	}),
});

export const lockDefinition: ObjectTypeDefinition<LockDoc, LockState> =
	createFrameObjectDefinition<LockDoc, LockState>({
		doc: lockDocDefinition,
		component: Lock,
		stencils: createTypeStencils({
			objectType: "lock",
			label: { en: "Lock", ja: "錠" },
			icon: LockIcon,
		}),
	});

/**
 * `textRegion` keeps the text in the shield's straight-sided upper part, above
 * the shoulders where the flanks start closing in on the tip. The lower part is
 * left empty on purpose: a centered line there would sit in the taper and clip
 * on both sides.
 */
export const shieldDefinition: ObjectTypeDefinition<ShieldDoc, ShieldState> =
	createFrameObjectDefinition<ShieldDoc, ShieldState>({
		doc: shieldDocDefinition,
		component: Shield,
		textRegion: calcShieldTextRegion,
		stencils: createTypeStencils({
			objectType: "shield",
			label: { en: "Shield", ja: "盾" },
			icon: ShieldIcon,
		}),
	});

/**
 * Text sits on the screen, clear of the case, the speaker slit and the home bar.
 */
export const smartphoneDefinition: ObjectTypeDefinition<
	SmartphoneDoc,
	SmartphoneState
> = createFrameObjectDefinition<SmartphoneDoc, SmartphoneState>({
	doc: smartphoneDocDefinition,
	component: Smartphone,
	textRegion: calcSmartphoneTextRegion,
	stencils: createTypeStencils({
		objectType: "smartphone",
		label: { en: "Smartphone", ja: "スマートフォン" },
		icon: SmartphoneIcon,
	}),
});

/** Text sits on the screen, so it stays clear of the base below it. */
export const laptopDefinition: ObjectTypeDefinition<LaptopDoc, LaptopState> =
	createFrameObjectDefinition<LaptopDoc, LaptopState>({
		doc: laptopDocDefinition,
		component: Laptop,
		textRegion: calcLaptopTextRegion,
		stencils: createTypeStencils({
			objectType: "laptop",
			label: { en: "Laptop", ja: "ノート PC" },
			icon: LaptopIcon,
		}),
	});

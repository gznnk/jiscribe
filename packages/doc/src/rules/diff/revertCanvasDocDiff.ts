import type { CanvasDocDiff, CanvasDocDiffContainerId } from "./diffCanvasDocs";
import type { CanvasDoc } from "../../model/canvas/CanvasDoc";
import type { ObjectDoc } from "../../model/objects/base/ObjectDoc";

type JsonRecord = Record<string, unknown>;

/** The key a container keeps its members under */
const CHILDREN_KEY = "children";

/** Where an object taken out of the document waits to be put back */
const DETACHED = Symbol("detached");

/** The container an object sits in, or DETACHED while it is held out of the document */
type WorkingParentId = CanvasDocDiffContainerId | typeof DETACHED;

/** An object or a removed object waiting to be put back into a container */
type PendingPlacement = {
	id: string;
	containerId: CanvasDocDiffContainerId;
	index: number;
};

const isJsonRecord = (value: unknown): value is JsonRecord =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const isIdMember = (value: unknown): value is JsonRecord & { id: string } =>
	isJsonRecord(value) && typeof value.id === "string";

/**
 * Puts a member before the `index`-th member that is an object with a string id
 * (the position a CanvasDocDiff counts), or at the end when there are fewer.
 */
const insertAtIdIndex = (
	members: unknown[],
	member: JsonRecord,
	index: number,
): void => {
	let idCount = 0;
	for (let position = 0; position < members.length; position += 1) {
		if (!isIdMember(members[position])) {
			continue;
		}
		if (idCount === index) {
			members.splice(position, 0, member);
			return;
		}
		idCount += 1;
	}
	members.push(member);
};

/**
 * Takes a diff back off the document it led to: what `diffCanvasDocs(before,
 * after)` reports, applied backwards to a document that is `after` with only
 * objects the diff does not name changed since, gives `before` with those later
 * changes kept.
 *
 * It goes in a fixed order, so a grouping (the group added, its members moved
 * into it) or a group wrapped around another one's members comes apart: every
 * `moved` object is taken out, every `added` one deleted (one already gone with
 * a deleted container is skipped), `changed` keys are set back (a key `before`
 * lacks is deleted, a key not listed keeps its current value), the `removed` and
 * `moved` objects are put back by their earlier `index`, those of one container
 * mixed in ascending order and containers already in the document filled first,
 * `reordered` members held on both sides are put back in their earlier relative
 * order within the positions they hold now, and the document `fields` are set
 * back. A container comes back with empty `children` and its members from their
 * own entries; a group left with one member or none is left as it is.
 *
 * Nothing is validated: whether the result parses is the caller's to check.
 *
 * @param doc - The document now. Where the diff names something, the keys it
 *   lists, the containers and the positions in them must be as the diff's later
 *   document held them, which is the caller's to make sure of; anything else may
 *   have changed, and a key the diff does not list keeps its value now. It is
 *   not changed: the result is a new document,
 *   sharing the objects it leaves alone (a container is a copy with its own
 *   `children`)
 * @param diff - What `diffCanvasDocs` reported for the change to take back. The
 *   objects it holds are not changed either; a value set back from them is shared
 *   with the result rather than copied, and a container put back is a copy with
 *   empty `children`. A position past a container's current members puts the
 *   object at the end
 * @returns The document with the diff taken back
 * @throws Error naming the id (as a JSON string) when an object `changed` or `moved` names, a
 *   container something is to be put back into, or a `reordered` container is
 *   not in `doc`
 */
export const revertCanvasDocDiff = (
	doc: CanvasDoc,
	diff: CanvasDocDiff,
): CanvasDoc => {
	const objectById = new Map<string, JsonRecord>();
	const parentIdById = new Map<string, WorkingParentId>();

	/** Copies every container on the way, so the working tree's member lists are its own */
	const copyMembers = (
		members: readonly unknown[],
		parentId: CanvasDocDiffContainerId,
	): unknown[] =>
		members.map((member) => {
			if (!isIdMember(member)) {
				return member;
			}
			const children = member[CHILDREN_KEY];
			const workingMember = Array.isArray(children)
				? { ...member, [CHILDREN_KEY]: copyMembers(children, member.id) }
				: member;
			objectById.set(member.id, workingMember);
			parentIdById.set(member.id, parentId);
			return workingMember;
		});
	const rootMembers = copyMembers(
		Array.isArray(doc.root) ? doc.root : [],
		null,
	);

	const readMembers = (containerId: CanvasDocDiffContainerId): unknown[] => {
		if (containerId === null) {
			return rootMembers;
		}
		const children = objectById.get(containerId)?.[CHILDREN_KEY];
		if (!Array.isArray(children)) {
			throw new Error(
				`revertCanvasDocDiff: container ${JSON.stringify(containerId)} is not in the document`,
			);
		}
		return children;
	};

	const isAttached = (id: string): boolean => {
		const visitedIds = new Set<string>();
		let parentId = parentIdById.get(id);
		while (typeof parentId === "string" && !visitedIds.has(parentId)) {
			visitedIds.add(parentId);
			parentId = parentIdById.get(parentId);
		}
		return parentId === null;
	};

	/** Takes an object out of the member list it sits in; one held out already stays held */
	const detach = (id: string, object: JsonRecord): void => {
		const parentId = parentIdById.get(id);
		if (parentId !== undefined && parentId !== DETACHED) {
			const members = readMembers(parentId);
			const position = members.indexOf(object);
			if (position !== -1) {
				members.splice(position, 1);
			}
		}
		parentIdById.set(id, DETACHED);
	};

	const forgetSubtree = (object: JsonRecord): void => {
		const children = object[CHILDREN_KEY];
		if (!Array.isArray(children)) {
			return;
		}
		for (const member of children) {
			if (isIdMember(member) && objectById.get(member.id) === member) {
				objectById.delete(member.id);
				parentIdById.delete(member.id);
				forgetSubtree(member);
			}
		}
	};

	const readObject = (id: string, listName: string): JsonRecord => {
		const object = objectById.get(id);
		if (object === undefined) {
			throw new Error(
				`revertCanvasDocDiff: ${listName} object ${JSON.stringify(id)} is not in the document`,
			);
		}
		return object;
	};

	// 1. Every moved object out, kept at hand
	for (const { id } of diff.moved) {
		detach(id, readObject(id, "moved"));
	}

	// 2. Every added object deleted, its members with it
	for (const { id } of diff.added) {
		const object = objectById.get(id);
		if (object === undefined) {
			continue;
		}
		detach(id, object);
		objectById.delete(id);
		parentIdById.delete(id);
		forgetSubtree(object);
	}

	// 3. Changed keys set back, on objects in place and at hand alike
	for (const { id, keys, before } of diff.changed) {
		const currentObject = readObject(id, "changed");
		const beforeObject = before as JsonRecord;
		const revertedObject: JsonRecord = { ...currentObject };
		for (const key of keys) {
			if (key === CHILDREN_KEY) {
				if (Array.isArray(beforeObject[CHILDREN_KEY])) {
					revertedObject[CHILDREN_KEY] = [];
				} else {
					forgetSubtree(currentObject);
					delete revertedObject[CHILDREN_KEY];
				}
				continue;
			}
			if (beforeObject[key] === undefined) {
				delete revertedObject[key];
			} else {
				revertedObject[key] = beforeObject[key];
			}
		}
		const parentId = parentIdById.get(id);
		if (parentId !== undefined && parentId !== DETACHED) {
			const members = readMembers(parentId);
			const position = members.indexOf(currentObject);
			if (position !== -1) {
				members[position] = revertedObject;
			}
		}
		objectById.set(id, revertedObject);
	}

	// 4. Removed and moved objects put back, a container's in one ascending run,
	// containers already in the document first
	const pendingByContainerId = new Map<
		CanvasDocDiffContainerId,
		PendingPlacement[]
	>();
	const addPending = (placement: PendingPlacement): void => {
		const pending = pendingByContainerId.get(placement.containerId) ?? [];
		pending.push(placement);
		pendingByContainerId.set(placement.containerId, pending);
	};
	for (const { id, object, parentId, index } of diff.removed) {
		const removedObject = object as JsonRecord;
		objectById.set(
			id,
			Array.isArray(removedObject[CHILDREN_KEY])
				? { ...removedObject, [CHILDREN_KEY]: [] }
				: removedObject,
		);
		parentIdById.set(id, DETACHED);
		addPending({ id, containerId: parentId, index });
	}
	for (const { id, beforeParentId, beforeIndex } of diff.moved) {
		addPending({ id, containerId: beforeParentId, index: beforeIndex });
	}
	while (pendingByContainerId.size > 0) {
		const readyContainerIds = [...pendingByContainerId.keys()].filter(
			(containerId) => containerId === null || isAttached(containerId),
		);
		if (readyContainerIds.length === 0) {
			const [missingContainerId] = pendingByContainerId.keys();
			throw new Error(
				`revertCanvasDocDiff: container ${JSON.stringify(missingContainerId)} is not in the document`,
			);
		}
		for (const containerId of readyContainerIds) {
			const members = readMembers(containerId);
			const pending = (pendingByContainerId.get(containerId) ?? []).toSorted(
				(left, right) => left.index - right.index,
			);
			for (const { id, index } of pending) {
				insertAtIdIndex(members, readObject(id, "restored"), index);
				parentIdById.set(id, containerId);
			}
			pendingByContainerId.delete(containerId);
		}
	}

	// 5. Members held on both sides back in their earlier relative order
	for (const { containerId, beforeIds } of diff.reordered) {
		const members = readMembers(containerId);
		const beforeIndexById = new Map(beforeIds.map((id, index) => [id, index]));
		const positions: number[] = [];
		for (let position = 0; position < members.length; position += 1) {
			const member = members[position];
			if (isIdMember(member) && beforeIndexById.has(member.id)) {
				positions.push(position);
			}
		}
		const sortedMembers = positions
			.map((position) => members[position] as JsonRecord & { id: string })
			.toSorted(
				(left, right) =>
					(beforeIndexById.get(left.id) ?? 0) -
					(beforeIndexById.get(right.id) ?? 0),
			);
		positions.forEach((position, order) => {
			members[position] = sortedMembers[order];
		});
	}

	// 6. Document fields set back
	const revertedDoc: JsonRecord = { ...doc, root: rootMembers };
	for (const { key, before } of diff.fields) {
		if (before === undefined) {
			delete revertedDoc[key];
		} else {
			revertedDoc[key] = before;
		}
	}
	return { ...(revertedDoc as CanvasDoc), root: rootMembers as ObjectDoc[] };
};

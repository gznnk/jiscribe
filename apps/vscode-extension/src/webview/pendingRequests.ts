import type { ImageRequestId } from "../types/messages";

/**
 * Requests posted to the Extension whose answers come back as separate messages,
 * matched by id. Holds one Promise per request until its answer settles it.
 */
export interface PendingRequests<TAnswer> {
	/**
	 * Opens a request and sends it.
	 *
	 * @param send - posts the request; called once, with the id its answer has to carry
	 * @returns a Promise the answer settles; it stays pending for as long as none comes
	 */
	open: (send: (requestId: ImageRequestId) => void) => Promise<TAnswer>;
	/** Fulfills the request `requestId` names; ignores an unknown or settled id. */
	resolve: (requestId: ImageRequestId, answer: TAnswer) => void;
	/** Rejects it with an Error saying `reason`; ignores an unknown or settled id. */
	reject: (requestId: ImageRequestId, reason: string) => void;
}

/**
 * A random prefix for one page's request ids, so an answer addressed to a
 * discarded page can never match a request of the page that replaced it.
 */
const createPageNonce = (): string => {
	const random = new Uint32Array(2);
	crypto.getRandomValues(random);
	return Array.from(random, (part) => part.toString(36)).join("");
};

/**
 * Starts an empty set of pending requests.
 *
 * The ids carry a nonce drawn here: a bare counter would restart on the page
 * VSCode builds after hiding the tab (#138) and collide with the answers still
 * owed to the page it replaced.
 */
export function createPendingRequests<TAnswer>(): PendingRequests<TAnswer> {
	const settlersById = new Map<
		ImageRequestId,
		{ resolve: (answer: TAnswer) => void; reject: (reason: Error) => void }
	>();
	const pageNonce = createPageNonce();
	let nextRequestNumber = 1;

	const takeSettlers = (requestId: ImageRequestId) => {
		const settlers = settlersById.get(requestId);
		settlersById.delete(requestId);
		return settlers;
	};

	return {
		open: (send) =>
			new Promise<TAnswer>((resolve, reject) => {
				const requestId = `${pageNonce}-${nextRequestNumber}`;
				nextRequestNumber += 1;
				settlersById.set(requestId, { resolve, reject });
				send(requestId);
			}),
		resolve: (requestId, answer) => takeSettlers(requestId)?.resolve(answer),
		reject: (requestId, reason) =>
			takeSettlers(requestId)?.reject(new Error(reason)),
	};
}

/**
 * Values by key whose sizes add up to a limit at the most: one that would take them past it
 * drops those used longest ago until it fits, and is kept itself even when it alone is past
 * the limit.
 */
export class RecentlyUsed<Value> {
	/** The one used longest ago first. */
	private readonly entries = new Map<string, { value: Value; size: number }>();
	private readonly sizeLimit: number;
	private totalSize = 0;

	/** @param sizeLimit - In whatever unit `keep` is given the sizes in */
	constructor(sizeLimit: number) {
		this.sizeLimit = sizeLimit;
	}

	/** The value kept under `key`, counting as used now; undefined for none. */
	use(key: string): Value | undefined {
		const entry = this.entries.get(key);
		if (entry === undefined) {
			return undefined;
		}
		this.entries.delete(key);
		this.entries.set(key, entry);
		return entry.value;
	}

	/** Keep `value` under `key`, in place of the one kept there before. */
	keep(key: string, value: Value, size: number): void {
		this.drop(key);
		for (const otherKey of this.entries.keys()) {
			if (this.totalSize + size <= this.sizeLimit) {
				break;
			}
			this.drop(otherKey);
		}
		this.entries.set(key, { value, size });
		this.totalSize += size;
	}

	private drop(key: string): void {
		this.totalSize -= this.entries.get(key)?.size ?? 0;
		this.entries.delete(key);
	}
}

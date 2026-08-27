export class BoundedLruCache<Key, Value> {
  readonly #maximumSize: number;
  readonly #entries = new Map<Key, Value>();

  constructor(maximumSize: number) {
    if (!Number.isSafeInteger(maximumSize) || maximumSize < 1) {
      throw new Error('LRU maximum size must be a positive integer');
    }
    this.#maximumSize = maximumSize;
  }

  get(key: Key): Value | undefined {
    const value = this.#entries.get(key);
    if (value === undefined) return undefined;
    this.#entries.delete(key);
    this.#entries.set(key, value);
    return value;
  }

  set(key: Key, value: Value): void {
    this.#entries.delete(key);
    this.#entries.set(key, value);
    while (this.#entries.size > this.#maximumSize) {
      const oldest = this.#entries.keys().next().value as Key | undefined;
      if (oldest === undefined) break;
      this.#entries.delete(oldest);
    }
  }

  delete(key: Key): void {
    this.#entries.delete(key);
  }

  keys(): Key[] {
    return [...this.#entries.keys()];
  }
}

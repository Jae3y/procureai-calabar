/**
 * Remembers the result of `load` for `ms`, and lets everyone who asks while it is loading share that one load. Used for
 * public counts, so a page that is shared widely costs the database one read per period per server, not one per visitor.
 * A failed load is not remembered.
 */
export function memoFor<T>(ms: number, load: () => Promise<T>, now: () => number = Date.now): () => Promise<T> {
  let held: { at: number; value: Promise<T> } | null = null;
  return () => {
    if (held && now() - held.at < ms) return held.value;
    const value = load();
    const mine = { at: now(), value };
    held = mine;
    value.catch(() => {
      if (held === mine) held = null;
    });
    return value;
  };
}

/** A small in-memory map whose entries expire after `ms`. The oldest entry goes first when it is full. */
export function expiringMap<V>(ms: number, max: number, now: () => number = Date.now) {
  const held = new Map<string, { at: number; value: V }>();
  return {
    get(key: string): V | undefined {
      const hit = held.get(key);
      if (!hit) return undefined;
      if (now() - hit.at < ms) return hit.value;
      held.delete(key);
      return undefined;
    },
    set(key: string, value: V): void {
      held.delete(key);
      const oldest = held.keys().next();
      if (held.size >= max && !oldest.done) held.delete(oldest.value);
      held.set(key, { at: now(), value });
    },
  };
}

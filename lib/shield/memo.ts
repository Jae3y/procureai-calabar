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

/** Undo/redo for whole-project snapshots. Edits that share a `key` within a short window (dragging, typing) merge into one step. */
export type History<T> = { push(value: T, key?: string): void; undo(): T | null; redo(): T | null; reset(value: T): void; canUndo(): boolean; canRedo(): boolean };

export function createHistory<T>(initial: T, opts: { limit?: number; mergeMs?: number; now?: () => number } = {}): History<T> {
  const limit = opts.limit ?? 100, mergeMs = opts.mergeMs ?? 700, now = opts.now ?? Date.now;
  let past: T[] = [], current = initial, future: T[] = [], lastKey: string | undefined, lastAt = 0;
  return {
    push(value, key) {
      const t = now();
      if (key && key === lastKey && t - lastAt < mergeMs && past.length) { current = value; lastAt = t; future = []; return; }
      past.push(current); if (past.length > limit) past.shift();
      current = value; future = []; lastKey = key; lastAt = t;
    },
    undo() { if (!past.length) return null; future.push(current); current = past.pop() as T; lastKey = undefined; return current; },
    redo() { if (!future.length) return null; past.push(current); current = future.pop() as T; lastKey = undefined; return current; },
    reset(value) { past = []; future = []; current = value; lastKey = undefined; },
    canUndo: () => past.length > 0, canRedo: () => future.length > 0,
  };
}

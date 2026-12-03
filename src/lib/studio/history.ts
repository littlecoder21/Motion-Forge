/** Linear undo / redo over immutable values. Rapid edits with the same key (a slider drag) collapse into one step. */
export type History<T> = {
  readonly value: T; readonly canUndo: boolean; readonly canRedo: boolean;
  push(next: T, coalesceKey?: string): void; undo(): T; redo(): T; reset(v: T): void;
};

export function createHistory<T>(initial: T, opts: { limit?: number; window?: number; now?: () => number } = {}): History<T> {
  const limit = opts.limit ?? 100, win = opts.window ?? 700, now = opts.now ?? (() => Date.now());
  let past: T[] = [], future: T[] = [], cur = initial, lastKey = '', lastAt = 0;
  return {
    get value() { return cur; }, get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; },
    push(next, key) {
      if (Object.is(next, cur)) return;
      const t = now(), merge = !!key && key === lastKey && t - lastAt < win && past.length > 0;
      if (!merge) { past.push(cur); if (past.length > limit) past = past.slice(past.length - limit); }
      cur = next; future = []; lastKey = key ?? ''; lastAt = t;
    },
    undo() { if (past.length) { future.push(cur); cur = past.pop() as T; lastKey = ''; } return cur; },
    redo() { if (future.length) { past.push(cur); cur = future.pop() as T; lastKey = ''; } return cur; },
    reset(v) { past = []; future = []; cur = v; lastKey = ''; },
  };
}

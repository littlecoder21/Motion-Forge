/** Linear undo / redo over immutable values. Rapid edits with the same key (a slider drag) collapse into one step. */
export type History<T> = {
  readonly value: T; readonly canUndo: boolean; readonly canRedo: boolean;
  push(next: T, coalesceKey?: string, label?: string): void; undo(): T; redo(): T; reset(v: T): void;
  /** Names of the steps undo and redo would act on (empty when the step had no label). */
  readonly undoLabel: string; readonly redoLabel: string;
};

export function createHistory<T>(initial: T, opts: { limit?: number; window?: number; now?: () => number } = {}): History<T> {
  const limit = opts.limit ?? 100, win = opts.window ?? 700, now = opts.now ?? (() => Date.now());
  let past: T[] = [], future: T[] = [], cur = initial, lastKey = '', lastAt = 0;
  let pastL: string[] = [], futureL: string[] = [], curL = '';
  return {
    get value() { return cur; }, get canUndo() { return past.length > 0; }, get canRedo() { return future.length > 0; },
    get undoLabel() { return past.length ? curL : ''; }, get redoLabel() { return future.length ? futureL[futureL.length - 1] : ''; },
    push(next, key, label) {
      if (Object.is(next, cur)) return;
      const t = now(), merge = !!key && key === lastKey && t - lastAt < win && past.length > 0;
      if (!merge) { past.push(cur); pastL.push(curL); if (past.length > limit) { past = past.slice(past.length - limit); pastL = pastL.slice(pastL.length - limit); } curL = label ?? ''; }
      else if (label) curL = label;
      cur = next; future = []; futureL = []; lastKey = key ?? ''; lastAt = t;
    },
    undo() { if (past.length) { future.push(cur); futureL.push(curL); cur = past.pop() as T; curL = pastL.pop() as string; lastKey = ''; } return cur; },
    redo() { if (future.length) { past.push(cur); pastL.push(curL); cur = future.pop() as T; curL = futureL.pop() as string; lastKey = ''; } return cur; },
    reset(v) { past = []; future = []; pastL = []; futureL = []; curL = ''; cur = v; lastKey = ''; },
  };
}

// AI の変更の取り消し。AI が変えた項目だけを戻し、そのあと画面で変えた項目はそのままにする

import { clone } from './util.js';

export interface UndoResult<St> {
  /** state に上書きする値 */
  patch: Partial<St>;
  /** 戻した項目 */
  restored: (keyof St & string)[];
  /** AI のあとに変えられていたので戻さなかった項目 */
  skipped: (keyof St & string)[];
}

export interface HistoryOptions<St> {
  /** 覚えておく回数 (既定 30) */
  limit?: number;
  /** 2 つの値が同じか */
  equals(key: keyof St & string, a: unknown, b: unknown): boolean;
  /** 結びついていて、まとめて戻す項目 */
  groups?: ReadonlyArray<ReadonlyArray<keyof St & string>>;
}

interface Entry<St> {
  keys: (keyof St & string)[];
  /** 変える前・変えた直後の値 (keys とその仲間の項目だけ) */
  prev: Partial<St>;
  next: Partial<St>;
}

export interface History<St> {
  /** AI で変えたことを記録する。prev: 変える前の state、next: 変えた直後の state */
  record(keys: (keyof St & string)[], prev: St, next: St): void;
  /** 直前の記録を取り消す。current: いまの state。記録がなければ null */
  undo(current: St): UndoResult<St> | null;
  readonly canUndo: boolean;
  clear(): void;
}

export function createHistory<St extends object>({ limit = 30, equals, groups = [] }: HistoryOptions<St>): History<St> {
  const stack: Entry<St>[] = [];
  const groupOf = (key: keyof St & string) => groups.find((g) => g.includes(key));

  return {
    record(keys, prev, next) {
      const related = new Set(keys.flatMap((k) => groupOf(k) ?? [k]));
      const take = (s: St) => Object.fromEntries([...related].map((k) => [k, clone(s[k])])) as Partial<St>;
      stack.push({ keys: [...keys], prev: take(prev), next: take(next) });
      if (stack.length > limit) stack.shift();
    },
    undo(current) {
      const entry = stack.pop();
      if (!entry) return null;
      const { keys, prev, next } = entry;
      const patch: Partial<St> = {};
      const restored: (keyof St & string)[] = [];
      const skipped: (keyof St & string)[] = [];
      const untouched = (k: keyof St & string) => equals(k, current[k], next[k]);
      const done = new Set<string>();
      for (const key of keys) {
        if (done.has(key)) continue;
        const group = groupOf(key) ?? [key];
        const changed = keys.filter((k) => group.includes(k));
        for (const k of group) done.add(k);
        if (group.every(untouched)) {
          for (const k of group) patch[k] = clone(prev[k]) as St[typeof k];
          restored.push(...changed);
        } else {
          skipped.push(...changed);
        }
      }
      return { patch, restored, skipped };
    },
    get canUndo() { return stack.length > 0; },
    clear() { stack.length = 0; },
  };
}

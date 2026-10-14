import { describe, expect, it } from 'vitest';
import { createHistory } from '../src/index.js';

type St = { a: number; b: number; text: string; colors: string[] };
const equals = (_: string, x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

describe('createHistory', () => {
  it('AI のあとに手で変えた項目は戻さない', () => {
    const h = createHistory<St>({ equals });
    const prev: St = { a: 1, b: 1, text: 'x', colors: [] };
    const next: St = { ...prev, a: 2, b: 2 };
    h.record(['a', 'b'], prev, next);
    const r = h.undo({ ...next, b: 9 });
    expect(r).toEqual({ patch: { a: 1 }, restored: ['a'], skipped: ['b'] });
    expect(h.canUndo).toBe(false);
    expect(h.undo(next)).toBeNull();
  });

  it('グループはまとめて戻す / まとめて残す', () => {
    const h = createHistory<St>({ equals, groups: [['text', 'colors']] });
    const prev: St = { a: 1, b: 1, text: 'x', colors: ['#f00'] };
    const next: St = { ...prev, text: 'yz' };
    h.record(['text'], prev, next);
    expect(h.undo(next)).toEqual({ patch: { text: 'x', colors: ['#f00'] }, restored: ['text'], skipped: [] });

    h.record(['text'], prev, next);
    expect(h.undo({ ...next, colors: ['#00f'] })).toEqual({ patch: {}, restored: [], skipped: ['text'] });
  });

  it('記録は値を複製して持つ (あとで state を書き換えても影響しない)', () => {
    const h = createHistory<St>({ equals });
    const prev: St = { a: 1, b: 1, text: 'x', colors: ['#f00'] };
    const next: St = { ...prev, colors: ['#0f0'] };
    h.record(['colors'], prev, next);
    prev.colors.push('#000');
    expect(h.undo(next)?.patch).toEqual({ colors: ['#f00'] });
  });

  it('limit を超えたら古いものから捨てる', () => {
    const h = createHistory<St>({ equals, limit: 2 });
    const s: St = { a: 0, b: 0, text: '', colors: [] };
    for (let i = 1; i <= 3; i++) h.record(['a'], { ...s, a: i - 1 }, { ...s, a: i });
    expect(h.undo({ ...s, a: 3 })?.patch).toEqual({ a: 2 });
    expect(h.undo({ ...s, a: 2 })?.patch).toEqual({ a: 1 });
    expect(h.undo({ ...s, a: 1 })).toBeNull();
  });
});

import { describe, expect, expectTypeOf, it } from 'vitest';
import { en, normalizePatch, type StateOf } from '../src/index.js';
import { initial, schema, type State } from './fixtures.js';

describe('normalizePatch', () => {
  it('型がスキーマから推論される', () => {
    expectTypeOf<StateOf<typeof schema>>().toEqualTypeOf<{
      text: string; size: number; plate: 'outline' | 'rect'; color: string; ring: boolean; charColors: (string | null)[];
    }>();
    const { changes } = normalizePatch(schema, {}, initial());
    expectTypeOf(changes).toEqualTypeOf<Partial<State>>();
  });

  it('数値は範囲と刻みに丸めて知らせる', () => {
    const r = normalizePatch(schema, { size: 100 }, initial());
    expect(r.changes).toEqual({ size: 60 });
    expect(r.warnings[0]).toContain('範囲 (5〜60) の外');
    const s = normalizePatch(schema, { size: '7.3' }, initial());
    expect(s.changes).toEqual({ size: 7.5 });
    expect(s.warnings[0]).toContain('0.5 刻み');
    expect(normalizePatch(schema, { size: 'abc' }, initial()).changes).toEqual({});
  });

  it('選択肢は値・大文字小文字違い・画面での呼び名を受け付ける', () => {
    expect(normalizePatch(schema, { plate: 'rect' }, initial()).changes).toEqual({ plate: 'rect' });
    expect(normalizePatch(schema, { plate: 'RECT' }, initial()).changes).toEqual({ plate: 'rect' });
    expect(normalizePatch(schema, { plate: '四角' }, initial()).changes).toEqual({ plate: 'rect' });
    const r = normalizePatch(schema, { plate: 'star' }, initial());
    expect(r.changes).toEqual({});
    expect(r.warnings[0]).toContain('outline / rect');
  });

  it('文字列・色・真偽値', () => {
    const r = normalizePatch(schema, { text: 'あいうえおかきくけこさ', color: 'F00', ring: 'false' }, initial());
    expect(r.changes).toMatchObject({ text: 'あいうえおかきくけこ', color: '#ff0000', ring: false });
    expect(r.warnings.some((w) => w.includes('10 文字まで'))).toBe(true);
    expect(normalizePatch(schema, { text: '  ' }, initial()).changes).toEqual({});
    expect(normalizePatch(schema, { color: 'red' }, initial()).warnings[0]).toContain('#rrggbb');
  });

  it('別名・知らない項目・JSON の文字列', () => {
    const r = normalizePatch(schema, '{"t": "いぬ", "tc": "#00ff00", "foo": 1}', initial());
    expect(r.changes).toEqual({ text: 'いぬ', color: '#00ff00' });
    expect(r.warnings).toEqual(['"foo" は設定できる項目ではないので無視しました']);
    expect(() => normalizePatch(schema, [1, 2], initial())).toThrow('JSON');
  });

  it('同じ値は変更に含めない', () => {
    const r = normalizePatch(schema, { size: 15, plate: 'outline' }, initial());
    expect(r.changes).toEqual({});
    expect(r.applied).toEqual([]);
  });

  it('custom はほかの項目の結果 (draft) を見て検証し、reject・warn できる', () => {
    const r = normalizePatch(schema, { charColors: { 'ぬ': '#0000ff', 'x': '#000000' }, text: 'いぬ' }, initial());
    expect(r.changes).toEqual({ text: 'いぬ', charColors: [null, '#0000ff'] });
    expect(r.warnings).toEqual(['文字ごとの色 (charColors): 「x」はない']);
    expect(normalizePatch(schema, { charColors: 3 }, initial()).warnings[0]).toContain('配列か');
  });

  it('reconcile で項目どうしの整合をとる', () => {
    const cur = { ...initial(), charColors: ['#ff0000', null] };
    const r = normalizePatch(schema, { text: 'ことり' }, cur);
    expect(r.changes).toEqual({ text: 'ことり', charColors: [] });
    expect(normalizePatch(schema, { text: 'いぬ' }, cur).changes).toEqual({ text: 'いぬ' });
  });

  it('applied は画面での呼び名で前後を示す', () => {
    const r = normalizePatch(schema, { plate: 'rect', size: 20, ring: false }, initial());
    expect(r.applied).toEqual([
      { key: 'plate', label: '枠の形', from: '文字の周り', to: '四角' },
      { key: 'size', label: '大きさ', from: '15mm', to: '20mm' },
      { key: 'ring', label: 'リング', from: 'はい', to: 'いいえ' },
    ]);
  });

  it('英語の文言', () => {
    expect(normalizePatch(schema, { size: 100 }, initial(), en).warnings[0]).toBe('大きさ (size): 100 is outside 5–60, set to 60');
  });
});

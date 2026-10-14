import { describe, expect, it } from 'vitest';
import { buildLink, buildLlmsTxt, buildPrompt, buildStateUpdate, extractPatch, parseQuery } from '../src/index.js';
import { initial, schema } from './fixtures.js';

describe('extractPatch', () => {
  it('最後の ```json ブロック', () => {
    const text = '案1\n```json\n{"size": 10}\n```\n直して\n```json\n{"size": 20}\n```\n以上';
    expect(extractPatch(text)).toEqual({ size: 20 });
  });
  it('ブロックがなければ { から } まで', () => {
    expect(extractPatch('こうします {"plate": "rect"} どうぞ')).toEqual({ plate: 'rect' });
  });
  it('設定付きの URL (schema があるとき)', () => {
    expect(extractPatch('https://example.com/?t=いぬ&size=20&utm=x', schema)).toEqual({ text: 'いぬ', size: '20' });
    expect(extractPatch('?s=%7B%22size%22%3A9%7D', schema)).toEqual({ size: 9 });
  });
  it('見つからなければ例外', () => {
    expect(() => extractPatch('ただの文', schema)).toThrow('見つかりませんでした');
  });
});

describe('parseQuery / buildLink', () => {
  it('項目名・別名・JSON・custom の fromQuery・複数行の \\n', () => {
    const q = new URLSearchParams('t=ね\\nこ&tc=00ff00&cc=,ff0000&s={"size":30}&ring=false&other=1');
    expect(parseQuery(schema, q)).toEqual({ text: 'ね\nこ', color: '00ff00', charColors: [null, 'ff0000'], size: 30, ring: 'false' });
  });
  it('既定と同じ項目は省いたリンク', () => {
    const link = buildLink(schema, { ...initial(), size: 20, charColors: [null, '#ff0000'] }, { base: 'https://example.com/app', defaults: initial() });
    const url = new URL(link);
    expect(url.pathname).toBe('/app');
    expect(Object.fromEntries(url.searchParams)).toEqual({ size: '20', charColors: ',#ff0000' });
  });
  it('別名を使ったリンクは parseQuery で読み戻せる', () => {
    const link = buildLink(schema, initial(), { base: 'https://example.com/', useAliases: true });
    expect(new URL(link).searchParams.has('t')).toBe(true);
    expect(parseQuery(schema, new URL(link).searchParams)).toMatchObject({ text: 'ねこ', size: '15', plate: 'outline' });
  });
});

describe('依頼文', () => {
  const app = { name: 'キーホルダー', description: '文字のキーホルダーを作る' };
  it('項目の説明といまの設定を含む', () => {
    const p = buildPrompt({ schema, state: initial(), app, extra: '## 使えるフォント\n- A' });
    expect(p).toContain('「キーホルダー」');
    expect(p).toContain('- size: 大きさ (5〜60 mm、0.5 刻み)');
    expect(p).toContain('- plate: 枠の形。"outline" (文字の周り) / "rect" (四角)');
    expect(p).toContain('- text (別名 t): 文字 (文字列、10 文字まで、改行は \\n)');
    expect(p).toContain('## 使えるフォント');
    expect(p).toContain('"text": "ねこ"');
    expect(p.trimEnd().endsWith('## 私の希望')).toBe(true);
  });
  it('いまの設定だけ', () => {
    const p = buildStateUpdate({ schema, state: { ...initial(), size: 30 }, app });
    expect(p).toContain('"size": 30');
    expect(p).not.toContain('設定できる項目');
  });
  it('llms.txt', () => {
    const t = buildLlmsTxt({ schema, app, globalName: 'keychain', url: 'https://example.com/', hasPreview: true });
    expect(t).toContain('`await keychain.set({');
    expect(t).toContain('`await keychain.preview()`');
    expect(t).toContain('- `size`: number, 5 to 60 mm, step 0.5');
    expect(t).toContain('https://example.com/?text=text&size=60');
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAiBridge, type AgentApi } from '../src/index.js';
import { initial, schema, type State } from './fixtures.js';

function setup(extra: Partial<Parameters<typeof createAiBridge<typeof schema>>[0]> = {}) {
  let state: State = initial();
  const setState = vi.fn((next: State) => { state = next; });
  const bridge = createAiBridge({
    schema,
    app: { name: 'テスト' },
    getState: () => state,
    setState,
    ...extra,
  });
  return { bridge, setState, get state() { return state; }, set: (patch: Partial<State>) => { state = { ...state, ...patch }; bridge.notifyStateChanged(); } };
}

describe('createAiBridge', () => {
  beforeEach(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => {}) }, configurable: true });
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('apply: 検証して setState に渡し、結果の文を返す', () => {
    const t = setup();
    const r = t.bridge.apply({ size: 100, plate: 'rect' });
    expect(t.setState).toHaveBeenCalledTimes(1);
    expect(t.state).toMatchObject({ size: 60, plate: 'rect' });
    expect(r.message).toContain('反映しました:\n・大きさ: 15mm → 60mm\n・枠の形: 文字の周り → 四角');
    expect(r.message).toContain('注意:');
    expect(t.bridge.getSnapshot()).toMatchObject({ canUndo: true, stale: false, last: { type: 'applied', source: 'api' } });
  });

  it('何も変わらなければ setState しない', () => {
    const t = setup();
    expect(t.bridge.apply({ size: 15 }).message).toBe('変わった項目はありませんでした');
    expect(t.setState).not.toHaveBeenCalled();
    expect(t.bridge.getSnapshot().canUndo).toBe(false);
  });

  it('applyText: 返答から取り出して反映。なければ error を出して null', () => {
    const t = setup();
    expect(t.bridge.applyText('```json\n{"t": "いぬ"}\n```')?.changes).toEqual({ text: 'いぬ' });
    expect(t.bridge.getSnapshot().last).toMatchObject({ type: 'applied', source: 'paste' });
    expect(t.bridge.applyText('ありがとう')).toBeNull();
    expect(t.bridge.getSnapshot().last).toMatchObject({ type: 'error', message: '返答の中に設定 (JSON) が見つかりませんでした' });
  });

  it('undo: AI が変えた項目だけ戻し、手で変えた項目は残す', () => {
    const t = setup();
    t.bridge.apply({ size: 20, plate: 'rect' });
    t.set({ plate: 'outline' });
    const r = t.bridge.undo();
    expect(r).toEqual({ restored: ['大きさ'], skipped: ['枠の形'] });
    expect(t.state).toMatchObject({ size: 15, plate: 'outline' });
    expect(t.bridge.getSnapshot().last?.message).toBe('AI で変える前に戻しました: 大きさ\nAI のあとに画面で変えたので、そのままにしました: 枠の形');
    expect(t.bridge.undo()).toBeNull();
  });

  it('stale: AI に伝えた設定から画面で変えると true、コピーし直すと false', async () => {
    const t = setup();
    expect(t.bridge.getSnapshot().stale).toBe(false); // まだ何も伝えていない
    await t.bridge.copyPrompt();
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(expect.stringContaining('「テスト」'));
    t.set({ size: 30 });
    expect(t.bridge.getSnapshot().stale).toBe(true);
    await t.bridge.copyStateUpdate();
    expect(t.bridge.getSnapshot()).toMatchObject({ stale: false, last: { type: 'copied', what: 'stateUpdate' } });
    t.bridge.apply({ size: 31 });
    expect(t.bridge.getSnapshot().stale).toBe(false);
  });

  it('subscribe: 変化があったときだけ知らせ、スナップショットは同じ参照を保つ', () => {
    const t = setup();
    const listener = vi.fn();
    const off = t.bridge.subscribe(listener);
    const before = t.bridge.getSnapshot();
    t.bridge.notifyStateChanged();
    expect(listener).not.toHaveBeenCalled();
    expect(t.bridge.getSnapshot()).toBe(before);
    t.bridge.apply({ size: 20 });
    expect(listener).toHaveBeenCalled();
    off();
  });

  it('expose: エージェントの set は完了を待って結果に混ぜる', async () => {
    let size = 0;
    const t = setup({
      whenSettled: async () => ({ size, error: null }),
      capture: () => 'data:image/png;base64,AAAA',
      actions: { download: () => 'ok' },
    });
    const off = t.bridge.expose('keychain');
    const api = (globalThis as unknown as { keychain: AgentApi }).keychain;
    size = 42;
    expect(await api.set({ size: 20, foo: 1 })).toEqual({
      applied: [{ key: 'size', label: '大きさ', from: '15mm', to: '20mm' }],
      warnings: ['"foo" は設定できる項目ではないので無視しました'],
      size: 42,
      error: null,
    });
    expect(api.get()).toMatchObject({ size: 20 });
    expect(await api.preview!()).toBe('data:image/png;base64,AAAA');
    expect((api.download as () => string)()).toBe('ok');
    expect(api.help).toContain('download');
    expect(await api.undo()).toMatchObject({ undone: { restored: ['大きさ'] } });
    off();
    expect('keychain' in globalThis).toBe(false);
  });

  it('readUrl: 設定のパラメーターだけ読んで URL から消す', () => {
    window.history.replaceState(null, '', '/app?t=いぬ&size=20&utm=1#top');
    const t = setup();
    const r = t.bridge.readUrl();
    expect(r?.changes).toEqual({ text: 'いぬ', size: 20 });
    expect(location.search).toBe('?utm=1');
    expect(location.hash).toBe('#top');
    expect(t.bridge.getSnapshot().last).toMatchObject({ source: 'url' });
    expect(t.bridge.readUrl()).toBeNull();
  });

  it('readUrl: 壊れた JSON はエラーとして知らせる', () => {
    window.history.replaceState(null, '', '/app?s=%7Bbad');
    const t = setup();
    expect(t.bridge.readUrl()).toBeNull();
    expect(t.bridge.getSnapshot().last?.message).toMatch(/^URL の設定を読めませんでした/);
  });

  it('copyPrompt が失敗したらエラーを知らせる', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new Error('denied'); }) }, configurable: true });
    const t = setup();
    expect(await t.bridge.copyPrompt()).toBe(false);
    expect(t.bridge.getSnapshot().last).toMatchObject({ type: 'error' });
  });

  it('英語の文言と差し替え', () => {
    const t = setup({ locale: 'en', messages: { nothingChanged: '変化なし' } });
    expect(t.bridge.apply({ size: 15 }).message).toBe('変化なし');
    expect(t.bridge.apply({ size: 20 }).message).toBe('Applied:\n- 大きさ: 15mm → 20mm');
  });
});

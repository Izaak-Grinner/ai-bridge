// アプリと利用者の AI をつなぐ本体
//   チャット型: 依頼文・画像をコピー → AI の返答を貼り付けると反映
//   エージェント型: window.<名前> の get / spec / set / preview … か、URL のパラメーター
//   どの入口も normalizePatch で検証してから setState に渡し、取り消し用に記録する

import { canShare, copyImage, copyText, downloadImage, toBlob, type ImageSource } from './clipboard.js';
import { extractPatch } from './extract.js';
import { createHistory } from './history.js';
import { buildLlmsTxt, type LlmsTxtOptions } from './llms.js';
import { locales, type AppInfo, type Locale, type Messages } from './messages.js';
import { fieldEquals, normalizePatch, type AppliedChange } from './normalize.js';
import { buildPrompt, buildStateUpdate, describeSchema, exportState, type ParamSpec } from './prompt.js';
import type { AnySchema, StateOf } from './schema.js';
import { buildLink, isSettingParam, parseQuery, type LinkOptions, type QueryOptions } from './url.js';

export interface CaptureOptions {
  /** アプリが決める見た目の向きなど (例: "angle" / "top") */
  view?: string;
  width?: number;
  height?: number;
}

export interface AiBridgeOptions<S extends AnySchema> {
  schema: S;
  /** いまの state を返す */
  getState(): StateOf<S>;
  /** 検証済みの新しい state を反映する。changes は変わった項目だけ */
  setState(next: StateOf<S>, changes: Partial<StateOf<S>>): void;
  app: AppInfo;
  /** 文言の言語 (既定 "ja") */
  locale?: Locale;
  /** 文言の一部を差し替える */
  messages?: Partial<Messages>;
  /**
   * 反映の結果が出るまで待つ (生成・描画が非同期のアプリ用)。
   * 返したオブジェクト (例: { size, error }) は、エージェントの set() の結果に混ぜる
   */
  whenSettled?(): unknown;
  /** プレビュー画像 (PNG の data URL か Blob)。あると画像のコピー・preview() が使える */
  capture?(opts?: CaptureOptions): ImageSource | Promise<ImageSource>;
  /** 依頼文に入れるアプリ固有の補足 (使えるフォントの一覧など) */
  promptExtra?: string | (() => string);
  /** エージェント向けの API に足す関数 (例: download) */
  actions?: Record<string, (...args: never[]) => unknown>;
  /** 画像を保存するときのファイル名 */
  imageFilename?: string;
  /** 取り消しを覚えておく回数 (既定 30) */
  historyLimit?: number;
  query?: QueryOptions;
}

/** どこから来た変更か */
export type BridgeSource = 'paste' | 'agent' | 'url' | 'api';

export type BridgeEvent =
  | { type: 'applied'; source: BridgeSource; applied: AppliedChange[]; warnings: string[]; message: string }
  | { type: 'undone'; restored: string[]; skipped: string[]; message: string }
  | { type: 'copied'; what: 'prompt' | 'stateUpdate' | 'image' | 'share'; message: string }
  | { type: 'error'; message: string };

export interface ApplyResult<St> {
  applied: AppliedChange[];
  warnings: string[];
  changes: Partial<St>;
  /** 利用者に見せる結果の文 */
  message: string;
}

export interface AiBridgeSnapshot {
  /** 取り消せる AI の変更がある */
  canUndo: boolean;
  /** AI に最後に伝えた設定と、いまの設定がずれている (画面で変えた) */
  stale: boolean;
  /** 最後の出来事 (結果の表示用) */
  last: BridgeEvent | null;
}

/** エージェント向けに window に置く API */
export interface AgentApi {
  help: string;
  get(): Record<string, unknown>;
  spec(): ParamSpec[];
  set(patch: unknown): Promise<Record<string, unknown>>;
  undo(): Promise<Record<string, unknown>>;
  prompt(): string;
  link(): string;
  preview?(opts?: CaptureOptions): Promise<string>;
  [action: string]: unknown;
}

export interface AiBridge<S extends AnySchema> {
  readonly schema: S;
  readonly messages: Messages;
  /** 設定 (変更する項目だけ) を検証して反映する。JSON の文字列でもよい */
  apply(patch: unknown, source?: BridgeSource): ApplyResult<StateOf<S>>;
  /** AI の返答 (```json ブロックや設定付きの URL を含む文) から設定を取り出して反映する。見つからなければ null */
  applyText(text: string, source?: BridgeSource): ApplyResult<StateOf<S>> | null;
  /** 直前の AI の変更を取り消す (AI が変えた項目だけ)。記録がなければ null */
  undo(): { restored: string[]; skipped: string[] } | null;
  /** チャット型 AI に貼る依頼文 */
  prompt(): string;
  /** 2 回目以降に貼る「いまの設定だけ」 */
  stateUpdate(): string;
  spec(): ParamSpec[];
  /** AI に渡す形のいまの state */
  exportState(): Record<string, unknown>;
  copyPrompt(): Promise<boolean>;
  copyStateUpdate(): Promise<boolean>;
  /** プレビュー画像をコピーする (できなければファイルとして保存) */
  copyImage(): Promise<boolean>;
  /** 共有メニューで依頼文と画像を AI のアプリに渡す (スマホ向け) */
  share(): Promise<boolean>;
  canShare(): boolean;
  /** AI にいまの設定を伝えた、とみなす (stale を解除) */
  markSynced(): void;
  /** アプリの state が変わったら呼ぶ (stale を計算し直す) */
  notifyStateChanged(): void;
  subscribe(listener: () => void): () => void;
  getSnapshot(): AiBridgeSnapshot;
  /** window[name] にエージェント向けの API を置く。戻り値で取り除く */
  expose(name?: string, opts?: { announce?: boolean }): () => void;
  /** URL の設定を読んで反映し、読んだパラメーターを URL から消す。設定がなければ null */
  readUrl(opts?: { href?: string; clean?: boolean }): ApplyResult<StateOf<S>> | null;
  link(opts?: LinkOptions<S>): string;
  /** エージェント向けの説明 (llms.txt) */
  llmsTxt(opts?: Partial<LlmsTxtOptions>): string;
}

export function createAiBridge<S extends AnySchema>(options: AiBridgeOptions<S>): AiBridge<S> {
  type St = StateOf<S>;
  const { schema, app, query } = options;
  const m: Messages = { ...locales[options.locale ?? 'ja'], ...options.messages };
  const history = createHistory<St>({
    limit: options.historyLimit,
    equals: (key, a, b) => fieldEquals(schema.fields[key], a, b),
    groups: schema.groups as ReadonlyArray<ReadonlyArray<keyof St & string>> | undefined,
  });
  const labelOf = (key: string) => schema.fields[key]?.label ?? key;

  let synced: string | null = null; // AI に最後に伝えた設定 (JSON)
  let exposedName = 'aiBridge';
  let snapshot: AiBridgeSnapshot = { canUndo: false, stale: false, last: null };
  const listeners = new Set<() => void>();
  const serialize = (state: St) => JSON.stringify(exportState(schema, state));

  function update(patch: Partial<AiBridgeSnapshot>) {
    const next = { ...snapshot, ...patch };
    if (next.canUndo === snapshot.canUndo && next.stale === snapshot.stale && next.last === snapshot.last) return;
    snapshot = next;
    for (const l of listeners) l();
  }
  const emit = (last: BridgeEvent) => update({ last, canUndo: history.canUndo });
  const isStale = () => synced !== null && serialize(options.getState()) !== synced;

  function commit(next: St, changes: Partial<St>) {
    options.setState(next, changes);
    synced = serialize(next);
  }

  const extra = () => (typeof options.promptExtra === 'function' ? options.promptExtra() : options.promptExtra);
  const promptOptions = () => ({ schema, state: options.getState(), app, messages: m, ...(extra() ? { extra: extra()! } : {}) });

  async function capture(opts?: CaptureOptions): Promise<ImageSource> {
    if (!options.capture) throw new Error('capture is not configured');
    await options.whenSettled?.();
    return options.capture(opts);
  }

  async function copy(text: string, what: 'prompt' | 'stateUpdate', message: string) {
    try {
      await copyText(text);
      synced = serialize(options.getState());
      update({ stale: false });
      emit({ type: 'copied', what, message });
      return true;
    } catch {
      emit({ type: 'error', message: m.copyFailed });
      return false;
    }
  }

  const bridge: AiBridge<S> = {
    schema,
    messages: m,

    apply(patch, source = 'api') {
      const { changes, applied, warnings } = normalizePatch(schema, patch, options.getState(), m);
      const keys = Object.keys(changes) as (keyof St & string)[];
      if (keys.length) {
        const prev = options.getState();
        const next = { ...prev, ...changes } as St;
        history.record(keys, prev, next);
        commit(next, changes);
      } else {
        synced = serialize(options.getState()); // 変えなかったが、AI はいまの設定を見て返答している
      }
      const message = [
        applied.length ? m.applied(applied.map((a) => `${a.label}: ${a.from} → ${a.to}`)) : m.nothingChanged,
        ...(warnings.length ? [m.warnings(warnings)] : []),
      ].join('\n');
      update({ stale: false });
      emit({ type: 'applied', source, applied, warnings, message });
      return { applied, warnings, changes, message };
    },

    applyText(text, source = 'paste') {
      let patch: Record<string, unknown>;
      try {
        patch = extractPatch(text, schema, { ...query, messages: m });
      } catch (e) {
        emit({ type: 'error', message: (e as Error).message });
        return null;
      }
      try {
        return bridge.apply(patch, source);
      } catch (e) {
        emit({ type: 'error', message: (e as Error).message });
        return null;
      }
    },

    undo() {
      const result = history.undo(options.getState());
      if (!result) return null;
      const { patch, restored, skipped } = result;
      if (restored.length) {
        const next = { ...options.getState(), ...patch } as St;
        options.setState(next, patch);
      }
      const r = { restored: restored.map(labelOf), skipped: skipped.map(labelOf) };
      const message = [
        r.restored.length ? m.undone(r.restored) : m.nothingToUndo,
        ...(r.skipped.length ? [m.undoSkipped(r.skipped)] : []),
      ].join('\n');
      update({ stale: isStale() });
      emit({ type: 'undone', ...r, message });
      return r;
    },

    prompt: () => buildPrompt(promptOptions()),
    stateUpdate: () => buildStateUpdate(promptOptions()),
    spec: () => describeSchema(schema),
    exportState: () => exportState(schema, options.getState()),

    copyPrompt: () => copy(bridge.prompt(), 'prompt', m.copiedPrompt),
    copyStateUpdate: () => copy(bridge.stateUpdate(), 'stateUpdate', m.copiedStateUpdate),

    async copyImage() {
      try {
        await copyImage(capture());
        emit({ type: 'copied', what: 'image', message: m.copiedImage });
        return true;
      } catch {
        try {
          downloadImage(await capture(), options.imageFilename ?? 'preview.png');
          emit({ type: 'copied', what: 'image', message: m.savedImage });
          return true;
        } catch (e) {
          emit({ type: 'error', message: m.imageFailed((e as Error).message) });
          return false;
        }
      }
    },

    async share() {
      const text = bridge.prompt();
      // アプリによっては画像だけが届くので、依頼文はクリップボードにも入れておく
      const copied = copyText(text).then(() => true, () => false);
      let files: File[] = [];
      try {
        if (options.capture) {
          files = [new File([toBlob(await capture())], options.imageFilename ?? 'preview.png', { type: 'image/png' })];
        }
      } catch { /* 画像なしで共有する */ }
      const data: ShareData = files.length && navigator.canShare?.({ text, files }) ? { text, files } : { text };
      try {
        await navigator.share(data);
        synced = serialize(options.getState());
        update({ stale: false });
        emit({ type: 'copied', what: 'share', message: m.shared(await copied) });
        return true;
      } catch (e) {
        if ((e as Error).name !== 'AbortError') emit({ type: 'error', message: m.shareFailed((e as Error).message) });
        return false;
      }
    },

    canShare,

    markSynced() {
      synced = serialize(options.getState());
      update({ stale: false });
    },

    notifyStateChanged() {
      update({ stale: isStale() });
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },

    getSnapshot: () => snapshot,

    expose(name = 'aiBridge', { announce = true } = {}) {
      const settled = async (r: object) => {
        const s = await options.whenSettled?.();
        return { ...r, ...(s && typeof s === 'object' ? s : {}) };
      };
      const api: AgentApi = {
        help: `API to change the settings of "${app.name}". get() returns the current settings, spec() lists the settings you can change, `
          + 'set({ ...only the keys to change }) validates and applies them (values out of range are clamped and reported in warnings; it waits until the result is ready), '
          + `undo() reverts the last set, link() returns a URL that opens the current settings${options.capture ? ', preview() returns a PNG data URL of the result' : ''}`
          + `${options.actions ? `, other functions: ${Object.keys(options.actions).join(', ')}` : ''}.`,
        get: () => bridge.exportState(),
        spec: () => bridge.spec(),
        set: async (patch) => {
          const { applied, warnings } = bridge.apply(patch, 'agent');
          return settled({ applied, warnings });
        },
        undo: async () => settled({ undone: bridge.undo() }),
        prompt: () => bridge.prompt(),
        link: () => bridge.link(),
        ...(options.capture ? { preview: async (opts?: CaptureOptions) => toDataUrl(await capture(opts)) } : {}),
        ...options.actions,
      };
      exposedName = name;
      const w = globalThis as unknown as Record<string, unknown>;
      w[name] = api;
      if (announce) console.info(`[ai-bridge] AI agents can change the settings with window.${name} (see ${name}.help)`);
      return () => { if (w[name] === api) delete w[name]; };
    },

    readUrl({ href = location.href, clean = true } = {}) {
      const url = new URL(href);
      const names = [...new Set(url.searchParams.keys())].filter((n) => isSettingParam(schema, n, query));
      if (!names.length) return null;
      const params = new URLSearchParams(url.searchParams);
      if (clean && href === location.href) {
        for (const n of names) url.searchParams.delete(n);
        replaceUrl(url);
      }
      try {
        return bridge.apply(parseQuery(schema, params, query), 'url');
      } catch (e) {
        emit({ type: 'error', message: m.urlFailed((e as Error).message) });
        return null;
      }
    },

    link: (opts) => buildLink(schema, options.getState(), { ...query, ...opts }),

    llmsTxt: (opts) => buildLlmsTxt({ schema, app, globalName: exposedName, query, hasPreview: !!options.capture, ...opts }),
  };
  return bridge;
}

function replaceUrl(url: URL) {
  try { window.history.replaceState(window.history.state, '', url); } catch { /* 消せなくても動作には影響しない */ }
}

async function toDataUrl(img: ImageSource): Promise<string> {
  if (typeof img === 'string') return img;
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(img);
  });
}

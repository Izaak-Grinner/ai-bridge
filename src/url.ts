// URL で設定を渡す: ?s=<JSON> か、項目ごとのパラメーター (?text=ねこ&size=20、別名も可)
//   JavaScript を実行できない AI エージェントや、AI が返すリンク・共有リンク用

import { exportState } from './prompt.js';
import { resolveKey, type AnySchema, type StateOf } from './schema.js';
import { isPlainObject, sameJson } from './util.js';

export interface QueryOptions {
  /** 設定の JSON を丸ごと入れるパラメーター名 (既定 "s") */
  jsonParam?: string;
}

/** URL のパラメーターが設定にあたるか (JSON のパラメーターか、項目名・別名) */
export function isSettingParam(schema: AnySchema, name: string, { jsonParam = 's' }: QueryOptions = {}): boolean {
  return name === jsonParam || resolveKey(schema, name) !== null;
}

/**
 * URL のパラメーターから設定 (patch) を取り出す。値は文字列のまま返す (数値・色などは normalizePatch で直す)。
 * 設定にあたらないパラメーターは無視する
 */
export function parseQuery(schema: AnySchema, params: URLSearchParams, { jsonParam = 's' }: QueryOptions = {}): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const json = params.get(jsonParam);
  if (json !== null) {
    const v: unknown = JSON.parse(json);
    if (!isPlainObject(v)) throw new Error(`${jsonParam} must be a JSON object`);
    Object.assign(patch, v);
  }
  for (const [name, raw] of params) {
    if (name === jsonParam) continue;
    const key = resolveKey(schema, name);
    const f = key ? schema.fields[key] : undefined;
    if (!key || !f) continue;
    if (f.type === 'custom') {
      patch[key] = f.fromQuery ? f.fromQuery(raw) : /^\s*[[{"]/.test(raw) ? JSON.parse(raw) : raw;
    } else if (f.type === 'string' && f.multiline) {
      patch[key] = raw.replace(/\\n/g, '\n'); // URL を手で書く AI のために \n も改行にする
    } else {
      patch[key] = raw;
    }
  }
  return patch;
}

export interface LinkOptions<S extends AnySchema> extends QueryOptions {
  /** リンクの元の URL (既定は location のパス) */
  base?: string | URL;
  /** これと同じ値の項目は省く (既定値を渡すと短くなる) */
  defaults?: Partial<StateOf<S>>;
  /** 別名があれば別名を使う */
  useAliases?: boolean;
}

/** いまの設定を開くリンク */
export function buildLink<S extends AnySchema>(schema: S, state: StateOf<S>, opts: LinkOptions<S> = {}): string {
  const base = opts.base ?? (typeof location !== 'undefined' ? location.origin + location.pathname : 'http://localhost/');
  const url = new URL(base);
  const exported = exportState(schema, state);
  const defaults = opts.defaults ? exportState(schema, { ...state, ...opts.defaults }) : {};
  for (const [key, v] of Object.entries(exported)) {
    if (opts.defaults && key in opts.defaults && sameJson(v, defaults[key])) continue;
    const f = schema.fields[key]!;
    const name = opts.useAliases && f.alias ? f.alias : key;
    const value = f.type === 'custom'
      ? (f.toQuery ? f.toQuery((state as Record<string, unknown>)[key]) : JSON.stringify(v))
      : String(v);
    url.searchParams.set(name, value);
  }
  return url.href;
}

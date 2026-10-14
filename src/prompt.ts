// AI に見せる「設定できる項目」の説明と、チャット型 AI に貼る依頼文

import { ja, type AppInfo, type Messages } from './messages.js';
import type { AnySchema, StateOf } from './schema.js';

/** 設定できる項目の説明 (エージェントの spec() でも返す) */
export interface ParamSpec {
  key: string;
  alias?: string;
  type: 'number' | 'choice' | 'string' | 'color' | 'boolean' | 'custom';
  label: string;
  description?: string;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  values?: Record<string, string>;
  maxLength?: number;
  multiline?: boolean;
  /** custom の値の形 */
  format?: string;
}

export function describeSchema(schema: AnySchema): ParamSpec[] {
  return Object.entries(schema.fields).map(([key, f]) => {
    const p: ParamSpec = { key, type: f.type, label: f.label };
    if (f.alias) p.alias = f.alias;
    if (f.description) p.description = f.description;
    if (f.type === 'number') Object.assign(p, pick(f, ['min', 'max', 'step', 'unit']));
    if (f.type === 'choice') p.values = { ...(f.values as Record<string, string>) };
    if (f.type === 'string') Object.assign(p, pick(f, ['maxLength', 'multiline']));
    if (f.type === 'custom') p.format = f.format;
    return p;
  });
}

function pick<T extends object, K extends keyof T>(o: T, keys: K[]): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return out;
}

/** AI に渡す形の state (スキーマにない値は省き、custom は export で変換する) */
export function exportState<S extends AnySchema>(schema: S, state: StateOf<S>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, f] of Object.entries(schema.fields)) {
    const v = (state as Record<string, unknown>)[key];
    const value = f.type === 'custom' && f.export ? f.export(v) : v;
    if (value !== undefined) out[key] = value;
  }
  return out;
}

export interface PromptOptions<S extends AnySchema> {
  schema: S;
  state: StateOf<S>;
  app: AppInfo;
  /** アプリ固有の補足 (使えるフォントの一覧など)。「設定できる項目」のあとに入る */
  extra?: string;
  messages?: Messages;
}

/** チャット型 AI に貼る依頼文 (最後の「私の希望」の下に、利用者が希望を書く) */
export function buildPrompt<S extends AnySchema>({ schema, state, app, extra, messages = ja }: PromptOptions<S>): string {
  return messages.prompt({ app, params: describeSchema(schema), state: exportState(schema, state), ...(extra ? { extra } : {}) });
}

/** 2 回目以降に貼る「いまの設定だけ」(画面で設定を変えたあと、AI の知っている設定をそろえる) */
export function buildStateUpdate<S extends AnySchema>({ schema, state, app, messages = ja }: PromptOptions<S>): string {
  return messages.stateUpdate({ app, params: describeSchema(schema), state: exportState(schema, state) });
}

// AI から来た設定 (変更する項目だけの JSON) を検証して、state に入れられる形にする
//   数値は範囲に丸める / 選択肢は既知の値だけ / 色は #rrggbb / 知らない項目は無視。
//   丸め・無視したことは warnings で返し、AI と利用者に伝える

import { ja, type Messages } from './messages.js';
import { resolveKey, type CustomField, type Field, type AnySchema, type StateOf } from './schema.js';
import { isPlainObject, sameJson, snapToStep, toHex } from './util.js';

export interface AppliedChange {
  key: string;
  label: string;
  from: string;
  to: string;
}

export interface NormalizeResult<St> {
  /** state に上書きする値 (変わる項目だけ) */
  changes: Partial<St>;
  /** 変わった項目 */
  applied: AppliedChange[];
  /** 丸めた・無視した項目の説明 */
  warnings: string[];
}

class Rejected extends Error {}

/** 2 つの値が同じか (custom は equals、それ以外は JSON で比べる) */
export function fieldEquals(f: Field | undefined, a: unknown, b: unknown): boolean {
  if (f?.type === 'custom' && f.equals) return f.equals(a, b);
  return sameJson(a, b);
}

/** 結果の表示用の文字列 */
export function showValue(f: Field, v: unknown, m: Messages = ja): string {
  switch (f.type) {
    case 'number': return `${v}${f.unit ?? ''}`;
    case 'choice': return (f.values as Record<string, string>)[String(v)] ?? String(v);
    case 'string': return m.quote(String(v));
    case 'boolean': return v ? m.yes : m.no;
    case 'custom': return f.show ? f.show(v) : JSON.stringify(v);
    default: return String(v);
  }
}

export function normalizePatch<S extends AnySchema>(
  schema: S,
  patch: unknown,
  current: StateOf<S>,
  m: Messages = ja,
): NormalizeResult<StateOf<S>> {
  if (typeof patch === 'string') patch = JSON.parse(patch);
  if (!isPlainObject(patch)) throw new Error(m.notObject);
  const cur = current as Record<string, unknown>;
  const changes: Record<string, unknown> = {};
  const warnings: string[] = [];
  const warn = (s: string) => { warnings.push(s); };

  // 別名を項目名にそろえる。custom は、ほかの項目の結果を見られるように後で検証する
  const entries: [string, Field, unknown][] = [];
  for (const [name, raw] of Object.entries(patch)) {
    const key = resolveKey(schema, name);
    const f = key ? schema.fields[key] : undefined;
    if (!key || !f) { warn(m.unknownKey(name)); continue; }
    entries.push([key, f, raw]);
  }
  entries.sort(([, a], [, b]) => Number(a.type === 'custom') - Number(b.type === 'custom'));

  for (const [key, f, raw] of entries) {
    const value = f.type === 'custom'
      ? normalizeCustom(key, f, raw, cur, changes, warn, m)
      : normalizeBuiltin(key, f, raw, warn, m);
    if (value === undefined) continue;
    if (fieldEquals(f, cur[key], value)) delete changes[key];
    else changes[key] = value;
  }

  // 項目どうしの整合
  if (schema.reconcile) {
    const extra = schema.reconcile({
      current, changes: changes as Partial<StateOf<S>>, draft: { ...cur, ...changes } as StateOf<S>, warn,
    } as never) as Record<string, unknown> | void;
    for (const [key, value] of Object.entries(extra ?? {})) {
      if (fieldEquals(schema.fields[key], cur[key], value)) delete changes[key];
      else changes[key] = value;
    }
  }

  const applied = Object.entries(changes).map(([key, to]) => {
    const f = schema.fields[key]!;
    return { key, label: f.label, from: showValue(f, cur[key], m), to: showValue(f, to, m) };
  });
  return { changes: changes as Partial<StateOf<S>>, applied, warnings };
}

// 組み込みの型の検証。使えなければ warnings に書いて undefined
function normalizeBuiltin(key: string, f: Exclude<Field, CustomField>, raw: unknown, warn: (s: string) => void, m: Messages): unknown {
  switch (f.type) {
    case 'number': {
      const v = typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : raw;
      if (typeof v !== 'number' || !Number.isFinite(v)) { warn(m.notNumber(f.label, key)); return undefined; }
      let out = Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, v));
      if (out !== v) warn(m.outOfRange(f.label, key, v, f.min, f.max, out));
      if (f.step) {
        const snapped = snapToStep(out, f.step, f.min ?? 0);
        if (snapped !== out) warn(m.snapped(f.label, key, out, f.step, snapped));
        out = snapped;
      }
      return out;
    }
    case 'choice': {
      const values = f.values as Record<string, string>;
      const s = String(raw);
      const hit = Object.hasOwn(values, s) ? s
        : Object.keys(values).find((v) => v.toLowerCase() === s.toLowerCase())
          ?? Object.keys(values).find((v) => values[v] === s); // 画面での呼び名で来たとき
      if (hit === undefined || raw == null || typeof raw === 'object') { warn(m.badChoice(f.label, key, raw, Object.keys(values))); return undefined; }
      return hit;
    }
    case 'string': {
      if (typeof raw !== 'string' && typeof raw !== 'number') { warn(m.empty(f.label, key)); return undefined; }
      let s = String(raw).replace(/\r\n?/g, '\n');
      if (!f.multiline && s.includes('\n')) { s = s.replace(/\n/g, ' '); warn(m.noNewline(f.label, key)); }
      if (!f.allowEmpty && !s.trim()) { warn(m.empty(f.label, key)); return undefined; }
      if (f.maxLength !== undefined && [...s].length > f.maxLength) {
        s = [...s].slice(0, f.maxLength).join('');
        warn(m.tooLong(f.label, key, f.maxLength));
      }
      return s;
    }
    case 'color': {
      const hex = toHex(raw);
      if (!hex) { warn(m.badColor(f.label, key, raw)); return undefined; }
      return hex;
    }
    case 'boolean': {
      if (raw === true || raw === 'true' || raw === 1 || raw === '1') return true;
      if (raw === false || raw === 'false' || raw === 0 || raw === '0') return false;
      warn(m.badBoolean(f.label, key, raw));
      return undefined;
    }
  }
}

function normalizeCustom(
  key: string, f: CustomField, raw: unknown,
  current: Record<string, unknown>, changes: Record<string, unknown>,
  warn: (s: string) => void, m: Messages,
): unknown {
  try {
    return f.normalize(raw, {
      current,
      draft: { ...current, ...changes },
      warn: (s) => warn(m.rejected(f.label, key, s)),
      reject: (s) => { throw new Rejected(s); },
    });
  } catch (e) {
    if (e instanceof Rejected) { warn(m.rejected(f.label, key, e.message)); return undefined; }
    throw e;
  }
}

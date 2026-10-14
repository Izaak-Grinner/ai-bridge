export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

export const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** "#rrggbb" にする ("rrggbb"・"#rgb" も受け付ける)。だめなら null */
export function toHex(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^#?([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m?.[1]) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toLowerCase()}`;
}

/** structuredClone できない値 (関数など) はそのまま返す */
export function clone<T>(v: T): T {
  try {
    return structuredClone(v);
  } catch {
    return v;
  }
}

/** base から step 刻みの、いちばん近い値 (小数の誤差は刻みの桁数で落とす) */
export function snapToStep(v: number, step: number, base: number): number {
  const digits = Math.max(...[step, base].map((n) => (String(n).split('.')[1] ?? '').length));
  return Number((base + Math.round((v - base) / step) * step).toFixed(Math.min(digits, 12)));
}

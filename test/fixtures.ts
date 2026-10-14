import { defineSchema, field, type StateOf } from '../src/index.js';

// キーホルダーアプリに近い形のスキーマ (文字列と、文字ごとの色が結びついている)
export const schema = defineSchema({
  fields: {
    text: field.string({ label: '文字', maxLength: 10, multiline: true, alias: 't' }),
    size: field.number({ label: '大きさ', min: 5, max: 60, step: 0.5, unit: 'mm' }),
    plate: field.choice({ label: '枠の形', values: { outline: '文字の周り', rect: '四角' } }),
    color: field.color({ label: '文字の色', alias: 'tc' }),
    ring: field.boolean({ label: 'リング' }),
    charColors: field.custom<(string | null)[]>({
      label: '文字ごとの色',
      alias: 'cc',
      format: '{"文字": "#rrggbb"} か配列',
      normalize(raw, ctx) {
        const text = [...String(ctx.draft.text)];
        if (Array.isArray(raw)) return text.map((_, i) => (typeof raw[i] === 'string' ? raw[i] : null));
        if (!raw || typeof raw !== 'object') return ctx.reject('配列か {"文字": 色} にしてください');
        const base = (ctx.draft.charColors as (string | null)[]) ?? [];
        const out = text.map((_, i) => base[i] ?? null);
        for (const [ch, c] of Object.entries(raw)) {
          let hit = false;
          text.forEach((t, i) => { if (t === ch) { out[i] = c as string; hit = true; } });
          if (!hit) ctx.warn(`「${ch}」はない`);
        }
        return out;
      },
      equals: (a, b) => JSON.stringify(a.map((v) => v ?? null)) === JSON.stringify(b.map((v) => v ?? null)),
      toQuery: (v) => v.map((c) => c ?? '').join(','),
      fromQuery: (raw) => raw.split(',').map((c) => c || null),
    }),
  },
  groups: [['text', 'charColors']],
  reconcile({ current, changes, draft }) {
    // 文字数が変わったら、文字ごとの色を消す
    if ('text' in changes && !('charColors' in changes) && [...current.text].length !== [...draft.text].length) {
      return { charColors: [] };
    }
  },
});

export type State = StateOf<typeof schema>;

export const initial = (): State => ({
  text: 'ねこ',
  size: 15,
  plate: 'outline',
  color: '#e0464d',
  ring: true,
  charColors: [],
});

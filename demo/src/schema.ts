import { defineSchema, field, type StateOf } from 'ai-bridge';

// AI に触らせてよい項目
export const schema = defineSchema({
  fields: {
    name: field.string({ label: '名前', maxLength: 20, alias: 'n' }),
    title: field.string({ label: '肩書き', maxLength: 30, allowEmpty: true }),
    fontSize: field.number({ label: '名前の大きさ', min: 16, max: 72, step: 1, unit: 'px', alias: 'fs' }),
    shape: field.choice({ label: '形', values: { rect: '四角', round: '角丸', pill: 'カプセル' } }),
    bgColor: field.color({ label: '背景の色', alias: 'bg' }),
    textColor: field.color({ label: '文字の色', alias: 'tc' }),
    border: field.boolean({ label: 'フチ', description: '名札のふちに線を引く' }),
    tags: field.custom<string[]>({
      label: 'タグ',
      format: '文字列の配列 (5 個まで、1 つ 10 文字まで)',
      normalize(raw, ctx) {
        const list = typeof raw === 'string' ? raw.split(',') : raw;
        if (!Array.isArray(list)) return ctx.reject('文字列の配列にしてください');
        const tags = list.map((t) => String(t).trim()).filter(Boolean);
        if (tags.length > 5) ctx.warn('5 個までにしました');
        return tags.slice(0, 5).map((t) => [...t].slice(0, 10).join(''));
      },
      show: (v) => v.join(', ') || 'なし',
      toQuery: (v) => v.join(','),
    }),
  },
});

export type NameTagState = StateOf<typeof schema>;

export const DEFAULTS: NameTagState = {
  name: 'ハシビロコウ',
  title: '動かない鳥',
  fontSize: 40,
  shape: 'round',
  bgColor: '#fff4d6',
  textColor: '#333333',
  border: true,
  tags: ['じっと待つ', '大きい'],
};

import { describe, expectTypeOf, it } from 'vitest';
import { defineSchema, type StateOf } from '../src/index.js';

describe('型推論', () => {
  it('ヘルパーを使わずに書いても、選択肢の値が推論される', () => {
    const s = defineSchema({
      fields: {
        shape: { type: 'choice', label: '形', values: { rect: '四角', pill: 'カプセル' } },
        size: { type: 'number', label: '大きさ', min: 1 },
        on: { type: 'boolean', label: 'オン' },
      },
    });
    expectTypeOf<StateOf<typeof s>>().toEqualTypeOf<{ shape: 'rect' | 'pill'; size: number; on: boolean }>();
  });
});

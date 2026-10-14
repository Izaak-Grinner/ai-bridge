// AI の返答から設定 (変更する項目だけの JSON) を取り出す

import { ja, type Messages } from './messages.js';
import type { AnySchema } from './schema.js';
import { parseQuery, type QueryOptions } from './url.js';
import { isPlainObject } from './util.js';

/**
 * ```json ブロックがあれば最後のもの、なければ最初の { から最後の } まで。
 * schema を渡すと、設定付きの URL (?s=… や ?size=20&…) も読む。見つからなければ例外
 */
export function extractPatch(text: string, schema?: AnySchema, opts: QueryOptions & { messages?: Messages } = {}): Record<string, unknown> {
  const blocks = [...text.matchAll(/```[a-z]*\s*([\s\S]*?)```/gi)].map((m) => m[1] ?? '').reverse();
  const candidates = blocks.length ? blocks : [text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)];
  for (const c of candidates) {
    try {
      const v: unknown = JSON.parse(c);
      if (isPlainObject(v)) return v;
    } catch { /* 次の候補へ */ }
  }
  if (schema) {
    for (const [, query] of text.matchAll(/\?([^\s<>"'`)]+)/g)) {
      try {
        const patch = parseQuery(schema, new URLSearchParams(query), opts);
        if (Object.keys(patch).length) return patch;
      } catch { /* 次の候補へ */ }
    }
  }
  throw new Error((opts.messages ?? ja).noPatch);
}

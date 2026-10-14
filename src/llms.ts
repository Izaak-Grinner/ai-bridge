// AI エージェント向けの説明 (llms.txt) をスキーマから作る
//   エージェントは英語の説明がいちばん確実なので英語で書く (項目の呼び名はアプリのまま)

import type { AppInfo } from './messages.js';
import { describeSchema, type ParamSpec } from './prompt.js';
import type { AnySchema } from './schema.js';
import type { QueryOptions } from './url.js';

export interface LlmsTxtOptions {
  schema: AnySchema;
  app: AppInfo;
  /** window に置いた API の名前 */
  globalName: string;
  /** アプリの URL (URL の例に使う) */
  url?: string;
  query?: QueryOptions;
  /** preview() があるか */
  hasPreview?: boolean;
  /** actions の説明 (名前 → 説明) */
  actions?: Record<string, string>;
}

function line(p: ParamSpec): string {
  const name = `\`${p.key}\`${p.alias ? ` (alias \`${p.alias}\`)` : ''}`;
  const desc = [p.label, p.description].filter(Boolean).join('. ');
  switch (p.type) {
    case 'number': return `- ${name}: number, ${p.min ?? '-∞'} to ${p.max ?? '∞'}${p.unit ? ` ${p.unit}` : ''}${p.step ? `, step ${p.step}` : ''} — ${desc}`;
    case 'choice': return `- ${name}: one of ${Object.entries(p.values ?? {}).map(([v, l]) => `"${v}" (${l})`).join(', ')} — ${desc}`;
    case 'color': return `- ${name}: color "#rrggbb" — ${desc}`;
    case 'boolean': return `- ${name}: true / false — ${desc}`;
    case 'string': return `- ${name}: string${p.maxLength ? ` (max ${p.maxLength} characters)` : ''}${p.multiline ? ', "\\n" for line breaks' : ''} — ${desc}`;
    default: return `- ${name}: ${p.format} — ${desc}`;
  }
}

export function buildLlmsTxt({ schema, app, globalName: g, url, query, hasPreview, actions }: LlmsTxtOptions): string {
  const params = describeSchema(schema);
  const json = query?.jsonParam ?? 's';
  const base = url ?? 'https://example.com/';
  const example = params.slice(0, 2).map((p) => {
    const v = p.type === 'number' ? (p.max ?? p.min ?? 1) : p.type === 'choice' ? Object.keys(p.values ?? {})[0] : p.type === 'color' ? 'ff0000' : p.type === 'boolean' ? 'true' : 'text';
    return `${p.key}=${encodeURIComponent(String(v))}`;
  }).join('&');
  return `# ${app.name}

> ${app.description ?? ''}

AI agents can change the settings directly with values, without operating the UI.
Every input is validated: out-of-range numbers are clamped, unknown keys are ignored, and both are reported in \`warnings\`.

## From JavaScript (with the page open)

- \`${g}.get()\` — current settings (JSON)
- \`${g}.spec()\` — settings you can change (key, meaning, unit, range, options)
- \`await ${g}.set({ ...only the keys to change })\` — validate and apply; waits until the result is ready and returns \`{ applied, warnings, ... }\`
- \`await ${g}.undo()\` — revert the last \`set\` (only the keys it changed and that were not changed by hand afterwards)${hasPreview ? `\n- \`await ${g}.preview()\` — PNG data URL of the result` : ''}
- \`${g}.link()\` — URL that opens the current settings
- \`${g}.prompt()\` — a prompt for chat AIs (settings description + current settings)${Object.entries(actions ?? {}).map(([name, d]) => `\n- \`${g}.${name}()\` — ${d}`).join('')}

## With the URL (when you cannot run JavaScript)

Open the app with settings as query parameters. The parameters are removed from the URL after they are read.

- Example: \`${base}?${example}\`
- Colors may omit "#" (\`ff0000\`). Custom values may be JSON.
- Or pass the whole JSON: \`?${json}=<URL-encoded JSON>\`

## Settings

${params.map(line).join('\n')}
`;
}

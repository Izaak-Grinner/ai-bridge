// 利用者・AI に見せる文言 (日本語 / 英語)。createAiBridge({ messages }) で一部だけ差し替えられる

import type { ParamSpec } from './prompt.js';

export interface PromptInput {
  app: AppInfo;
  params: ParamSpec[];
  /** AI に渡す形のいまの state */
  state: Record<string, unknown>;
  /** アプリ固有の補足 (使えるフォントの一覧など) */
  extra?: string;
}

export interface AppInfo {
  /** アプリの名前 */
  name: string;
  /** 何を作るアプリか (AI が希望を設定に結びつけるための説明) */
  description?: string;
}

export interface Messages {
  notObject: string;
  notNumber(label: string, key: string): string;
  outOfRange(label: string, key: string, value: number, min: number | undefined, max: number | undefined, to: number): string;
  snapped(label: string, key: string, value: number, step: number, to: number): string;
  badChoice(label: string, key: string, raw: unknown, values: string[]): string;
  empty(label: string, key: string): string;
  tooLong(label: string, key: string, max: number): string;
  noNewline(label: string, key: string): string;
  badColor(label: string, key: string, raw: unknown): string;
  badBoolean(label: string, key: string, raw: unknown): string;
  unknownKey(name: string): string;
  rejected(label: string, key: string, reason: string): string;
  quote(text: string): string;
  yes: string;
  no: string;
  noPatch: string;
  /** 結果の表示 */
  applied(lines: string[]): string;
  nothingChanged: string;
  warnings(lines: string[]): string;
  undone(labels: string[]): string;
  nothingToUndo: string;
  undoSkipped(labels: string[]): string;
  copiedPrompt: string;
  copiedStateUpdate: string;
  copiedImage: string;
  savedImage: string;
  shared(alsoCopied: boolean): string;
  copyFailed: string;
  imageFailed(reason: string): string;
  shareFailed(reason: string): string;
  urlFailed(reason: string): string;
  /** チャット型 AI に貼る依頼文 */
  prompt(input: PromptInput): string;
  /** 2 回目以降に貼る「いまの設定だけ」 */
  stateUpdate(input: PromptInput): string;
  /** 依頼文の「設定できる項目」の 1 行 */
  paramLine(p: ParamSpec): string;
}

const list = (lines: string[]) => lines.map((s) => `・${s}`).join('\n');
const range = (min?: number, max?: number) => `${min ?? ''}〜${max ?? ''}`;

export const ja: Messages = {
  notObject: '設定は {"項目": 値} の形の JSON にしてください',
  notNumber: (label, key) => `${label} (${key}): 数値ではないので無視しました`,
  outOfRange: (label, key, v, min, max, to) => `${label} (${key}): ${v} は範囲 (${range(min, max)}) の外なので ${to} にしました`,
  snapped: (label, key, v, step, to) => `${label} (${key}): ${v} を ${step} 刻みの ${to} にしました`,
  badChoice: (label, key, raw, values) => `${label} (${key}): "${String(raw)}" は選べないので無視しました (${values.join(' / ')})`,
  empty: (label, key) => `${label} (${key}): 空なので無視しました`,
  tooLong: (label, key, max) => `${label} (${key}): 長すぎるので ${max} 文字までにしました`,
  noNewline: (label, key) => `${label} (${key}): 改行は使えないので空白にしました`,
  badColor: (label, key, raw) => `${label} (${key}): "${String(raw)}" は #rrggbb の形ではないので無視しました`,
  badBoolean: (label, key, raw) => `${label} (${key}): "${String(raw)}" は true / false ではないので無視しました`,
  unknownKey: (name) => `"${name}" は設定できる項目ではないので無視しました`,
  rejected: (label, key, reason) => `${label} (${key}): ${reason}`,
  quote: (t) => `「${t}」`,
  yes: 'はい',
  no: 'いいえ',
  noPatch: '返答の中に設定 (JSON) が見つかりませんでした',
  applied: (lines) => `反映しました:\n${list(lines)}`,
  nothingChanged: '変わった項目はありませんでした',
  warnings: (lines) => `注意:\n${list(lines)}`,
  undone: (labels) => `AI で変える前に戻しました: ${labels.join('、')}`,
  nothingToUndo: '戻す項目はありませんでした',
  undoSkipped: (labels) => `AI のあとに画面で変えたので、そのままにしました: ${labels.join('、')}`,
  copiedPrompt: '依頼文をコピーしました。AI のチャットに貼り付けて、最後に希望を書いてください',
  copiedStateUpdate: 'いまの設定をコピーしました。同じチャットに貼り付けて、続けて希望を書いてください',
  copiedImage: 'プレビュー画像をコピーしました。AI のチャットに貼り付けてください',
  savedImage: '画像をコピーできなかったので、ファイルとして保存しました。AI のチャットに添付してください',
  shared: (copied) => `AI のアプリに送りました。${copied ? '依頼文が届いていなければ貼り付けてください (コピー済み)。' : ''}AI の返答は貼り付け欄へ`,
  copyFailed: 'コピーできませんでした (ブラウザがクリップボードへの書き込みを許可していません)',
  imageFailed: (r) => `画像を作れませんでした: ${r}`,
  shareFailed: (r) => `共有できませんでした: ${r}`,
  urlFailed: (r) => `URL の設定を読めませんでした: ${r}`,
  paramLine: (p) => {
    const head = `- ${p.key}${p.alias ? ` (別名 ${p.alias})` : ''}: ${p.label}${p.description ? `。${p.description}` : ''}`;
    if (p.type === 'number') return `${head} (${range(p.min, p.max)}${p.unit ? ` ${p.unit}` : ''}${p.step ? `、${p.step} 刻み` : ''})`;
    if (p.type === 'choice') return `${head}。${Object.entries(p.values ?? {}).map(([v, l]) => `"${v}" (${l})`).join(' / ')}`;
    if (p.type === 'color') return `${head} ("#rrggbb")`;
    if (p.type === 'boolean') return `${head} (true / false)`;
    if (p.type === 'string') return `${head} (文字列${p.maxLength ? `、${p.maxLength} 文字まで` : ''}${p.multiline ? '、改行は \\n' : ''})`;
    return `${head} (${p.format})`;
  },
  prompt: ({ app, params, state, extra }) => `あなたは「${app.name}」というアプリの設定を調整するアシスタントです。${app.description ? `\n${app.description}` : ''}
下の「いまの設定」を、私の希望に合わせて変更してください。画像が添付されていれば、それがいまの見た目です。

## 返答のしかた
- 変更する項目だけを、\`\`\`json のコードブロック 1 つで返してください (例: ${exampleJson(params)})
- 値は「設定できる項目」の範囲・選択肢から選んでください
- コードブロックのあとに、何をなぜ変えたかを短く説明してください
- 私の希望があいまいなときは、案を 1 つに決めて返してください
- このあとも同じ形で何度かやりとりします。私が画面で設定を変えたときは、新しい「いまの設定」を送ります

## 設定できる項目
${params.map(ja.paramLine).join('\n')}
${extra ? `\n${extra}\n` : ''}
## いまの設定
\`\`\`json
${JSON.stringify(state, null, 2)}
\`\`\`

## 私の希望
`,
  stateUpdate: ({ state }) => `画面で設定を変えました。いまの設定は次のとおりです。これをもとに、さきほどと同じ形 (変更する項目だけの \`\`\`json) で返してください。

## いまの設定
\`\`\`json
${JSON.stringify(state, null, 2)}
\`\`\`

## 私の希望
`,
};

const listEn = (lines: string[]) => lines.map((s) => `- ${s}`).join('\n');
const rangeEn = (min?: number, max?: number) => `${min ?? ''}–${max ?? ''}`;

export const en: Messages = {
  notObject: 'Settings must be a JSON object like {"key": value}',
  notNumber: (label, key) => `${label} (${key}): not a number, ignored`,
  outOfRange: (label, key, v, min, max, to) => `${label} (${key}): ${v} is outside ${rangeEn(min, max)}, set to ${to}`,
  snapped: (label, key, v, step, to) => `${label} (${key}): rounded ${v} to ${to} (step ${step})`,
  badChoice: (label, key, raw, values) => `${label} (${key}): "${String(raw)}" is not an option, ignored (${values.join(' / ')})`,
  empty: (label, key) => `${label} (${key}): empty, ignored`,
  tooLong: (label, key, max) => `${label} (${key}): too long, cut to ${max} characters`,
  noNewline: (label, key) => `${label} (${key}): line breaks are not allowed, replaced with spaces`,
  badColor: (label, key, raw) => `${label} (${key}): "${String(raw)}" is not #rrggbb, ignored`,
  badBoolean: (label, key, raw) => `${label} (${key}): "${String(raw)}" is not true / false, ignored`,
  unknownKey: (name) => `"${name}" is not a setting, ignored`,
  rejected: (label, key, reason) => `${label} (${key}): ${reason}`,
  quote: (t) => `"${t}"`,
  yes: 'yes',
  no: 'no',
  noPatch: 'No settings (JSON) found in the reply',
  applied: (lines) => `Applied:\n${listEn(lines)}`,
  nothingChanged: 'Nothing changed',
  warnings: (lines) => `Notes:\n${listEn(lines)}`,
  undone: (labels) => `Reverted: ${labels.join(', ')}`,
  nothingToUndo: 'Nothing to revert',
  undoSkipped: (labels) => `Kept (changed by hand after the AI): ${labels.join(', ')}`,
  copiedPrompt: 'Copied the prompt. Paste it into your AI chat and add your request at the end',
  copiedStateUpdate: 'Copied the current settings. Paste them into the same chat and continue',
  copiedImage: 'Copied the preview image. Paste it into your AI chat',
  savedImage: 'Could not copy the image, so it was saved as a file. Attach it in your AI chat',
  shared: (copied) => `Sent to the AI app.${copied ? ' If the prompt did not arrive, paste it (already copied).' : ''} Paste the reply back here`,
  copyFailed: 'Could not copy (the browser blocked clipboard access)',
  imageFailed: (r) => `Could not create the image: ${r}`,
  shareFailed: (r) => `Could not share: ${r}`,
  urlFailed: (r) => `Could not read the settings in the URL: ${r}`,
  paramLine: (p) => {
    const head = `- ${p.key}${p.alias ? ` (alias ${p.alias})` : ''}: ${p.label}${p.description ? `. ${p.description}` : ''}`;
    if (p.type === 'number') return `${head} (${rangeEn(p.min, p.max)}${p.unit ? ` ${p.unit}` : ''}${p.step ? `, step ${p.step}` : ''})`;
    if (p.type === 'choice') return `${head}. ${Object.entries(p.values ?? {}).map(([v, l]) => `"${v}" (${l})`).join(' / ')}`;
    if (p.type === 'color') return `${head} ("#rrggbb")`;
    if (p.type === 'boolean') return `${head} (true / false)`;
    if (p.type === 'string') return `${head} (string${p.maxLength ? `, up to ${p.maxLength} characters` : ''}${p.multiline ? ', \\n for line breaks' : ''})`;
    return `${head} (${p.format})`;
  },
  prompt: ({ app, params, state, extra }) => `You are an assistant that adjusts the settings of an app called "${app.name}".${app.description ? `\n${app.description}` : ''}
Change the "Current settings" below to match my request. If an image is attached, it shows how it looks now.

## How to reply
- Reply with only the keys you change, in a single \`\`\`json code block (e.g. ${exampleJson(params)})
- Pick values within the ranges and options listed in "Settings"
- After the code block, briefly explain what you changed and why
- If my request is vague, decide on one option and reply with it
- We will go back and forth like this a few times. When I change settings by hand, I will send the new "Current settings"

## Settings
${params.map(en.paramLine).join('\n')}
${extra ? `\n${extra}\n` : ''}
## Current settings
\`\`\`json
${JSON.stringify(state, null, 2)}
\`\`\`

## My request
`,
  stateUpdate: ({ state }) => `I changed the settings by hand. Here are the current settings. Continue from these and reply in the same way (only the changed keys, in a \`\`\`json block).

## Current settings
\`\`\`json
${JSON.stringify(state, null, 2)}
\`\`\`

## My request
`,
};

// 例の JSON (最初の数値の項目と選択肢の項目から作る)
function exampleJson(params: ParamSpec[]): string {
  const example: Record<string, unknown> = {};
  const num = params.find((p) => p.type === 'number');
  const choice = params.find((p) => p.type === 'choice');
  if (num) example[num.key] = num.max ?? num.min ?? 1;
  if (choice) example[choice.key] = Object.keys(choice.values ?? {}).at(-1);
  if (!num && !choice && params[0]) example[params[0].key] = '...';
  return JSON.stringify(example);
}

export const locales = { ja, en };
export type Locale = keyof typeof locales;

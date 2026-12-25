# ai-bridge

利用者が自分の AI (ChatGPT・Gemini・Claude などのチャット、ブラウザを操作する AI エージェント) に、Web アプリの設定を変えてもらうための小さなライブラリ。
API キー・サーバー・MCP は使わない。静的サイトのままで動く。

- **チャット型**: 依頼文とプレビュー画像をコピー → AI の返答を貼り付けると反映
- **エージェント型**: `window.<名前>.set({...})` か、URL のパラメーター (`?size=20&shape=pill`)
- **安全に反映**: どの入口も、スキーマで検証してから反映する (範囲に丸める・知らない項目は無視・どちらも報告)。AI が変えた項目だけを取り消せる

デモ (名札メーカー): https://izaak-grinner.github.io/ai-bridge/

## 入れ方

npm には公開していない (npm の `ai-bridge` は別のライブラリ)。GitHub の Releases から入れる。pnpm なら `pnpm add <URL>`。

```bash
npm install https://github.com/Izaak-Grinner/ai-bridge/releases/download/v0.1.0/ai-bridge-0.1.0.tgz
```

## 構成

| パス | 内容 |
|---|---|
| `src/` | コア (TypeScript、依存なし) |
| `src/react/` | React フック `useAiBridge` (`ai-bridge/react`) |
| `test/` | Vitest (jsdom) |
| `demo/` | Vite + React + TS のデモ「名札メーカー」(`../src` をそのまま使う) |

```bash
pnpm install
pnpm test        # テスト
pnpm typecheck   # 型チェック (テストの型の検査も含む)
pnpm build       # dist/ (ESM + .d.ts)
pnpm demo        # デモ http://localhost:5173/
```

## 使い方 (React)

```tsx
import { defineSchema, field, type StateOf } from 'ai-bridge';
import { useAiBridge } from 'ai-bridge/react';

// AI に触らせてよい項目
const schema = defineSchema({
  fields: {
    name: field.string({ label: '名前', maxLength: 20 }),
    fontSize: field.number({ label: '名前の大きさ', min: 16, max: 72, step: 1, unit: 'px' }),
    shape: field.choice({ label: '形', values: { rect: '四角', pill: 'カプセル' } }),
    bgColor: field.color({ label: '背景の色', alias: 'bg' }),
  },
});
type State = StateOf<typeof schema>; // { name: string; fontSize: number; shape: 'rect' | 'pill'; bgColor: string }

function App() {
  const [state, setState] = useState<State>(initial);
  const ai = useAiBridge({
    schema, state, setState,
    app: { name: '名札メーカー', description: '名札の画像を作るアプリです。' },
    capture: () => svgToPng(svgRef.current!), // プレビュー画像 (PNG の data URL か Blob)。省略可
  });
  return (
    <>
      <button onClick={ai.copyPrompt}>依頼文をコピー</button>
      <button onClick={ai.copyImage}>画像をコピー</button>
      <textarea onPaste={ai.handlePaste} placeholder="AI の返答を貼り付け" />
      <button onClick={ai.undo} disabled={!ai.canUndo}>元に戻す</button>
      <button onClick={ai.copyStateUpdate}>いまの設定をコピー</button>
      {ai.stale && <p>画面で設定を変えました。「いまの設定をコピー」を AI に貼ってください</p>}
      {ai.last && <p>{ai.last.message}</p>}
    </>
  );
}
```

- `useAiBridge` は既定で `window.aiBridge` にエージェント向け API を置き (`expose: '名前' | false`)、最初に URL の設定を読む (`readUrl: false` で止める)
- state にスキーマ以外の値が混ざっていてもよい (反映は `{ ...state, ...変更 }`)
- UI は持たない (headless)。結果の文は `ai.last.message`

## 使い方 (フレームワークなし)

```ts
import { createAiBridge } from 'ai-bridge';

const bridge = createAiBridge({
  schema,
  app: { name: '名札メーカー' },
  getState: () => state,
  setState: (next) => { state = next; render(); },
  whenSettled: () => waitForRender(), // 反映が非同期なら。返したオブジェクトはエージェントの set() の結果に混ざる
});
bridge.expose('nameTag');
bridge.readUrl();
textarea.addEventListener('paste', (e) => bridge.applyText(e.clipboardData.getData('text/plain')));
bridge.subscribe(() => showResult(bridge.getSnapshot()));
// 画面で値を変えたら
bridge.notifyStateChanged();
```

## スキーマ

| 項目 | 値 | 検証 |
|---|---|---|
| `field.number({ min, max, step, unit })` | number | 範囲に丸める・刻みに合わせる (どちらも報告)。`"20"` も受け付ける |
| `field.choice({ values: { 値: 呼び名 } })` | 値のユニオン型 | 値・大文字小文字違い・呼び名を受け付ける |
| `field.string({ maxLength, allowEmpty, multiline })` | string | 長さを切る・空を無視・改行を空白に (multiline でなければ) |
| `field.color()` | `#rrggbb` | `rrggbb`・`#rgb` も直す |
| `field.boolean()` | boolean | `"true"`・`1` なども受け付ける |
| `field.custom<T>({ format, normalize, equals?, show?, export?, fromQuery?, toQuery? })` | T | `normalize(raw, ctx)` で検証。`ctx.draft` でほかの項目の結果を見られる。`ctx.reject()` で無視、`ctx.warn()` で報告 |

共通: `label` (画面での呼び名)、`description` (AI 向けの補足)、`alias` (URL の短い別名)。

- `groups: [['text', 'charColors']]` … 結びついていて、まとめて取り消す項目
- `reconcile({ current, changes, draft })` … 項目どうしの整合をとる追加の変更 (例: 文字数が変わったら文字ごとの色を消す)

## エージェント向け

`bridge.expose('nameTag')` で `window.nameTag` に置く API:

- `get()` / `spec()` / `await set({...})` / `await undo()` / `link()` / `prompt()`
- `await preview()` … `capture` があるとき。PNG の data URL
- `actions` に渡した関数 (例: `download`)

URL: `?name=ねこ&bg=ffd6e7` (項目名か別名) か `?s=<JSON>`。読んだパラメーターは URL から消す。
`bridge.llmsTxt({ url })` で、これらを説明する llms.txt の文面を作れる。

## 文言

`locale: 'ja' | 'en'` (既定 ja)。`messages: { ... }` で一部だけ差し替えられる (依頼文のテンプレートも含む)。

## 方針

- MCP / WebMCP は使わない (静的サイトのまま、運営側の費用ゼロ)。将来 WebMCP が使えるようになったら、同じスキーマからツールを登録するアダプターを足す
- 名前に「MCP」「WebMCP」を入れない

## これから

- [ ] ChatGPT・Gemini・Claude との往復を実機で確かめる (依頼文が通るか、返答の形が守られるか)
- [ ] 依頼文と画像をまとめてコピー (ClipboardItem に text/plain と image/png。貼り先の対応を確認してから)
- [ ] script タグ版 (IIFE)・既定の UI 部品
- [ ] WebMCP のアダプター (`document.modelContext` があるときだけ)

## ライセンス

[MIT](LICENSE)

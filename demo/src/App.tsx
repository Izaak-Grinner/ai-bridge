import { useRef, useState } from 'react';
import { useAiBridge } from 'ai-bridge/react';
import { DEFAULTS, schema, type NameTagState } from './schema';
import { NameTag, svgToPng } from './NameTag';

export function App() {
  const [state, setState] = useState<NameTagState>(DEFAULTS);
  const svgRef = useRef<SVGSVGElement>(null);
  const set = <K extends keyof NameTagState>(key: K, value: NameTagState[K]) => setState((s) => ({ ...s, [key]: value }));

  const ai = useAiBridge({
    schema,
    state,
    setState,
    app: { name: '名札メーカー', description: '名前・肩書き・タグを書いた名札の画像を作るアプリです。' },
    capture: () => svgToPng(svgRef.current!),
    imageFilename: 'nametag.png',
    expose: 'nameTag',
  });

  return (
    <div className="layout">
      <aside>
        <h1>名札メーカー</h1>
        <label>名前<input value={state.name} onChange={(e) => set('name', e.target.value)} /></label>
        <label>肩書き<input value={state.title} onChange={(e) => set('title', e.target.value)} /></label>
        <label>名前の大きさ ({state.fontSize}px)
          <input type="range" min={16} max={72} value={state.fontSize} onChange={(e) => set('fontSize', Number(e.target.value))} />
        </label>
        <label>形
          <select value={state.shape} onChange={(e) => set('shape', e.target.value as NameTagState['shape'])}>
            {Object.entries(schema.fields.shape.values).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </label>
        <div className="row">
          <label>背景<input type="color" value={state.bgColor} onChange={(e) => set('bgColor', e.target.value)} /></label>
          <label>文字<input type="color" value={state.textColor} onChange={(e) => set('textColor', e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={state.border} onChange={(e) => set('border', e.target.checked)} />フチ</label>
        </div>
        <label>タグ (カンマ区切り)
          <input value={state.tags.join(',')} onChange={(e) => set('tags', e.target.value.split(',').map((t) => t.trim()).filter(Boolean))} />
        </label>

        <section className="ai">
          <h2>AI で調整</h2>
          <div className="buttons">
            <button onClick={ai.copyPrompt}>① 依頼文をコピー</button>
            <button onClick={ai.copyImage}>② 画像をコピー</button>
            {ai.canShare && <button onClick={ai.share}>AI のアプリに送る</button>}
          </div>
          <textarea placeholder="③ AI の返答をそのまま貼り付け (貼り付けると反映)" onPaste={ai.handlePaste} />
          <div className="buttons">
            <button onClick={ai.undo} disabled={!ai.canUndo}>元に戻す</button>
            <button onClick={ai.copyStateUpdate} className={ai.stale ? 'attention' : ''}>いまの設定をコピー</button>
          </div>
          {ai.stale && <p className="stale">画面で設定を変えました。続けて相談するときは「いまの設定をコピー」を貼ってください。</p>}
          {ai.last && <p className={ai.last.type === 'error' ? 'result err' : 'result'} role="status">{ai.last.message}</p>}
        </section>
      </aside>
      <main>
        <NameTag ref={svgRef} state={state} />
      </main>
    </div>
  );
}

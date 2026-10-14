// React から使う: useAiBridge
//   const ai = useAiBridge({ schema, state, setState, app: { name: '名札メーカー' } });
//   <button onClick={ai.copyPrompt}>依頼文をコピー</button>
//   <textarea onPaste={ai.handlePaste} />
//   {ai.last && <p>{ai.last.message}</p>}

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createAiBridge, type AiBridge, type AiBridgeOptions, type AiBridgeSnapshot, type ApplyResult } from '../bridge.js';
import type { AnySchema, StateOf } from '../schema.js';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface UseAiBridgeOptions<S extends AnySchema> extends Omit<AiBridgeOptions<S>, 'getState' | 'setState'> {
  /** いまの state (スキーマの項目を含むオブジェクト。ほかの値が混ざっていてもよい) */
  state: StateOf<S>;
  /** 検証済みの新しい state を受け取る。useState の setter をそのまま渡せる */
  setState(next: StateOf<S>): void;
  /** window に置くエージェント向け API の名前 (既定 "aiBridge")。false で置かない */
  expose?: string | false;
  /** 最初に URL の設定を読む (既定 true) */
  readUrl?: boolean;
}

export interface UseAiBridgeResult<S extends AnySchema> extends AiBridgeSnapshot {
  bridge: AiBridge<S>;
  apply: AiBridge<S>['apply'];
  applyText: AiBridge<S>['applyText'];
  undo: AiBridge<S>['undo'];
  copyPrompt: AiBridge<S>['copyPrompt'];
  copyStateUpdate: AiBridge<S>['copyStateUpdate'];
  copyImage: AiBridge<S>['copyImage'];
  share: AiBridge<S>['share'];
  /** 共有メニューで AI のアプリに渡せる (スマホ) */
  canShare: boolean;
  /** 貼り付け欄の onPaste に渡す。貼った文に設定があればすぐ反映する */
  handlePaste(e: { clipboardData: DataTransfer | null }): ApplyResult<StateOf<S>> | null;
}

export function useAiBridge<S extends AnySchema>(options: UseAiBridgeOptions<S>): UseAiBridgeResult<S> {
  // bridge は一度だけ作り、最新の state とコールバックは ref から読む
  const stateRef = useRef(options.state);
  const optionsRef = useRef(options);
  useIsomorphicLayoutEffect(() => {
    stateRef.current = options.state;
    optionsRef.current = options;
  });

  const [bridge] = useState(() => createAiBridge<S>({
    ...options,
    getState: () => stateRef.current,
    setState: (next) => {
      stateRef.current = next; // 再描画の前に続けて反映しても、最新の値を元にする
      optionsRef.current.setState(next);
    },
    whenSettled: options.whenSettled && (() => optionsRef.current.whenSettled?.()),
    capture: options.capture && ((o) => optionsRef.current.capture!(o)),
    promptExtra: () => {
      const e = optionsRef.current.promptExtra;
      return (typeof e === 'function' ? e() : e) ?? '';
    },
  }));

  useEffect(() => { bridge.notifyStateChanged(); }, [bridge, options.state]);

  const { expose = 'aiBridge', readUrl = true } = options;
  useEffect(() => (expose === false ? undefined : bridge.expose(expose)), [bridge, expose]);
  useEffect(() => { if (readUrl) bridge.readUrl(); }, [bridge, readUrl]);

  const snapshot = useSyncExternalStore(bridge.subscribe, bridge.getSnapshot, bridge.getSnapshot);
  const [canShare] = useState(() => bridge.canShare());

  return {
    ...snapshot,
    bridge,
    apply: bridge.apply,
    applyText: bridge.applyText,
    undo: bridge.undo,
    copyPrompt: bridge.copyPrompt,
    copyStateUpdate: bridge.copyStateUpdate,
    copyImage: bridge.copyImage,
    share: bridge.share,
    canShare,
    handlePaste: (e) => {
      const text = e.clipboardData?.getData('text/plain') ?? '';
      return text ? bridge.applyText(text, 'paste') : null;
    },
  };
}

export type { AiBridge, AiBridgeSnapshot, ApplyResult } from '../bridge.js';

import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAiBridge } from '../src/react/index.js';
import { initial, schema, type State } from './fixtures.js';

function useDemo(opts: { expose?: string | false; readUrl?: boolean } = {}) {
  const [state, setState] = useState<State>(initial());
  const ai = useAiBridge({ schema, state, setState, app: { name: 'テスト' }, expose: false, readUrl: false, ...opts });
  return { state, setState, ai };
}

describe('useAiBridge', () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it('apply で state が変わり、canUndo・last が更新される', () => {
    const { result } = renderHook(() => useDemo());
    act(() => { result.current.ai.apply({ size: 30 }); });
    expect(result.current.state.size).toBe(30);
    expect(result.current.ai.canUndo).toBe(true);
    expect(result.current.ai.last?.type).toBe('applied');
    act(() => { result.current.ai.undo(); });
    expect(result.current.state.size).toBe(15);
    expect(result.current.ai.canUndo).toBe(false);
  });

  it('再描画の前に続けて apply しても、前の変更を元にする', () => {
    const { result } = renderHook(() => useDemo());
    act(() => {
      result.current.ai.apply({ size: 30 });
      result.current.ai.apply({ plate: 'rect' });
    });
    expect(result.current.state).toMatchObject({ size: 30, plate: 'rect' });
  });

  it('画面で変えると stale になる', () => {
    const { result } = renderHook(() => useDemo());
    act(() => { result.current.ai.apply({ size: 30 }); });
    expect(result.current.ai.stale).toBe(false);
    act(() => { result.current.setState((s) => ({ ...s, size: 31 })); });
    expect(result.current.ai.stale).toBe(true);
  });

  it('handlePaste: 貼った文に設定があれば反映する', () => {
    function Panel() {
      const { state, ai } = useDemo();
      return (
        <>
          <textarea aria-label="reply" onPaste={ai.handlePaste} />
          <p>size={state.size}</p>
          {ai.last && <p role="status">{ai.last.message}</p>}
        </>
      );
    }
    render(<Panel />);
    fireEvent.paste(screen.getByLabelText('reply'), { clipboardData: { getData: () => '```json\n{"size": 25}\n```' } });
    expect(screen.getByText('size=25')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('15mm → 25mm');
  });

  it('expose と readUrl (StrictMode でも 1 回だけ反映し、外すと window から消える)', () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    window.history.replaceState(null, '', '/?size=40');
    const setSpy = vi.fn();
    function App() {
      const { state, ai } = useDemo({ expose: 'demoApi', readUrl: true });
      setSpy(state.size);
      return <p>{ai.canUndo ? 'undo' : 'none'}</p>;
    }
    const { unmount } = render(<StrictMode><App /></StrictMode>);
    expect(setSpy).toHaveBeenLastCalledWith(40);
    expect(location.search).toBe('');
    expect(typeof (globalThis as Record<string, unknown>).demoApi).toBe('object');
    unmount();
    expect('demoApi' in globalThis).toBe(false);
  });
});

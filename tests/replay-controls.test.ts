// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { emptyDrawing } from '@inkcommons/core';
import { ReplayControls } from '../src/replay-controls';

afterEach(() => vi.unstubAllGlobals());
describe('replay controls', () => {
  it('plays, pauses, seeks, resets and cancels animation on disposal', () => {
    let next = 0; const frames = new Map<number, FrameRequestCallback>();
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = ++next; frames.set(id, cb); return id; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    const step = (ms: number) => { const [id, cb] = [...frames.entries()][0]!; frames.delete(id); cb(ms); };
    const drawing = emptyDrawing(); drawing.shapes.push({ id: 's1', kind: 'free', points: [[0, 0], [100, 0]], time: [0, 1000], timeSession: 1, timeOffset: 0 });
    const host = document.createElement('div'); const render = vi.fn();
    const controls = new ReplayControls(host, drawing, render);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenLastCalledWith(drawing);
    const [play, reset] = host.querySelectorAll('button'); const slider = host.querySelector('input')!;
    expect(slider.value).toBe('1000'); play!.click(); expect(play!.getAttribute('aria-label')).toBe('Pause');
    step(100); step(600); expect(slider.value).toBe('500');
    play!.click(); expect(frames.size).toBe(0); expect(play!.getAttribute('aria-label')).toBe('Play');
    slider.value = '250'; slider.dispatchEvent(new Event('input'));
    expect(render.mock.lastCall?.[0].shapes[0].points[1]).toEqual([25, 0]);
    reset!.click(); expect(slider.value).toBe('0');
    play!.click(); controls.destroy(); expect(frames.size).toBe(0); expect(host.childElementCount).toBe(0);
  });
});

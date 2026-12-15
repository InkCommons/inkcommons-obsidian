import { describe, expect, it } from 'vitest';
import { emptyDrawing, type FreeShape } from '@inkcommons/core';
import { makeTimeline, visibleDrawing } from '../src/replay';

const stroke = (id: string, time?: number[], session?: number, offset?: number): FreeShape => ({
  id, kind: 'free', points: [[0, 0], [100, 0]], time, timeSession: session, timeOffset: offset,
});
describe('handwriting replay', () => {
  it('uses recorded timing and preserves pauses inside a session', () => {
    const d = emptyDrawing(); d.shapes.push(stroke('a', [0, 100], 1, 200), stroke('b', [0, 50], 1, 500));
    const timeline = makeTimeline(d);
    expect(timeline.mode).toBe('recorded');
    expect(timeline.strokes.map(s => s.times)).toEqual([[0, 100], [300, 350]]);
    expect(timeline.duration).toBe(350);
    expect(visibleDrawing(d, timeline, 50).shapes[0]?.points).toEqual([[0, 0], [50, 0]]);
    expect(visibleDrawing(d, timeline, 200).shapes).toHaveLength(1);
  });
  it('joins separate sessions without inventing their intervening pause', () => {
    const d = emptyDrawing(); d.shapes.push(stroke('a', [0, 100], 1, 500), stroke('b', [0, 50], 2, 2000));
    expect(makeTimeline(d).strokes.map(s => s.times)).toEqual([[0, 100], [100, 150]]);
  });
  it('uses a predictable approximation if any stroke lacks usable timing', () => {
    const d = emptyDrawing(); d.shapes.push(stroke('a', [0, 100]), stroke('b'));
    const timeline = makeTimeline(d);
    expect(timeline.mode).toBe('approximate');
    expect(timeline.strokes.map(s => s.times)).toEqual([[0, 20], [140, 160]]);
    expect(visibleDrawing(d, timeline, 160).shapes).toHaveLength(2);
  });
  it('includes single-point and repeated-time strokes', () => {
    const d = emptyDrawing(); d.shapes.push({ id: 'dot', kind: 'free', points: [[4, 5]], time: [0] });
    const t = makeTimeline(d);
    expect(visibleDrawing(d, t, 0).shapes[0]?.points).toEqual([[4, 5]]);
  });
  it('interpolates pressure with a partial stroke', () => {
    const d = emptyDrawing(); d.shapes.push({ ...stroke('a', [0, 100], 1, 0), pressure: [0.2, 0.8] });
    const visible = visibleDrawing(d, makeTimeline(d), 50).shapes[0]!;
    expect(visible.pressure).toEqual([0.2, 0.5]);
  });
});

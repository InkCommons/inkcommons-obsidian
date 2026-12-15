// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing, fromInkml, toInkml } from '@inkcommons/core';

describe('PWO InkML codec', () => {
  it('round-trips full channels and session timing', () => {
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 's1', kind: 'free', points: [[10, 20], [30, 40]], stroke: '#123456', width: 3, pressure: [0.2, 0.9], time: [0, 35], tilt: [[5, 6], [7, 8]], timeSession: 1, timeOffset: 120 });
    const xml = toInkml(drawing);
    expect(xml).toContain('name="OTx"');
    const [stroke] = fromInkml(xml).shapes;
    expect(stroke?.points).toEqual([[10, 20], [30, 40]]);
    expect(stroke?.pressure).toEqual([0.2, 0.9]);
    expect(stroke?.time).toEqual([0, 35]);
    expect(stroke?.tilt).toEqual([[5, 6], [7, 8]]);
    expect(stroke?.timeOffset).toBe(120);
    expect(toInkml(fromInkml(xml))).toBe(xml);
  });
  it('compact serialization omits time and tilt', () => {
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 's1', kind: 'free', points: [[1, 2]], time: [0], tilt: [[1, 2]] });
    const xml = toInkml(drawing, { compact: true });
    expect(xml).not.toContain('name="T"');
    expect(xml).not.toContain('name="OTx"');
  });
  it('rejects invalid XML', () => expect(() => fromInkml('<ink>')).toThrow());
});

describe('safe InkCommons editing', () => {
  it('accepts its own sketch and preserves data across saves', async () => {
    const { parseOwned, serialize } = await import('../src/sketch');
    const drawing = emptyDrawing(1200, 800);
    drawing.shapes.push({ id: 's1', kind: 'free', points: [[50, 60], [80, 90]], time: [0, 32], timeSession: 5, timeOffset: 140, pressure: [0.2, 0.8] });
    const saved = serialize(drawing);
    const reopened = parseOwned(saved);
    expect(reopened.shapes[0]?.time).toEqual([0, 32]);
    expect(reopened.shapes[0]?.pressure).toEqual([0.2, 0.8]);
    expect(serialize(reopened)).toBe(saved);
  });
  it('rejects unknown metadata or ordinary InkML to prevent silent data loss', async () => {
    const { parseOwned, serialize } = await import('../src/sketch');
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 's1', kind: 'free', points: [[1, 2]] });
    const saved = serialize(drawing);
    expect(() => parseOwned(toInkml(drawing))).toThrow();
    expect(() => parseOwned(saved.replace('</ink>', '<annotation>keep me</annotation></ink>'))).toThrow();
  });
});

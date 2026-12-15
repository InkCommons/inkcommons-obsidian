// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { growCanvas, fromInkml, toInkml, emptyDrawing, mmToDrawingUnits } from '@inkcommons/core';
import { fromInkml as editorInk } from '@inkcommons/core/editor';
import { parseOwned, serialize } from '../src/sketch';

describe('expandable ink canvas', () => {
  it('extends in all four directions without moving coordinates', () => {
    const initial = { originX: 0, originY: 0, width: 1200, height: 800 };
    const leftTop = growCanvas(initial, [-5, -5]);
    expect(leftTop.originX).toBeLessThan(0); expect(leftTop.originY).toBeLessThan(0);
    expect(leftTop.originX + leftTop.width).toBe(1200); expect(leftTop.originY + leftTop.height).toBe(800);
    const rightBottom = growCanvas(initial, [1190, 790]);
    expect(rightBottom.width).toBeGreaterThan(1200); expect(rightBottom.height).toBeGreaterThan(800);
    expect(rightBottom.originX).toBe(0); expect(rightBottom.originY).toBe(0);
  });
  it('preserves negative and large coordinates when importing owned ink', () => {
    const original = emptyDrawing(); original.shapes.push({ id: 'a', kind: 'free', points: [[-150, -50], [7500, 6000]], time: [0, 40] });
    const xml = toInkml(original);
    const reopened = fromInkml(xml, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 });
    expect(reopened.shapes[0]?.points).toEqual([[-150, -50], [7500, 6000]]);
    expect(reopened.originX).toBeLessThan(-150); expect(reopened.originY).toBeLessThan(-50);
    expect(toInkml(reopened)).toBe(xml);
    const editor = editorInk(xml, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 });
    expect([editor.originX, editor.originY, editor.width, editor.height]).toEqual([reopened.originX, reopened.originY, reopened.width, reopened.height]);
  });
  it('uses the CSS reference pixel for the nominal grid size', () => {
    expect(mmToDrawingUnits(5)).toBeCloseTo(18.8976378);
  });
  it('round-trips extended ink and highlighter opacity without moving points', () => {
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 'h', kind: 'free', points: [[-150, -50], [7500, 6000]], time: [0, 40], timeSession: 1, timeOffset: 10, stroke: '#e53935', opacity: 0.4 });
    const saved = serialize(drawing); const reopened = parseOwned(saved);
    expect(reopened.shapes[0]?.points).toEqual([[-150, -50], [7500, 6000]]);
    expect(reopened.shapes[0]?.opacity).toBe(0.4);
    expect(reopened.shapes[0]?.time).toEqual([0, 40]);
  });
});

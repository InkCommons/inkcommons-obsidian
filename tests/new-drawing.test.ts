// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing, toInkml } from '@inkcommons/core';
import { prepareNewDrawing } from '../src/new-drawing';
import { parseOwned } from '../src/sketch';

describe('creating a drawing', () => {
  it('creates no file on cancellation but permits an empty InkML sketch', () => {
    expect(prepareNewDrawing({ status: 'cancelled' })).toBeNull();
    const empty = prepareNewDrawing({ status: 'unchanged' })!;
    expect(empty.extension).toBe('inkml'); expect(parseOwned(empty.content).shapes).toEqual([]);
  });
  it('keeps negative coordinates in InkML and uses SVG for a composite', () => {
    const drawing = emptyDrawing(); drawing.shapes.push({ id: 's1', kind: 'free', points: [[-100, -20], [20, 50]] });
    const ink = prepareNewDrawing({ status: 'saved', text: toInkml(drawing) })!;
    expect(parseOwned(ink.content).shapes[0]?.points).toEqual([[-100, -20], [20, 50]]);
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
    expect(prepareNewDrawing({ status: 'saved', text: svg })).toEqual({ extension: 'svg', content: svg });
  });
});

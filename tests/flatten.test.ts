// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing } from '@inkcommons/core';
import { flattenTiming, insertSketchCopy } from '../src/flatten';
import { parseOwned, serialize } from '../src/sketch';

describe('flattening a copy of recorded timing', () => {
  it('removes timing and sessions while preserving geometry, brushes, pressure and tilt', () => {
    const original = emptyDrawing(); original.shapes.push({ id: 's1', kind: 'free', points: [[10, 20], [30, 40]], stroke: '#123456', width: 3, opacity: 0.6, pressure: [0.2, 0.8], tilt: [[1, 2], [3, 4]], time: [0, 40], timeSession: 1, timeOffset: 70 });
    const flattened = flattenTiming(original);
    expect(flattened.shapes[0]).not.toHaveProperty('time');
    expect(flattened.shapes[0]).not.toHaveProperty('timeOffset');
    expect(original.shapes[0]?.time).toEqual([0, 40]);
    const reopened = parseOwned(serialize(flattened)).shapes[0]!;
    expect(reopened.points).toEqual([[10, 20], [30, 40]]);
    expect(reopened.pressure).toEqual([0.2, 0.8]);
    expect(reopened.tilt).toEqual([[1, 2], [3, 4]]);
    expect(reopened.opacity).toBe(0.6);
    expect(reopened.time).toBeUndefined();
  });
  it('adds a copy link only after the verified source block', () => {
    const note = 'Before\n```inkcommons\na.inkml\n```\nAfter\n';
    expect(insertSketchCopy(note, 1, 3, 'a.inkml', 'b.inkml')).toBe('Before\n```inkcommons\na.inkml\n```\n\n```inkcommons\nb.inkml\n```\nAfter\n');
    expect(() => insertSketchCopy(note, 1, 3, 'wrong.inkml', 'b.inkml')).toThrow();
  });
});

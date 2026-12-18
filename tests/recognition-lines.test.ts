// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing, toInkml, type Drawing } from '@inkcommons/core';
import { drawingStrokes, groupLines, inkmlStrokes, type InkStroke } from '../src/recognition/lines';

/** A stroke over a box, as a zigzag of `n` samples. */
const stroke = (left: number, top: number, width: number, height: number, n = 6): InkStroke =>
  Array.from({ length: n }, (_, i) => ({ x: left + width * i / (n - 1), y: i % 2 ? top + height : top }));

describe('InkML to strokes', () => {
  it('keeps X, Y and a monotonic T across strokes and sessions', () => {
    const drawing: Drawing = emptyDrawing(1200, 800);
    drawing.shapes.push(
      { id: 'a', kind: 'free', points: [[10, 20], [30, 40]], time: [0, 35], timeSession: 1, timeOffset: 100 },
      { id: 'b', kind: 'free', points: [[50, 20], [60, 45], [70, 30]], time: [0, 10, 20], timeSession: 1, timeOffset: 400 },
      // A later session restarts its offsets at zero: the reader still needs time to move forward.
      { id: 'c', kind: 'free', points: [[80, 20]], time: [0], timeSession: 2, timeOffset: 0 },
    );
    const strokes = inkmlStrokes(toInkml(drawing));
    expect(strokes).toEqual([
      [{ x: 10, y: 20, t: 100 }, { x: 30, y: 40, t: 135 }],
      [{ x: 50, y: 20, t: 400 }, { x: 60, y: 45, t: 410 }, { x: 70, y: 30, t: 420 }],
      [{ x: 80, y: 20, t: 421 }],
    ]);
  });

  it('leaves T out unless every stroke has it', () => {
    const drawing: Drawing = emptyDrawing();
    drawing.shapes.push(
      { id: 'a', kind: 'free', points: [[1, 2], [3, 4]], time: [0, 5] },
      { id: 'b', kind: 'free', points: [[5, 6]] },
    );
    expect(drawingStrokes(drawing)).toEqual([[{ x: 1, y: 2 }, { x: 3, y: 4 }], [{ x: 5, y: 6 }]]);
  });

  it('reads standard InkML with a T channel and ignores empty traces', () => {
    const xml = `<ink xmlns="http://www.w3.org/2003/InkML"><traceFormat><channel name="X"/><channel name="Y"/><channel name="T"/></traceFormat>
      <trace>0 0 1000, 5 5 1010</trace><trace>9 9 1100</trace></ink>`;
    expect(inkmlStrokes(xml)).toEqual([[{ x: 0, y: 0, t: 0 }, { x: 5, y: 5, t: 10 }], [{ x: 9, y: 9, t: 11 }]]);
  });

  it('returns no strokes for an empty sketch and rejects invalid or unsafe input', () => {
    expect(inkmlStrokes(toInkml(emptyDrawing()))).toEqual([]);
    expect(() => inkmlStrokes('<ink>')).toThrow();
    expect(() => inkmlStrokes('<!DOCTYPE ink><ink xmlns="http://www.w3.org/2003/InkML"/>')).toThrow(/Unsupported/);
  });
});

describe('line grouping', () => {
  it('orders lines top to bottom and keeps the writing order inside each line', () => {
    // Line 2 is written first, then line 1, then the rest of line 2.
    const strokes = [stroke(0, 200, 80, 60), stroke(0, 0, 100, 50), stroke(120, 10, 90, 45), stroke(100, 210, 60, 55)];
    expect(groupLines(strokes)).toEqual([[1, 2], [0, 3]]);
  });

  it('keeps ascenders and descenders on their line', () => {
    const strokes = [
      stroke(0, 20, 40, 30),   // x-height letter
      stroke(50, 0, 10, 50),   // ascender (l)
      stroke(70, 20, 20, 55),  // descender (g)
      stroke(0, 110, 40, 30),  // next line
    ];
    expect(groupLines(strokes)).toEqual([[0, 1, 2], [3]]);
  });

  it('keeps a stroke with a descender on the line of a stroke with an ascender', () => {
    // The shape of "bonjour" in the synthetic fixture: b, then "onj", then "our", then the dot of j.
    // "onj" overlaps the span of "b" by less than half, but overlaps "our" almost entirely.
    const strokes = [stroke(0, 0, 66, 116), stroke(61, 74, 160, 113), stroke(220, 71, 187, 46), stroke(192, 51, 1, 2, 2)];
    expect(groupLines(strokes)).toEqual([[0, 1, 2, 3]]);
  });

  it('puts dots, accents and bars with the letter nearest to them', () => {
    const strokes = [
      stroke(0, 100, 30, 40),    // ı
      stroke(10, 85, 3, 3, 2),   // its dot, above the line
      stroke(0, 200, 30, 40),    // e on the next line
      stroke(5, 185, 8, 5, 2),   // its accent, between the two lines but nearer the second
      stroke(40, 100, 30, 40),
      stroke(40, 160, 40, 3),    // a bar under the first line, nearer to it
    ];
    expect(groupLines(strokes)).toEqual([[0, 1, 4, 5], [2, 3]]);
  });

  it('follows a sloping baseline through overlapping strokes', () => {
    const strokes = [stroke(0, 0, 40, 40), stroke(50, 15, 40, 40), stroke(100, 30, 40, 40), stroke(150, 45, 40, 40), stroke(0, 120, 40, 40)];
    expect(groupLines(strokes)).toEqual([[0, 1, 2, 3], [4]]);
  });

  it('handles single points, a single stroke and no ink', () => {
    expect(groupLines([])).toEqual([]);
    expect(groupLines([[]])).toEqual([]);
    expect(groupLines([[{ x: 1, y: 1 }]])).toEqual([[0]]);
    expect(groupLines([[{ x: 1, y: 1 }], [{ x: 5, y: 1 }]])).toEqual([[0, 1]]);
  });
});

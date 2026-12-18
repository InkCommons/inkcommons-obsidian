import { describe, expect, it, vi } from 'vitest';
import type { RecognitionDebug } from '../vendor/recognition/recognizer.mjs';
import { inkBox, layoutLine, scoreTerms, unionBox } from '../src/recognition/debug-layout';
import type { InkStroke } from '../src/recognition/lines';
import { CANDIDATES, debugLines, type LineDebug } from '../src/recognition/recognise';

const stroke = (x: number, y: number, w: number, h: number): InkStroke => [{ x, y }, { x: x + w / 2, y: y + h }, { x: x + w, y }];

/** Debug output for "té" read from strokes [t stem, e, t bar, accent]; the accent was moved to e. */
function debugFor(): RecognitionDebug {
  return {
    version: 1,
    model: { id: 'test', version: '0', classes: 4, blank: 0, alphabet: [null, 't', 'é', 'e'] },
    request: { language: 'fr', decoder: 'beam', outputType: 'auto', allowed: [0, 1, 2, 3], markOrder: 'strokes', maxCandidates: 4, beamWidth: 4, lexicon: false, lm: true, lmOrder: 4, lmWeight: 0.35, wordBonus: 1.5, charBonus: 1, numericLogProb: 0, unknownWordPenalty: null },
    marks: { mode: 'strokes', hosts: [null, null, 0, 1], moved: [3], reordered: true, order: [] },
    preprocess: { step: 0.1, transform: null, x: [], y: [], starts: [], source: [], estimate: null },
    frames: {
      count: 4, topK: 2,
      blank: [0.1, 0.9, 0.2, 0.05],
      classes: [1, 3, 1, 2, 2, 3, 2, 0],
      probs: [0.8, 0.05, 0.05, 0.01, 0.7, 0.1, 0.9, 0.01],
      samples: [[0, 0, 2], [0, 2, 3], [1, 0, 3], [3, 0, 3]],
    },
    alignment: { text: 'té', chars: [
      { char: 't', frames: { start: 0, end: 1 }, ink: [], extent: [{ stroke: 0, start: 0, end: 3 }, { stroke: 2, start: 0, end: 3 }] },
      { char: 'é', frames: { start: 2, end: 4 }, ink: [], extent: [{ stroke: 1, start: 0, end: 3 }, { stroke: 3, start: 0, end: 3 }] },
    ] },
    candidates: [{ text: 'té', score: 0.9, total: -2, optical: -3, language: { lm: -1.5, numeric: 0.25, wordBonus: 1.5, charBonus: 2, lexicon: -1.25, words: 1, chars: 2, numericChars: 0 } }],
    timings: { request: 0, marks: 0, preprocess: 0, encode: 1, decode: 1, report: 0, serialize: 0, total: 2 },
  };
}

describe('debug layout', () => {
  // Sketch strokes: an unrelated first line (0), then the line's strokes 1–4.
  const strokes: InkStroke[] = [stroke(0, 0, 50, 20), stroke(0, 100, 10, 40), stroke(20, 120, 20, 20), stroke(-5, 110, 20, 2), stroke(25, 105, 8, 6)];
  const line: LineDebug = { strokes: [1, 2, 3, 4], candidates: [{ text: 'té', score: 0.9 }], debug: debugFor() };

  it('measures boxes of stroke pieces', () => {
    expect(inkBox(strokes, [{ stroke: 1, start: 0, end: 2 }])).toEqual({ left: 0, top: 100, right: 5, bottom: 140 });
    expect(inkBox(strokes, [{ stroke: 9, start: 0, end: 2 }])).toBeNull();
    expect(unionBox([null, { left: 0, top: 1, right: 2, bottom: 3 }, { left: -1, top: 2, right: 1, bottom: 5 }])).toEqual({ left: -1, top: 1, right: 2, bottom: 5 });
    expect(unionBox([null])).toBeNull();
  });

  it('maps letters, marks and frames of a line back to the sketch strokes', () => {
    const layout = layoutLine(line, strokes, 2);
    expect(layout.number).toBe(2);
    expect(layout.text).toBe('té');
    expect(layout.box).toEqual({ left: -5, top: 100, right: 40, bottom: 140 });
    // The t joins its stem and late bar; the é leaves out its moved accent, which points to it.
    expect(layout.letters.map(letter => [letter.char, letter.box])).toEqual([
      ['t', { left: -5, top: 100, right: 15, bottom: 140 }],
      ['é', { left: 20, top: 120, right: 40, bottom: 140 }],
    ]);
    expect(layout.marks).toEqual([{ stroke: 4, box: { left: 25, top: 105, right: 33, bottom: 111 }, letter: 1 }]);
    expect(layout.frames.map(frame => frame.letter)).toEqual([0, -1, 1, 1]);
    // The blank column is left out of the best characters.
    expect(layout.frames[3].top).toEqual([{ char: 'é', probability: 0.9 }]);
    expect(layout.frames[0]).toMatchObject({ blank: 0.1, top: [{ char: 't', probability: 0.8 }, { char: 'e', probability: 0.05 }], ink: { stroke: 1, start: 0, end: 2 } });
  });

  it('keeps the line box when the recogniser returned no debug output', () => {
    const layout = layoutLine({ ...line, debug: null }, strokes, 1);
    expect(layout).toMatchObject({ text: 'té', letters: [], marks: [], frames: [] });
    expect(layout.box).not.toBeNull();
  });

  it('splits a score into the table terms', () => {
    expect(scoreTerms(debugFor().candidates[0])).toEqual({ total: -2, optical: -3, lm: -1.5, wordBonus: 1.5, charBonus: 2, other: -1 });
  });
});

describe('debug reading', () => {
  it('reads each line with debug output and the same settings as copying', async () => {
    const debug = debugFor();
    const result = { candidates: [{ text: 'té', score: 0.9, spans: [] }] };
    Object.defineProperty(result, 'debug', { value: debug, enumerable: false });
    const recognize = vi.fn(async () => result);
    const top = stroke(0, 0, 10, 10), bottom = stroke(0, 100, 10, 10);
    const lines = await debugLines({ recognize } as never, [bottom, top], { language: 'fr', outputType: 'auto', markOrder: 'strokes' });
    expect(lines.map(line => line.strokes)).toEqual([[1], [0]]);
    expect(lines[0]).toEqual({ strokes: [1], candidates: [{ text: 'té', score: 0.9 }], debug });
    // The non-enumerable property is copied, so it survives postMessage.
    expect(Object.keys(lines[0])).toContain('debug');
    expect((recognize.mock.calls[0] as unknown[])[1]).toEqual({ languages: ['fr'], maxCandidates: CANDIDATES, outputType: 'auto', markOrder: 'strokes', debug: true });
  });
});

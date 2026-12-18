import { describe, expect, it, vi } from 'vitest';
import type { BatchReader, RecognitionReading } from '../vendor/recognition/recognizer.mjs';
import { CANDIDATES, describeLines, LOW_CONFIDENCE, readLines, truncate } from '../src/recognition/recognise';
import { inflateBytes, recognizerWasm, WASM_SHA256 } from '../src/recognition/runtime';
import { sha256Hex } from '../src/recognition/model';
import type { InkStroke } from '../src/recognition/lines';

const line = (top: number): InkStroke => [{ x: 0, y: top }, { x: 50, y: top + 40 }, { x: 100, y: top }];
const result = (...candidates: [string, number][]): RecognitionReading => ({
  version: 1, partial: false, language: 'fr', model: { id: 'test', version: '0' },
  candidates: candidates.map(([text, score]) => ({ text, score, spans: [] })),
}) as unknown as RecognitionReading;

/** A reader that returns one canned result per call, and records what it was asked. */
function reader(...results: RecognitionReading[]) {
  const recognize = vi.fn(async () => results.shift()!);
  return { reader: { recognize, recognizeFlat: vi.fn(), recognizeInkML: vi.fn() } as unknown as BatchReader, recognize };
}

const settings = { language: 'fr', outputType: 'auto', markOrder: 'strokes' } as const;

describe('reading lines', () => {
  it('recognises each line top to bottom with the chosen settings and joins them with newlines', async () => {
    const { reader: r, recognize } = reader(result(['Bonjour', 0.9], ['Banjour', 0.1]), result([' le monde ', 0.8], ['la monde', 0.2]));
    const strokes = [line(200), line(0)];
    const reading = await readLines(r, strokes, settings);
    expect(reading.text).toBe('Bonjour\nle monde');
    expect(reading.uncertain).toEqual([]);
    expect(reading.unread).toEqual([]);
    expect(recognize.mock.calls.map(call => (call as unknown[])[0])).toEqual([[strokes[1]], [strokes[0]]]);
    expect((recognize.mock.calls[0] as unknown[])[1]).toEqual({ languages: ['fr'], outputType: 'auto', markOrder: 'strokes', maxCandidates: CANDIDATES });
  });

  it('flags low-confidence lines and leaves out lines read as empty', async () => {
    const { reader: r } = reader(result(['12', LOW_CONFIDENCE - 0.01], ['17', 0.3], ['72', 0.2]), result([' ', 0.7], ['-', 0.3]), result(), result(['ok', 0.99], ['oh', 0.01]));
    const reading = await readLines(r, [line(0), line(100), line(200), line(300)], { ...settings, outputType: 'number' });
    expect(reading.text).toBe('12\nok');
    expect(reading.uncertain).toEqual([1]);
    expect(reading.unread).toEqual([2, 3]);
  });

  it('returns empty text when nothing is recognised, so nothing is copied', async () => {
    const { reader: r } = reader(result());
    expect((await readLines(r, [line(0)], settings)).text).toBe('');
  });
});

describe('notice text', () => {
  it('truncates on one line', () => {
    expect(truncate('a\nb')).toBe('a ⏎ b');
    expect(truncate('x'.repeat(200))).toHaveLength(120);
    expect(truncate('x'.repeat(200)).endsWith('…')).toBe(true);
  });
  it('lists line numbers', () => {
    expect(describeLines([2])).toBe('line 2');
    expect(describeLines([1, 3])).toBe('lines 1 and 3');
    expect(describeLines([1, 2, 4])).toBe('lines 1, 2 and 4');
  });
});

describe('bundled recogniser', () => {
  it('inflates to the vendored module and its recorded digest', async () => {
    const wasm = await recognizerWasm();
    expect(await sha256Hex(wasm)).toBe(WASM_SHA256);
    expect(WebAssembly.validate(wasm.slice())).toBe(true);
  });
  it('rejects damaged bytes', async () => {
    const { gzipSync } = await import('node:zlib');
    const packed = gzipSync(Buffer.from('not the recogniser')).toString('base64');
    expect(new TextDecoder().decode(await inflateBytes(packed))).toBe('not the recogniser');
    await expect(recognizerWasm(packed)).rejects.toThrow(/damaged/);
  });
});

// @vitest-environment jsdom
// Runs the vendored WebAssembly recogniser on synthetic ink (inkcommons-cursive samples from the
// InkCommons Recognition evaluation fixtures). Model files are never committed: point
// INKCOMMONS_RECOGNITION_MODEL at a folder with model.safetensors, model.alphabet.txt and
// lm/{fr,en}-4.lm (and lm/math-5.lm for the maths LM test) to run it (default: the M2.7b candidate in a sibling inkcommons-recognition
// checkout). It is skipped otherwise, as in CI.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createRecognizer } from '../vendor/recognition/recognizer.mjs';
import { groupLines, inkmlStrokes, type InkStroke } from '../src/recognition/lines';
import { debugLines, readLines } from '../src/recognition/recognise';
import { layoutLine } from '../src/recognition/debug-layout';
import { WASM_SHA256 } from '../src/recognition/runtime';
import { sha256Hex } from '../src/recognition/model';

const model = process.env.INKCOMMONS_RECOGNITION_MODEL
  ?? join(__dirname, '../../inkcommons-recognition/models/m27b/release/m2.7b-candidate');
const available = ['model.safetensors', 'model.alphabet.txt', 'lm/fr-4.lm'].every(file => existsSync(join(model, file)));
const mathsAvailable = available && existsSync(join(model, 'lm/math-5.lm'));
const fixture = (name: string): InkStroke[] => inkmlStrokes(readFileSync(join(__dirname, 'fixtures', name), 'utf8'));
const bounds = (strokes: InkStroke[]) => {
  const ys = strokes.flat().map(p => p.y);
  return { top: Math.min(...ys), bottom: Math.max(...ys) };
};

describe.skipIf(!available)('recognition with the real WebAssembly module', () => {
  it('copies two synthetic lines of handwriting as two lines of text', async () => {
    const hello = fixture('synthetic-hello-world.inkml'), bonjour = fixture('synthetic-bonjour.inkml');
    // Write "bonjour" one and a half line heights below "Hello world", after it in time.
    const first = bounds(hello), second = bounds(bonjour);
    const shift = first.bottom - second.top + (first.bottom - first.top) / 2;
    const end = Math.max(...hello.flat().map(p => p.t ?? 0)) + 500;
    const strokes = [...hello, ...bonjour.map(stroke => stroke.map(p => ({ ...p, y: p.y + shift, t: (p.t ?? 0) + end })))];
    expect(groupLines(strokes)).toEqual([hello.map((_, k) => k), bonjour.map((_, k) => hello.length + k)]);

    // jsdom has no Blob streams, so read the vendored module directly (recognition-reading.test.ts
    // covers the packed copy in main.js).
    const wasm = readFileSync(join(__dirname, '../vendor/recognition/recognizer.wasm'));
    expect(await sha256Hex(new Uint8Array(wasm))).toBe(WASM_SHA256);
    const reader = await createRecognizer(wasm, {
      // Copy into this realm's Uint8Array: jsdom has its own typed array constructors.
      weights: Uint8Array.from(readFileSync(join(model, 'model.safetensors'))),
      alphabet: Uint8Array.from(readFileSync(join(model, 'model.alphabet.txt'))),
      lm: Uint8Array.from(readFileSync(join(model, 'lm/fr-4.lm'))),
    });
    const reading = await readLines(reader, strokes, { language: 'fr', outputType: 'auto', markOrder: 'strokes' });
    expect(reading.text).toBe('Hello world\nbonjour');
    expect(reading.unread).toEqual([]);
    expect(reading.lines.every(line => line.score > 0.5)).toBe(true);

    // Every output type runs with the language model loaded (a text-only option would be rejected).
    for (const outputType of ['text', 'number', 'alphanumeric', 'inline-math'] as const) {
      const other = await readLines(reader, strokes, { language: 'fr', outputType, markOrder: 'strokes' });
      expect(other.lines).toHaveLength(2);
    }
  }, 60_000);

  it('explains a reading with the debug output: same candidates, letter boxes on the ink', async () => {
    const strokes = fixture('synthetic-bonjour.inkml');
    const wasm = readFileSync(join(__dirname, '../vendor/recognition/recognizer.wasm'));
    const reader = await createRecognizer(wasm, {
      weights: Uint8Array.from(readFileSync(join(model, 'model.safetensors'))),
      alphabet: Uint8Array.from(readFileSync(join(model, 'model.alphabet.txt'))),
      lm: Uint8Array.from(readFileSync(join(model, 'lm/fr-4.lm'))),
    });
    const settings = { language: 'fr', outputType: 'auto', markOrder: 'strokes' } as const;
    const reading = await readLines(reader, strokes, settings);
    const [line] = await debugLines(reader, strokes, settings);
    // Structured clone, as across the worker boundary.
    const copy = structuredClone(line);
    expect(copy.candidates[0].text.trim()).toBe(reading.text);
    expect(copy.debug?.candidates.map(c => c.text)).toEqual(copy.candidates.map(c => c.text));
    const layout = layoutLine(copy, strokes, 1);
    expect(layout.letters.map(letter => letter.char).join('')).toBe(copy.debug?.alignment?.text);
    expect(layout.letters.filter(letter => !/\s/.test(letter.char)).every(letter => letter.box)).toBe(true);
    expect(layout.frames).toHaveLength(copy.debug!.frames.count);
    expect(layout.frames.some(frame => frame.letter >= 0)).toBe(true);
  }, 60_000);

  it.skipIf(!mathsAvailable)('reads inline maths and alphanumeric with the maths LM, and every other type without it', async () => {
    const strokes = fixture('synthetic-bonjour.inkml');
    const wasm = readFileSync(join(__dirname, '../vendor/recognition/recognizer.wasm'));
    const reader = await createRecognizer(wasm, {
      weights: Uint8Array.from(readFileSync(join(model, 'model.safetensors'))),
      alphabet: Uint8Array.from(readFileSync(join(model, 'model.alphabet.txt'))),
      lm: Uint8Array.from(readFileSync(join(model, 'lm/fr-4.lm'))),
      mathLm: Uint8Array.from(readFileSync(join(model, 'lm/math-5.lm'))),
    });
    const lm = async (outputType: 'auto' | 'number' | 'alphanumeric' | 'inline-math') => {
      const [line] = await debugLines(reader, strokes, { language: 'fr', outputType, markOrder: 'strokes' });
      const request = line.debug!.request;
      return request.lm ? `order ${request.lmOrder}, weight ${request.lmWeight}, letter ${request.charBonus}` : 'none';
    };
    expect(await lm('inline-math')).toBe('order 5, weight 0.35, letter 0.5');
    expect(await lm('alphanumeric')).toBe('order 5, weight 0.35, letter 0.5');
    expect(await lm('number')).toBe('none');
    expect(await lm('auto')).toBe('order 4, weight 0.35, letter 1');
  }, 60_000);
});

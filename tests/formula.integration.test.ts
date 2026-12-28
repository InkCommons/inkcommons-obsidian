// @vitest-environment jsdom
// Runs the real maths reader (the pinned M8.17b preview files and the plugin's vendored module glue)
// on synthetic straight-segment ink, without network access. The files are never committed: point
// INKCOMMONS_FORMULA_FILES at a folder with math.wasm, pairs.safetensors, pairs.alphabet.txt,
// context.safetensors, context.alphabet.txt and latex-prior.tsv. Skipped otherwise, as in CI.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { MATH_PREVIEW_M8_17B, formulaArtifacts, type FormulaSession } from '@inkcommons/plugin';
import { FormulaReading } from '../src/formula/reading';

const folder = process.env.INKCOMMONS_FORMULA_FILES ?? '';
const available = !!folder && formulaArtifacts(MATH_PREVIEW_M8_17B).every(a => existsSync(join(folder, a.path)));

// A vertical stroke above a long bar and another one below it: one over one.
const stroke = (points: [number, number][], t: number) => points.map(([x, y], i) => `${x} ${y} ${t + 10 * i}`).join(', ');
const line = (x0: number, y0: number, x1: number, y1: number, t: number) => stroke(Array.from({ length: 12 }, (_, i) => [x0 + (x1 - x0) * i / 11, y0 + (y1 - y0) * i / 11] as [number, number]), t);
const ink = `<ink xmlns="http://www.w3.org/2003/InkML"><traceFormat><channel name="X" type="decimal"/><channel name="Y" type="decimal"/><channel name="T" type="integer"/></traceFormat>${
  [line(100, 20, 100, 80, 0), line(40, 100, 160, 100, 400), line(100, 120, 100, 180, 800)].map(t => `<trace>${t}</trace>`).join('')}</ink>`;

describe.skipIf(!available)('formula reading with the real reader files', () => {
  it('reads synthetic ink offline and links every stroke', async () => {
    const prefix = `.obsidian/plugins/inkcommons/formula/${MATH_PREVIEW_M8_17B.id}/`;
    const file = (path: string) => join(folder, path.slice(prefix.length));
    const download = vi.fn(async () => { throw new Error('Network disabled in tests.'); });
    let session: FormulaSession | null = null;
    const reading = new FormulaReading({
      io: {
        exists: async path => path.startsWith(prefix) && existsSync(file(path)),
        read: async path => Uint8Array.from(readFileSync(file(path))).buffer,
        write: async () => { throw new Error('Nothing is written.'); }, mkdir: async () => {}, remove: async () => { throw new Error('Nothing is removed.'); },
        download,
      },
      folder: '.obsidian/plugins/inkcommons', vaultId: () => 'vault', noteExists: () => true,
      confirmDownload: async () => false, progress: () => {}, notice: text => { throw new Error(text); },
      show: s => { session = s; },
    });
    const result = await reading.read(reading.occurrence('note.md', async () => ({ id: 'a.inkml', path: 'a.inkml', content: ink })));
    expect(result.status).toBe('ready');
    expect(download).not.toHaveBeenCalled();
    const current = session!.reading();
    // The M8.17b preview reads the vertical strokes as bars: \frac { | } { | }.
    expect(current.latex).toMatch(/^\\frac \{ \S+ \} \{ \S+ \}$/);
    const linked = new Set([...current.symbols.flatMap(s => s.ink), ...current.unassigned].map(r => r.trace));
    expect([...linked].sort()).toEqual([0, 1, 2]);
    reading.dispose();
    expect(session!.closed).toBe(true);
  }, 120_000);
});

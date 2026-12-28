// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing, fromSvg, toSvg, drawingFormat } from '@inkcommons/core/editor';
import { drawingSvg, flattenComposite, openExtendedEditor } from '../src/extended-editor';
import { replaceSketchPath } from '../src/flatten';

describe('composite drawings', () => {
  it('refuses active SVG before editing or flattening', async () => {
    const unsafe = '<svg xmlns="http://www.w3.org/2000/svg"><image href="https://example.com/image.png"/></svg>';
    await expect(openExtendedEditor(unsafe)).rejects.toThrow();
    await expect(flattenComposite(unsafe)).resolves.toBeNull();
  });
  it('round-trips an editable SVG with ink and objects', () => {
    const drawing = emptyDrawing();
    drawing.originX = -200; drawing.originY = -100;
    drawing.shapes.push({ id: 'a', kind: 'free', points: [[10, 20], [30, 40]], time: [0, 100], timeSession: 1, timeOffset: 80 });
    drawing.shapes.push({ id: 'b', kind: 'rect', x: 10, y: 20, w: 60, h: 80 });
    const svg = toSvg(drawing);
    expect(drawingFormat(svg)).toBe('svg');
    expect(svg).toContain('pwo-ink');
    expect(svg).toContain('viewBox="-200 -100 640 400"');
    expect(fromSvg(svg).shapes.map(shape => shape.kind)).toEqual(['free', 'rect']);
    expect(toSvg(fromSvg(svg))).toBe(svg);
  });
  it('keeps older SVG with highlighters above the ink editable, and draws them below the ink', async () => {
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 'ink', kind: 'free', points: [[10, 20], [90, 20]], stroke: '#000000', width: 3, time: [0, 100], timeSession: 1, timeOffset: 0 });
    drawing.shapes.push({ id: 'mark', kind: 'free', points: [[10, 20], [90, 20]], stroke: '#ffeb3b', width: 16, opacity: 0.4, highlight: true, time: [0, 100], timeSession: 1, timeOffset: 200 });
    const ids = (svg: string) => [...svg.matchAll(/<path data-id="([^"]+)"/g)].map(match => match[1]);
    const current = toSvg(drawing);
    expect(ids(current)).toEqual(['mark', 'ink']);
    // Core wrote shapes in stored order before it composited highlighters below the ink.
    const older = toSvg(drawing, { legacy: true });
    expect(ids(older)).toEqual(['ink', 'mark']);
    const flattened = await flattenComposite(older);
    expect(flattened).not.toBeNull();
    expect(ids(flattened!)).toEqual(['mark', 'ink']);
    expect(ids((await drawingSvg(older))!)).toEqual(['mark', 'ink']);
    expect(fromSvg(flattened!).shapes.map(shape => shape.id)).toEqual(['ink', 'mark']);
  });
  it('replaces only the matching occurrence and preserves the original attachment', () => {
    const note = 'Start\n```inkcommons\na.inkml\n```\nEnd\n';
    expect(replaceSketchPath(note, 1, 3, 'a.inkml', 'a.svg')).toBe('Start\n```inkcommons\na.svg\n```\nEnd\n');
    expect(() => replaceSketchPath(note, 1, 3, 'stale.inkml', 'a.svg')).toThrow();
  });
  it('flattens the timing of a supported SVG without removing its shapes', async () => {
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 'a', kind: 'free', points: [[10, 20], [30, 40]], time: [0, 100], timeSession: 1, timeOffset: 80 });
    drawing.shapes.push({ id: 'b', kind: 'rect', x: 10, y: 20, w: 60, h: 80 });
    const flattened = await flattenComposite(toSvg(drawing));
    expect(flattened).not.toBeNull();
    const output = fromSvg(flattened!);
    expect(output.shapes.map(shape => shape.kind)).toEqual(['free', 'rect']);
    expect(output.shapes[0]).not.toHaveProperty('time');
    expect(toSvg(output)).toBe(flattened);
  });
});

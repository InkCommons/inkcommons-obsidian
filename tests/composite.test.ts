// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing, fromSvg, toSvg, drawingFormat } from '@inkcommons/core/editor';
import { flattenComposite, openExtendedEditor } from '../src/extended-editor';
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

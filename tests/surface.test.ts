// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing } from '@inkcommons/core';
import { surface, render } from '../src/surface';

describe('sketch preview surface', () => {
  it('uses the drawing origin and preserves its proportions', () => {
    const drawing = emptyDrawing(1600, 900); drawing.originX = -200; drawing.originY = -100;
    const svg = surface(drawing);
    expect(svg.getAttribute('viewBox')).toBe('-200 -100 1600 900');
    expect(svg.getAttribute('preserveAspectRatio')).toBe('xMinYMin meet');
    expect(svg.getAttribute('width')).toBe('1600'); expect(svg.getAttribute('height')).toBe('900');
  });
  it('renders pressure-sensitive strokes with the shared drawing renderer', () => {
    const drawing = emptyDrawing(); drawing.shapes.push({ id: 'a', kind: 'free', points: [[10, 20], [30, 40]], pressure: [0.2, 0.8], stroke: '#ff0000' });
    const svg = surface(drawing); render(svg, drawing);
    expect(svg.querySelector('path')?.getAttribute('fill')).toBe('#ff0000');
    expect(svg.querySelector('polyline')).toBeNull();
  });
});

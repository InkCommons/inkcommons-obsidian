// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing } from '@inkcommons/core';
import { surface, render, previewBounds } from '../src/surface';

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
  it('crops around all strokes including negative coordinates, pressure and margin without moving them', () => {
    const drawing = emptyDrawing(1200, 800);
    drawing.shapes.push({ id: 'a', kind: 'free', points: [[-10, 20], [90, 40]], width: 10, pressure: [1, 0] });
    const before = JSON.stringify(drawing);
    const bounds = previewBounds(drawing, { crop: true, padding: 5 });
    expect(bounds.x).toBe(-24);
    expect(bounds.y).toBe(6);
    expect(bounds.width).toBe(128);
    expect(bounds.height).toBe(48);
    const svg = surface(drawing, { crop: true, padding: 5 });
    expect(svg.getAttribute('viewBox')).toBe('-24 6 128 48');
    expect(JSON.stringify(drawing)).toBe(before);
  });
  it('keeps the original frame for empty drawings and provides a visible area for a point', () => {
    const drawing = emptyDrawing(1200, 800);
    expect(previewBounds(drawing, { crop: true })).toEqual({ x: 0, y: 0, width: 1200, height: 800 });
    drawing.shapes.push({ id: 'dot', kind: 'free', points: [[100, 100]], width: 1 });
    expect(previewBounds(drawing, { crop: true, padding: 0 })).toEqual({ x: 84, y: 84, width: 32, height: 32 });
  });
});

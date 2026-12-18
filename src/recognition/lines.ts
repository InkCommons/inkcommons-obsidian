import { fromInkml, type Drawing } from '@inkcommons/core';

/** One pen sample as the recogniser reads it. `t` is in milliseconds when the ink has timing. */
export interface InkPoint { x: number; y: number; t?: number }
export type InkStroke = InkPoint[];

/**
 * Pen strokes of a drawing in writing order, with X, Y and, when every stroke has it, T.
 * T is made monotonic across strokes: each stroke starts at its recorded session offset, or
 * right after the previous stroke when it has none or the offset would go back in time.
 */
export function drawingStrokes(drawing: Drawing): InkStroke[] {
  const shapes = drawing.shapes.filter(shape => shape.kind === 'free' && shape.points.length > 0);
  const timed = shapes.length > 0 && shapes.every(shape => shape.time?.length === shape.points.length);
  let end = 0;
  return shapes.map(shape => {
    if (!timed) return shape.points.map(([x, y]) => ({ x, y }));
    const time = shape.time!;
    const start = Math.max(end, Number.isFinite(shape.timeOffset) ? shape.timeOffset! : end);
    const stroke = shape.points.map(([x, y], i) => ({ x, y, t: start + Math.max(0, time[i] - time[0]) }));
    end = stroke[stroke.length - 1].t + 1;
    return stroke;
  });
}

/** Reads the pen strokes of an InkML document. Throws on invalid InkML. */
export function inkmlStrokes(xml: string): InkStroke[] {
  if (xml.length > 4_000_000 || /<!DOCTYPE/i.test(xml)) throw new Error('Unsupported or oversized InkML.');
  return drawingStrokes(fromInkml(xml, { preserveCoordinates: true }));
}

interface Box { top: number; bottom: number; left: number; right: number }

function box(stroke: InkStroke): Box {
  let top = Infinity, bottom = -Infinity, left = Infinity, right = -Infinity;
  for (const { x, y } of stroke) {
    top = Math.min(top, y); bottom = Math.max(bottom, y);
    left = Math.min(left, x); right = Math.max(right, x);
  }
  return { top, bottom, left, right };
}

const height = (b: { top: number; bottom: number }): number => b.bottom - b.top;

/** Overlap of two vertical spans, as a share of the shorter one (1 when a span is a point inside the other). */
function verticalOverlap(a: { top: number; bottom: number }, b: { top: number; bottom: number }): number {
  const shared = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (shared < 0) return 0;
  const shorter = Math.min(height(a), height(b));
  return shorter > 0 ? shared / shorter : 1;
}

/** Share of the shorter of two strokes their vertical spans must overlap by to be on the same line. */
export const LINE_OVERLAP = 0.5;
/** A stroke shorter than this share of the median stroke height is a mark: a dot, an accent, a bar or a dash. */
export const MARK_SIZE = 0.35;

/**
 * Splits strokes into lines of writing, top to bottom. Returns stroke indices; each line keeps
 * the writing order of its strokes, which the recogniser needs.
 *
 * 1. Marks are strokes less than MARK_SIZE × the median stroke height tall: dots, accents, bars
 *    and dashes. They often sit between lines, so they are placed last.
 * 2. Two other strokes are on the same line when their vertical spans overlap by at least
 *    LINE_OVERLAP of the shorter one. Lines are the groups linked this way, directly or through
 *    other strokes. Comparing strokes with each other, not with a whole line, keeps an ascender
 *    and a descender of one line together, and the lines of a note apart.
 * 3. Each mark joins the line of the nearest other stroke, by distance from the mark's centre to
 *    that stroke's bounding box. A sketch of marks alone is one line.
 * 4. Lines are ordered by their highest point.
 */
export function groupLines(strokes: readonly InkStroke[]): number[][] {
  const boxes = strokes.map(stroke => stroke.length ? box(stroke) : null);
  const indices = boxes.flatMap((b, i) => b ? [i] : []);
  if (!indices.length) return [];
  const heights = indices.map(i => height(boxes[i]!)).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)];
  const isMark = (i: number): boolean => median > 0 && height(boxes[i]!) < MARK_SIZE * median;
  const main = indices.filter(i => !isMark(i)), marks = indices.filter(isMark);
  if (!main.length) return [indices];

  const parent = new Map(main.map(i => [i, i]));
  const root = (i: number): number => { while (parent.get(i) !== i) i = parent.get(i)!; return i; };
  for (let a = 0; a < main.length; a++) for (let b = a + 1; b < main.length; b++) {
    const [i, j] = [main[a], main[b]];
    if (verticalOverlap(boxes[i]!, boxes[j]!) >= LINE_OVERLAP) parent.set(root(j), root(i));
  }
  for (const i of marks) {
    const b = boxes[i]!, x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
    const distance = (j: number): number => {
      const c = boxes[j]!;
      return Math.hypot(Math.max(0, c.left - x, x - c.right), Math.max(0, c.top - y, y - c.bottom));
    };
    parent.set(i, root(main.reduce((best, j) => distance(j) < distance(best) ? j : best)));
  }
  const lines = new Map<number, number[]>();
  for (const i of indices) {
    const key = root(i);
    lines.set(key, [...lines.get(key) ?? [], i]);
  }
  const top = (line: number[]): number => Math.min(...line.map(i => boxes[i]!.top));
  return [...lines.values()].sort((a, b) => top(a) - top(b));
}

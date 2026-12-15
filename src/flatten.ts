import type { Drawing } from '@inkcommons/core';
import { removeSketchBlock } from './empty-sketch';

export function flattenTiming(drawing: Drawing): Drawing {
  return { ...drawing, shapes: drawing.shapes.map(({ time: _time, timeSession: _session, timeOffset: _offset, ...stroke }) => ({ ...stroke })) };
}
export function insertSketchCopy(note: string, start: number, end: number, path: string, copyPath: string): string {
  // Reuse the same strict occurrence validation as removal; discard the resulting text.
  removeSketchBlock(note, start, end, path);
  const lines = note.split('\n');
  lines.splice(end + 1, 0, '', '```inkcommons', copyPath, '```');
  return lines.join('\n');
}
export function replaceSketchPath(note: string, start: number, end: number, path: string, newPath: string): string {
  removeSketchBlock(note, start, end, path);
  const lines = note.split('\n');
  lines[start + 1] = newPath;
  return lines.join('\n');
}

import { emptyDrawing, fromInkml } from '@inkcommons/core';
import { drawingFormat } from '@inkcommons/core/editor/host';
import type { DrawingResult } from './extended-editor';
import { serialize } from './sketch';

export function prepareNewDrawing(result: DrawingResult): { extension: 'inkml' | 'svg'; content: string } | null {
  if (result.status === 'cancelled') return null;
  if (result.status === 'unchanged' || result.status === 'emptied') return { extension: 'inkml', content: serialize(emptyDrawing(1200, 800)) };
  const format = drawingFormat(result.text);
  if (format === 'inkml') return { extension: 'inkml', content: serialize(fromInkml(result.text, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 })) };
  if (format === 'svg') return { extension: 'svg', content: result.text };
  throw new Error('Unsupported drawing format.');
}

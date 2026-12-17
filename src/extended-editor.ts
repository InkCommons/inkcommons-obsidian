import { editDrawing, drawingContent, drawingFormat, drawingSvg, drawingStatus, fromInkml, toInkml, fromSvg, toSvg, flattenInkTiming } from '@inkcommons/core/editor/host';
import type { EditorStorage } from '@inkcommons/core/editor/host';
// Declared here: the public Core typings only gain this type through vendor/core.patch.
import type { renderMermaid } from '../vendor/mermaid/render-mermaid.mjs';
type MermaidRenderer = typeof renderMermaid;
import { requireSafeSvg } from './safe-svg';

export { drawingFormat, drawingSvg, drawingStatus, flattenInkTiming };
export async function flattenComposite(source: string): Promise<string | null> {
  if (source.length > 4_000_000 || /<!DOCTYPE/i.test(source)) return null;
  try { requireSafeSvg(source); } catch { return null; }
  if (toSvg(fromSvg(source)) !== source) return null;
  const flattened = await flattenInkTiming(source);
  return flattened === null ? null : toSvg(fromSvg(flattened));
}
export type DrawingResult = { status: 'cancelled' } | { status: 'unchanged' } | { status: 'emptied' } | { status: 'saved'; text: string };
export async function openExtendedEditor(source: string, signal?: AbortSignal, grid?: { visible: boolean; spacing: number }, storage?: EditorStorage, capabilities?: { renderMermaid?: MermaidRenderer }): Promise<DrawingResult> {
  if (source.length > 4_000_000 || /<!DOCTYPE/i.test(source)) throw new Error('Unsupported or oversized drawing.');
  const format = drawingFormat(source);
  if (format === 'svg') requireSafeSvg(source);
  if ((format === 'inkml' && toInkml(fromInkml(source, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 })) !== source) ||
      (format === 'svg' && toSvg(fromSvg(source)) !== source) || !format) throw new Error('This drawing cannot safely be edited.');
  const mount = activeDocument.body.createDiv('inkcommons-editor-host');
  const host = mount.createDiv();
  try {
    const text: unknown = await editDrawing(host, source, { tool: 'free', sketch: true, full: true, ink: 'full', signal, expandable: true, minWidth: 1200, minHeight: 800, gridVisible: grid?.visible, gridSpacing: grid?.spacing, storage, renderMermaid: capabilities?.renderMermaid });
    if (typeof text !== 'string') return { status: 'cancelled' };
    if (text === source) return { status: 'unchanged' };
    if (drawingContent(text) === 'empty') return { status: drawingContent(source) === 'empty' ? 'unchanged' : 'emptied' };
    return { status: 'saved', text };
  }
  finally { mount.remove(); }
}

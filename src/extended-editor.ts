import * as coreHost from '@inkcommons/core/editor/host';
import { editDrawing, drawingContent, drawingFormat, drawingSvg, drawingStatus, fromInkml, toInkml, fromSvg, toSvg, flattenInkTiming } from '@inkcommons/core/editor/host';
import type { EditorStorage } from '@inkcommons/core/editor/host';
// Through vendor/core.patch only: whether an SVG is exactly what Core writes, now or before
// highlighter strokes were composited below the ink (their older files list shapes in stored order).
const isWriterSvg = (coreHost as unknown as { isWriterSvg: (source: string) => boolean }).isWriterSvg;
// Declared here: the public Core typings only gain this type through vendor/core.patch.
import type { renderMermaid } from '../vendor/mermaid/render-mermaid.mjs';
type MermaidRenderer = typeof renderMermaid;
import { requireSafeSvg } from './safe-svg';
import type { Paper, PaperBox } from './paper';
import { storedPaper } from './paper-layer';
import type { DrawingThemeTarget } from './drawing-theme';
import { trackEditorState } from './editor-state';

/** The paper of the editor: the snap step, the paper shown, the menu choices and the host callback. */
export interface EditorPaper { gridSpacing: number; paper: Paper; papers: Paper[]; onPaperChange?: (paper: Paper) => void }

export { drawingFormat, drawingSvg, drawingStatus, flattenInkTiming };
export async function flattenComposite(source: string): Promise<string | null> {
  if (source.length > 4_000_000 || /<!DOCTYPE/i.test(source)) return null;
  try { requireSafeSvg(source); } catch { return null; }
  if (!isWriterSvg(source)) return null;
  const flattened = await flattenInkTiming(source);
  return flattened === null ? null : toSvg(fromSvg(flattened));
}
/** The stored paper and the box of a composite SVG drawing, for its preview. */
export function compositePaper(source: string): { paper: Paper | undefined; box: PaperBox } {
  const drawing = fromSvg(source);
  return { paper: storedPaper(drawing), box: { x: drawing.originX ?? 0, y: drawing.originY ?? 0, width: drawing.width, height: drawing.height } };
}
export type DrawingResult = { status: 'cancelled' } | { status: 'unchanged' } | { status: 'emptied' } | { status: 'saved'; text: string };
export async function openExtendedEditor(source: string, signal?: AbortSignal, paper?: EditorPaper, storage?: EditorStorage, capabilities?: { renderMermaid?: MermaidRenderer }, themes?: DrawingThemeTarget): Promise<DrawingResult> {
  if (source.length > 4_000_000 || /<!DOCTYPE/i.test(source)) throw new Error('Unsupported or oversized drawing.');
  const format = drawingFormat(source);
  if (format === 'svg') requireSafeSvg(source);
  if ((format === 'inkml' && toInkml(fromInkml(source, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 })) !== source) ||
      (format === 'svg' && !isWriterSvg(source)) || !format) throw new Error('This drawing cannot safely be edited.');
  const mount = activeDocument.body.createDiv('inkcommons-editor-host');
  const untrack = themes?.track(mount);
  const host = mount.createDiv();
  const untrackState = trackEditorState(mount);
  try {
    const text: unknown = await editDrawing(host, source, { tool: 'free', sketch: true, full: true, ink: 'full', signal, expandable: true, minWidth: 1200, minHeight: 800, gridSpacing: paper?.gridSpacing, paper: paper?.paper, papers: paper?.papers, onPaperChange: paper?.onPaperChange, storage, renderMermaid: capabilities?.renderMermaid });
    if (typeof text !== 'string') return { status: 'cancelled' };
    if (text === source) return { status: 'unchanged' };
    if (drawingContent(text) === 'empty') return { status: drawingContent(source) === 'empty' ? 'unchanged' : 'emptied' };
    return { status: 'saved', text };
  }
  finally { untrackState(); untrack?.(); mount.remove(); }
}

import { editDrawing, drawingContent, drawingFormat, drawingSvg, drawingStatus, fromInkml, toInkml, fromSvg, toSvg, flattenInkTiming } from '@inkcommons/core/editor';
import editorStyles from '@inkcommons/core/editor/styles.css';
import timelineStyles from '@inkcommons/core/editor/timeline.css';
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
export async function openExtendedEditor(source: string, signal?: AbortSignal, grid?: { visible: boolean; spacing: number }): Promise<DrawingResult> {
  if (source.length > 4_000_000 || /<!DOCTYPE/i.test(source)) throw new Error('Unsupported or oversized drawing.');
  const format = drawingFormat(source);
  if (format === 'svg') requireSafeSvg(source);
  if ((format === 'inkml' && toInkml(fromInkml(source, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 })) !== source) ||
      (format === 'svg' && toSvg(fromSvg(source)) !== source) || !format) throw new Error('This drawing cannot safely be edited.');
  const mount = document.createElement('div');
  document.body.appendChild(mount);
  const shadow = mount.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = `:host { --bg:#f4f6f9; --surface:#fff; --text:#1c2430; --muted:#5a6577; --border:#d6dce5; --accent:#1f5fbf; --accent-contrast:#fff; --danger:#b3261e; --focus:#ffb400; --sel:rgba(31,95,191,.15); --radius:8px; color-scheme:light; }\n${editorStyles}\n${timelineStyles}`;
  const host = document.createElement('div');
  shadow.append(style, host);
  try {
    const text = await editDrawing(host, source, { tool: 'free', sketch: true, full: true, ink: 'full', signal, expandable: true, minWidth: 1200, minHeight: 800, gridVisible: grid?.visible, gridSpacing: grid?.spacing });
    if (text === null) return { status: 'cancelled' };
    if (text === source) return { status: 'unchanged' };
    if (drawingContent(text) === 'empty') return { status: drawingContent(source) === 'empty' ? 'unchanged' : 'emptied' };
    return { status: 'saved', text };
  }
  finally { mount.remove(); }
}

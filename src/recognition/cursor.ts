/** A sketch referenced at the cursor: an `inkcommons` block, an inline `inkml` block or a link to a drawing. */
export type SketchAtCursor =
  | { kind: 'block'; path: string }
  | { kind: 'inline'; xml: string }
  | { kind: 'link'; target: string };

const fence = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const links = /!?\[\[([^\]|#^]+)[^\]]*\]\]|!?\[[^\]]*\]\(\s*<?([^)>\s]+)>?(?:\s+"[^"]*")?\s*\)/g;
const drawing = /\.(?:inkml|svg)$/i;

/** Finds the sketch at a cursor position. Lines and `ch` are zero-based. */
export function sketchAtCursor(lines: readonly string[], line: number, ch: number): SketchAtCursor | null {
  // Fenced code blocks: the cursor may be on a fence or inside the block.
  for (let i = 0; i < lines.length && i <= line; i++) {
    const open = fence.exec(lines[i]);
    if (!open) continue;
    const [, marker, info] = open;
    let end = i + 1;
    while (end < lines.length && !new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`).test(lines[end])) end++;
    if (line <= end) {
      const body = lines.slice(i + 1, end).join('\n');
      const language = info.toLowerCase();
      if (language === 'inkcommons') return { kind: 'block', path: body.trim() };
      if (language === 'inkml') return { kind: 'inline', xml: body };
      return null;
    }
    i = end;
  }
  // Links on the cursor line: the one under the cursor, otherwise the nearest.
  let best: { target: string; distance: number } | null = null;
  for (const match of (lines[line] ?? '').matchAll(links)) {
    let target = (match[1] ?? match[2] ?? '').trim();
    try { target = decodeURIComponent(target); } catch { /* Keep the target as written. */ }
    if (!drawing.test(target) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
    const start = match.index, end = start + match[0].length;
    const distance = ch < start ? start - ch : ch > end ? ch - end : 0;
    if (!best || distance < best.distance) best = { target, distance };
  }
  return best ? { kind: 'link', target: best.target } : null;
}

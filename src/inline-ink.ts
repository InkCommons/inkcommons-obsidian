/** Replace a single, unchanged inline InkML block without affecting surrounding text. */
export function replaceInlineInkml(note: string, start: number, end: number, original: string, replacement: string): string {
  const lines = note.split('\n');
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end >= lines.length) throw new Error('The note changed. Reopen it before editing this drawing.');
  const opening = lines[start].match(/^ {0,3}(`{3,}|~{3,})inkml\s*$/i);
  const closing = lines[end].trim();
  if (!opening || closing[0] !== opening[1][0] || !new RegExp(`^${opening[1][0]}{${opening[1].length},}$`).test(closing)) throw new Error('The InkML block changed. Reopen the note before saving.');
  const content = lines.slice(start + 1, end).join('\n');
  if (content !== original.replace(/\n$/, '')) throw new Error('The InkML block changed. Reopen the note before saving.');
  const newContent = replacement.replace(/\n$/, '');
  // Avoid allowing generated XML to close the surrounding Markdown fence.
  if (newContent.split('\n').some(line => new RegExp(`^ {0,3}${opening[1][0]}{${opening[1].length},}\\s*$`).test(line))) throw new Error('The drawing cannot be stored safely in this block.');
  lines.splice(start + 1, end - start - 1, ...newContent.split('\n'));
  return lines.join('\n');
}

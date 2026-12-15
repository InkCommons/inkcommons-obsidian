/** Remove only a known, unchanged code block; never guess if the note moved. */
export function removeSketchBlock(note: string, start: number, end: number, path: string): string {
  const lines = note.split('\n');
  if (!Number.isInteger(start) || end !== start + 2 || start < 0 || end >= lines.length) throw new Error('The note changed. Reopen it before removing this sketch.');
  const open = lines[start]!.trim().match(/^(`{3,})inkcommons\s*$/);
  if (!open || lines[start + 1]!.trim() !== path || lines[end]!.trim() !== open[1]) throw new Error('The sketch block changed. Reopen the note before removing it.');
  lines.splice(start, 3);
  return lines.join('\n');
}

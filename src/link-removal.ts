/** Remove the exact reference that was identified, refusing a stale note. */
export function removeLinkAt(note: string, snapshot: string, from: number, to: number, original: string): string {
  if (note !== snapshot || !Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > note.length || note.slice(from, to) !== original) {
    throw new Error('The note changed. Reopen it before removing this link.');
  }
  return note.slice(0, from) + note.slice(to);
}

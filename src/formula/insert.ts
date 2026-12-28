/**
 * Where an accepted equation goes in the note, and how it is written. The occurrence of the sketch
 * is located when the formula is read: the note text then, and the offsets of the link or block in
 * it. The equation is inserted only into that text, unchanged, so it lands after the same
 * occurrence even when the note shows the same sketch twice.
 *
 * - A sketch on its own lines (a link alone on its line, an `inkml` or `inkcommons` block) gets a
 *   display equation on new lines right after it, separated by blank lines: `$$`, the LaTeX, `$$`.
 * - A sketch linked within a line of text gets an inline equation right after the link: ` $…$`.
 * - Lines inside a block quote or callout keep its `>` prefix.
 */
export interface FormulaAnchor {
  readonly notePath: string;
  /** The note text when the formula was read. */
  readonly snapshot: string;
  /** The link or block, as character offsets in `snapshot`. */
  readonly from: number;
  readonly to: number;
  readonly layout: 'block' | 'inline';
}

/** The note no longer holds the occurrence as it was read. Nothing was written. */
export class FormulaConflict extends Error {}

/** Indentation and block quote markers that start a line. */
const QUOTE = /^[ \t]*(?:>[ \t]*)*/;
const lineStart = (text: string, offset: number): number => text.lastIndexOf('\n', offset - 1) + 1;
const lineEnd = (text: string, offset: number): number => { const end = text.indexOf('\n', offset); return end < 0 ? text.length : end; };

/** A link to a sketch at `from`..`to`. It is a block when it stands alone on its line, in a block quote or not. */
export function linkAnchor(notePath: string, text: string, from: number, to: number, original: string): FormulaAnchor {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > text.length || text.slice(from, to) !== original) {
    throw new FormulaConflict('Cannot locate this sketch in the note. Reopen the note and try again.');
  }
  const line = text.slice(lineStart(text, from), lineEnd(text, to));
  return Object.freeze({ notePath, snapshot: text, from, to, layout: line.replace(QUOTE, '').trim() === original.trim() ? 'block' : 'inline' });
}

/**
 * A block from line `first` to line `last` (zero-based, inclusive). `rendered` is the note text the
 * block was rendered from: the block must still have the same lines.
 */
export function blockAnchor(notePath: string, text: string, first: number, last: number, rendered?: string): FormulaAnchor {
  const lines = text.split('\n');
  if (!Number.isInteger(first) || !Number.isInteger(last) || first < 0 || last < first || last >= lines.length) {
    throw new FormulaConflict('Cannot locate this block in the note. Reopen the note and try again.');
  }
  if (rendered !== undefined && rendered.split('\n').slice(first, last + 1).join('\n') !== lines.slice(first, last + 1).join('\n')) {
    throw new FormulaConflict('The note changed. Reopen it and read the formula again.');
  }
  const from = lines.slice(0, first).reduce((sum, line) => sum + line.length + 1, 0);
  const to = from + lines.slice(first, last + 1).join('\n').length;
  return Object.freeze({ notePath, snapshot: text, from, to, layout: 'block' });
}

/** Why `latex` cannot be inserted, or null. */
export function latexProblem(latex: string): string | null {
  if (!latex.trim()) return 'Enter the LaTeX of the equation.';
  // An unescaped dollar sign would end the equation early.
  if (/(?:^|[^\\])(?:\\\\)*\$/.test(latex)) return 'Remove the $ signs: InkCommons adds the equation delimiters.';
  return null;
}

/**
 * The text to insert after the occurrence, and where. Refuses a note that is not the text the
 * formula was read from, and LaTeX that cannot be inserted.
 */
export function formulaInsertion(text: string, anchor: FormulaAnchor, latex: string): { at: number; text: string } {
  if (text !== anchor.snapshot) throw new FormulaConflict('The note changed.');
  const problem = latexProblem(latex);
  if (problem) throw new Error(problem);
  if (anchor.layout === 'inline') {
    const next = text.charAt(anchor.to);
    // A digit or letter right after the closing dollar would keep it from ending the equation.
    return { at: anchor.to, text: ` $${latex.trim().replace(/\s+/g, ' ')}$${/[\p{L}\p{N}]/u.test(next) ? ' ' : ''}` };
  }
  const start = lineStart(text, anchor.from), at = lineEnd(text, anchor.to);
  const prefix = QUOTE.exec(text.slice(start, at))![0];
  const blank = prefix.trimEnd();
  const lines = latex.split('\n').map(line => line.trimEnd()).filter(line => line.trim());
  let insert = `\n${blank}\n${prefix}$$\n${lines.map(line => prefix + line).join('\n')}\n${prefix}$$`;
  // Keep a blank line before the text that follows.
  const following = text.slice(at + 1, lineEnd(text, at + 1));
  if (at < text.length && following.replace(/^[ \t>]*/, '') !== '') insert += `\n${blank}`;
  return { at, text: insert };
}

/** `text` with the equation inserted. */
export function insertFormula(text: string, anchor: FormulaAnchor, latex: string): string {
  const { at, text: insert } = formulaInsertion(text, anchor, latex);
  return text.slice(0, at) + insert + text.slice(at);
}

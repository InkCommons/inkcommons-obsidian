import { describe, expect, it } from 'vitest';
import { removeLinkAt } from '../src/link-removal';

describe('remove a sketch link', () => {
  it('removes just the selected occurrence and retains surrounding text and identical links', () => {
    const link = '[[Sketch.inkml]]';
    const note = `Before ${link} after\nSecond ${link}.`;
    const start = note.lastIndexOf(link);
    expect(removeLinkAt(note, note, start, start + link.length, link)).toBe(`Before ${link} after\nSecond .`);
  });
  it('preserves Markdown formatting, percent-encoded paths, emoji and other text', () => {
    const link = '[My sketch](%F0%9F%95%B5%EF%B8%8F%20private/test.inkml)';
    const note = `A ${link} B`;
    expect(removeLinkAt(note, note, 2, 2 + link.length, link)).toBe('A  B');
  });
  it('refuses edits made after confirmation and stale or invalid positions', () => {
    const note = 'One [[a.inkml]] two'; const start = note.indexOf('[[');
    expect(() => removeLinkAt(note + ' changed', note, start, start + 11, '[[a.inkml]]')).toThrow();
    expect(() => removeLinkAt(note, note, start + 1, start + 12, '[[a.inkml]]')).toThrow();
    expect(() => removeLinkAt(note, note, -1, 4, 'x')).toThrow();
  });
});

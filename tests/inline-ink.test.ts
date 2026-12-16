import { describe, expect, it } from 'vitest';
import { replaceInlineInkml } from '../src/inline-ink';

describe('inline InkML blocks', () => {
  it('updates only the selected block and keeps surrounding text and fence', () => {
    const note = 'Before\n~~~inkml\n<ink>\n<trace/>\n</ink>\n~~~\nAfter';
    expect(replaceInlineInkml(note, 1, 5, '<ink>\n<trace/>\n</ink>\n', '<ink/>\n')).toBe('Before\n~~~inkml\n<ink/>\n~~~\nAfter');
  });
  it('refuses stale content, wrong fences and fence injection', () => {
    const note = '```inkml\n<ink/>\n```';
    expect(() => replaceInlineInkml(note, 0, 2, '<other/>', '<ink/>')).toThrow();
    expect(() => replaceInlineInkml(note, 0, 2, '<ink/>', '```')).toThrow();
    expect(() => replaceInlineInkml('```inkml\n<ink/>\n~~~', 0, 2, '<ink/>', '<ink/>')).toThrow();
  });
});

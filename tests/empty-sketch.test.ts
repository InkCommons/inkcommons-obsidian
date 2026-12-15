// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { emptyDrawing } from '@inkcommons/core';
import { parseOwned, serialize } from '../src/sketch';
import { removeSketchBlock } from '../src/empty-sketch';

describe('empty sketches', () => {
  it('can be saved and reopened as InkML', () => {
    const xml = serialize(emptyDrawing());
    expect(xml).toContain('<ink');
    expect(parseOwned(xml).shapes).toEqual([]);
  });
  it('removes only the indicated sketch block and preserves other content', () => {
    const note = 'Before\n```inkcommons\nassets/empty.inkml\n```\nAfter\n';
    expect(removeSketchBlock(note, 1, 3, 'assets/empty.inkml')).toBe('Before\nAfter\n');
  });
  it('refuses stale sections, other paths, and content with extra lines', () => {
    const note = 'Before\n```inkcommons\nassets/empty.inkml\n```\nAfter\n';
    expect(() => removeSketchBlock(note, 0, 3, 'assets/empty.inkml')).toThrow();
    expect(() => removeSketchBlock(note, 1, 3, 'assets/other.inkml')).toThrow();
    expect(() => removeSketchBlock('```inkcommons\nassets/empty.inkml\nextra\n```', 0, 3, 'assets/empty.inkml')).toThrow();
  });
});

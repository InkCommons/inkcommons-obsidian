import { describe, expect, it } from 'vitest';
import { resolveSketchFolder } from '../src/storage';

describe('sketch storage folders', () => {
  it('resolves fixed folders from the vault root', () => {
    expect(resolveSketchFolder('fixed', 'Sketches/2026', 'Notes/Topic.md')).toBe('Sketches/2026');
    expect(resolveSketchFolder('fixed', '', 'Notes/Topic.md')).toBe('');
  });
  it('resolves folders relative to the note, including vault-root notes', () => {
    expect(resolveSketchFolder('relative', 'Ink', 'Notes/Topic.md')).toBe('Notes/Ink');
    expect(resolveSketchFolder('relative', '', 'Notes/Topic.md')).toBe('Notes');
    expect(resolveSketchFolder('relative', 'Ink', 'Topic.md')).toBe('Ink');
  });
  it('rejects absolute paths and traversal outside the configured folder', () => {
    for (const path of ['/absolute', '../elsewhere', 'Ink/../elsewhere', 'Ink\\child', 'Ink//child', './Ink']) {
      expect(() => resolveSketchFolder('relative', path, 'Notes/Topic.md')).toThrow();
    }
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, recognitionSettings, resolveSketchFolder } from '../src/storage';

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

describe('recognition settings', () => {
  it('defaults to automatic output, delayed marks moved after their letter, and the app language', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ recognitionOutput: 'auto', recognitionMarkOrder: 'strokes', recognitionDebug: false, formulaReading: false });
    expect(recognitionSettings({}, 'fr')).toEqual({ recognitionLanguage: 'fr', recognitionOutput: 'auto', recognitionMarkOrder: 'strokes', recognitionDebug: false, formulaReading: false });
    expect(recognitionSettings({}, 'fr-CA').recognitionLanguage).toBe('fr');
    expect(recognitionSettings({}, 'de').recognitionLanguage).toBe('en');
  });
  it('keeps valid saved choices and replaces invalid ones', () => {
    expect(recognitionSettings({ recognitionLanguage: 'en', recognitionOutput: 'inline-math', recognitionMarkOrder: 'split', recognitionDebug: true, formulaReading: true }, 'fr'))
      .toEqual({ recognitionLanguage: 'en', recognitionOutput: 'inline-math', recognitionMarkOrder: 'split', recognitionDebug: true, formulaReading: true });
    expect(recognitionSettings({ recognitionLanguage: 'es', recognitionOutput: 'math', recognitionMarkOrder: 1, recognitionDebug: 'yes', formulaReading: 'on' }, 'en'))
      .toEqual({ recognitionLanguage: 'en', recognitionOutput: 'auto', recognitionMarkOrder: 'strokes', recognitionDebug: false, formulaReading: false });
  });
});

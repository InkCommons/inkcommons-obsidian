import { describe, expect, it } from 'vitest';
import { sketchAtCursor } from '../src/recognition/cursor';

const note = [
  '# Title',                        // 0
  '```inkcommons',                  // 1
  'Sketches/a.inkml',               // 2
  '```',                            // 3
  'Text with ![[b.inkml]] and [c](Ink/c%20d.svg).', // 4
  '~~~inkml',                       // 5
  '<ink xmlns="http://www.w3.org/2003/InkML"/>', // 6
  '~~~',                            // 7
  '```js',                          // 8
  'const x = "[[e.inkml]]";',       // 9
  '```',                            // 10
  'No sketch here [[f.md]] or [g](https://example.com/g.inkml)', // 11
];

describe('sketch at the cursor', () => {
  it('finds an inkcommons block from its fences or its path', () => {
    for (const line of [1, 2, 3]) expect(sketchAtCursor(note, line, 0)).toEqual({ kind: 'block', path: 'Sketches/a.inkml' });
  });

  it('finds an inline InkML block', () => {
    expect(sketchAtCursor(note, 6, 3)).toEqual({ kind: 'inline', xml: '<ink xmlns="http://www.w3.org/2003/InkML"/>' });
  });

  it('picks the link under the cursor, otherwise the nearest one on the line', () => {
    expect(sketchAtCursor(note, 4, 14)).toEqual({ kind: 'link', target: 'b.inkml' });
    expect(sketchAtCursor(note, 4, 40)).toEqual({ kind: 'link', target: 'Ink/c d.svg' });
    expect(sketchAtCursor(note, 4, 0)).toEqual({ kind: 'link', target: 'b.inkml' });
    expect(sketchAtCursor(note, 4, 200)).toEqual({ kind: 'link', target: 'Ink/c d.svg' });
  });

  it('ignores other code blocks, non-drawing links and external URLs', () => {
    expect(sketchAtCursor(note, 9, 15)).toBeNull();
    expect(sketchAtCursor(note, 11, 20)).toBeNull();
    expect(sketchAtCursor(note, 0, 0)).toBeNull();
  });

  it('treats an unclosed block as running to the end of the note', () => {
    expect(sketchAtCursor(['```inkcommons', 'x.inkml'], 1, 0)).toEqual({ kind: 'block', path: 'x.inkml' });
  });
});

// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { Compartment } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { cursiveExtension } from '../src/cursive-extension';
import { livePreviewSelector, mountCursiveTyping, typingOptions } from '../src/cursive/typing.js';

vi.mock('obsidian', async () => {
  const { StateField } = await import('@codemirror/state');
  return {
    editorInfoField: StateField.define({ create: () => ({ file: { path: 'Sample.md' } }), update: v => v }),
    editorLivePreviewField: StateField.define({ create: () => true, update: v => v }),
  };
});
vi.mock('../src/cursive/typing.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/cursive/typing.js')>(),
  mountCursiveTyping: vi.fn(() => ({ refresh: vi.fn(), configure: vi.fn(), dispose: vi.fn() })),
}));

it('mounts only in enabled Live Preview notes and preserves text and cursor', () => {
  const mode = new Compartment();
  let options = typingOptions(undefined);
  const adapter = cursiveExtension(() => options, vi.fn());
  const view = new EditorView({
    parent: document.body, doc: 'École', extensions: [editorInfoField, mode.of(editorLivePreviewField), adapter.extension],
  });
  const mount = vi.mocked(mountCursiveTyping);
  try {
    expect(mount).not.toHaveBeenCalled();
    options = typingOptions({ enabled: true, pen: true, left: true });
    adapter.configure();
    const layer = mount.mock.results[0].value;
    expect(mount.mock.calls[0][1]).toBe(livePreviewSelector);
    const range = document.createRange();
    range.selectNodeContents(view.contentDOM.querySelector('.cm-line')!.firstChild!);
    const align = mount.mock.calls[0][4]!;
    expect(align([{ range, tracking: -0.8 }])).toBe(true);
    expect(view.contentDOM.querySelector<HTMLElement>('.inkcommons-word')?.style.letterSpacing).toBe('-0.8px');
    expect(view.state.doc.toString()).toBe('École');
    // Changing the capital mode changes the width of the same word.
    const realign = () => {
      const current = document.createRange();
      current.selectNodeContents(view.contentDOM.querySelector('.inkcommons-word')!.firstChild!);
      return align([{ range: current, tracking: 1.25 }]);
    };
    expect(realign()).toBe(true);
    expect(view.contentDOM.querySelector<HTMLElement>('.inkcommons-word')?.style.letterSpacing).toBe('1.25px');
    expect(realign()).toBe(false);
    view.dispatch({ changes: { from: 5, insert: 's' }, selection: { anchor: 6 }, userEvent: 'input.type' });
    expect(layer.refresh).toHaveBeenCalledWith(true);
    options = { ...options, animate: false };
    adapter.configure();
    expect(layer.configure).toHaveBeenCalledWith(options);
    view.dispatch({ effects: mode.reconfigure([]) });
    expect(layer.dispose).toHaveBeenCalledOnce();
    view.dispatch({ effects: mode.reconfigure(editorLivePreviewField) });
    expect(mount).toHaveBeenCalledTimes(2);
    adapter.dispose();
    expect(mount.mock.results[1].value.dispose).toHaveBeenCalledOnce();
    expect(view.state.doc.toString()).toBe('Écoles');
    expect(view.state.selection.main.head).toBe(6);
  } finally { view.destroy(); }
});

it('keeps link labels native and ornaments sentence initials by default', () => {
  for (const input of [undefined, {}, { links: 'true', ornateCapitals: 'bad' }]) {
    expect(typingOptions(input)).toMatchObject({ links: false, ornateCapitals: 'sentence' });
  }
  for (const ornateCapitals of ['sentence', 'word', 'always', 'never']) {
    const input = { links: true, ornateCapitals };
    expect(typingOptions(input)).toMatchObject(input);
  }
});

it('leaves nested table cell editors native', () => {
  const parent = document.createElement('div');
  parent.className = 'cm-table-widget';
  document.body.append(parent);
  const adapter = cursiveExtension(() => typingOptions({ enabled: true }), vi.fn());
  const mount = vi.mocked(mountCursiveTyping);
  const count = mount.mock.calls.length;
  const view = new EditorView({
    parent, doc: 'Editing', extensions: [editorInfoField, editorLivePreviewField, adapter.extension],
  });
  try {
    adapter.configure();
    expect(mount).toHaveBeenCalledTimes(count);
  } finally {
    view.destroy();
    adapter.dispose();
    parent.remove();
  }
});

it('marks the lines that hold an embedded widget instead of using :has(.cm-embed-block)', async () => {
  const { Decoration, WidgetType } = await import('@codemirror/view');
  const { EMBED_LINE } = await import('../src/cursive-extension');
  class Embed extends WidgetType {
    toDOM() { const el = document.createElement('span'); el.className = 'math math-block cm-embed-block'; return el; }
  }
  // Obsidian renders inline `$$…$$` as a widget inside the line.
  const widget = new Compartment();
  const { StateField } = await import('@codemirror/state');
  const embedAt = (pos: number) => StateField.define({
    create: () => Decoration.set([Decoration.replace({ widget: new Embed() }).range(pos, pos + 5)]),
    update: (set, tr) => set.map(tr.changes),
    provide: field => EditorView.decorations.from(field),
  });
  let options = typingOptions({ enabled: true });
  const adapter = cursiveExtension(() => options, vi.fn());
  const view = new EditorView({
    parent: document.body, doc: 'one\ntwo $$x$$ two\nthree',
    extensions: [editorInfoField, editorLivePreviewField, widget.of(embedAt(8)), adapter.extension],
  });
  const settle = () => new Promise(resolve => setTimeout(resolve));
  const marked = () => Array.from(view.contentDOM.querySelectorAll('.cm-line')).map(line => line.classList.contains(EMBED_LINE));
  try {
    await settle();
    expect(marked()).toEqual([false, true, false]);
    // The mark follows the line through edits.
    view.dispatch({ changes: { from: 0, insert: 'zero\n' } });
    await settle();
    expect(marked()).toEqual([false, false, true, false]);
    // A line loses the mark when its widget goes, as when the cursor reveals the source.
    view.dispatch({ effects: widget.reconfigure([]) });
    await settle();
    expect(marked()).toEqual([false, false, false, false]);
    view.dispatch({ effects: widget.reconfigure(embedAt(23)) });
    await settle();
    expect(marked()).toEqual([false, false, false, true]);
    // Without the typing layer nothing is marked.
    options = typingOptions({ enabled: false });
    adapter.configure();
    view.dispatch({});
    await settle();
    expect(marked()).toEqual([false, false, false, false]);
  } finally { adapter.dispose(); view.destroy(); }
});

it('marks the content while link labels are painted, for their underline', async () => {
  const { LINK_INK } = await import('../src/cursive-extension');
  let options = typingOptions({ enabled: true });
  const adapter = cursiveExtension(() => options, vi.fn());
  const view = new EditorView({ parent: document.body, doc: '[a](b)', extensions: [editorInfoField, editorLivePreviewField, adapter.extension] });
  const marked = () => view.contentDOM.classList.contains(LINK_INK);
  try {
    expect(marked()).toBe(false);
    options = typingOptions({ enabled: true, links: true });
    adapter.configure();
    expect(marked()).toBe(true);
    view.dispatch({ changes: { from: 0, insert: 'x' } });
    expect(marked()).toBe(true);
    options = typingOptions({ enabled: false, links: true });
    adapter.configure();
    expect(marked()).toBe(false);
  } finally { adapter.dispose(); view.destroy(); }
});

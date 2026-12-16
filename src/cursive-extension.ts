import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { mountCursiveTyping, type TypingLayer, type TypingOptions } from './cursive/typing.js';

export function cursiveExtension(settings: () => TypingOptions, unavailable: () => void) {
  const editors = new Set<CursiveView>();
  let disposed = false;

  class CursiveView {
    private layer?: TypingLayer;
    private file?: string;

    constructor(private view: EditorView) {
      editors.add(this);
      this.sync();
    }

    sync(configured = false) {
      const state = this.view.state;
      const options = settings();
      const file = !disposed && options.enabled && state.field(editorLivePreviewField, false)
        ? state.field(editorInfoField, false)?.file?.path : undefined;
      if (file !== this.file) {
        this.layer?.dispose();
        this.layer = undefined;
        this.file = file;
        if (file) this.layer = mountCursiveTyping(this.view.contentDOM, ':scope > .cm-line', options, unavailable);
      } else if (configured) this.layer?.configure(options);
    }

    update(update: ViewUpdate) {
      this.sync();
      if (update.docChanged || update.viewportChanged)
        this.layer?.refresh(update.transactions.some(t => t.isUserEvent('input.type')));
    }

    destroy() {
      editors.delete(this);
      this.layer?.dispose();
      this.layer = undefined;
    }
  }

  return {
    extension: ViewPlugin.fromClass(CursiveView),
    configure() { for (const editor of editors) editor.sync(true); },
    dispose() { disposed = true; for (const editor of editors) editor.destroy(); },
  };
}

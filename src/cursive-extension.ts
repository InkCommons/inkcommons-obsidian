import { StateEffect } from '@codemirror/state';
import { Decoration, ViewPlugin, type EditorView, type ViewUpdate, type DecorationSet } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { livePreviewSelector, mountCursiveTyping, type TypingLayer, type TypingOptions, type WordMetric } from './cursive/typing.js';

const setSpacing = StateEffect.define<DecorationSet>();
/** The letter-spacing style of a word mark. Decoration specs are untyped. */
const spacingOf = (mark: Decoration): unknown => (mark.spec as { attributes?: { style?: unknown } }).attributes?.style;

export function cursiveExtension(settings: () => TypingOptions, unavailable: () => void) {
  const editors = new Set<CursiveView>();
  let disposed = false;

  class CursiveView {
    private layer?: TypingLayer;
    private file?: string;
    spacing = Decoration.none;

    constructor(private view: EditorView) {
      editors.add(this);
      this.sync();
    }

    // Let CodeMirror lay out the native text, cursor and links together. Never
    // wrap text nodes ourselves or move the painted words away from hit targets.
    private align(metrics: WordMetric[]) {
      if (this.view.composing || disposed) return false;
      const marks = [];
      for (const { range, tracking } of metrics) {
        const from = this.view.posAtDOM(range.startContainer, range.startOffset);
        const to = this.view.posAtDOM(range.endContainer, range.endOffset);
        if (from >= to || this.view.state.sliceDoc(from, to) !== range.toString()) continue;
        marks.push(Decoration.mark({
          class: 'inkcommons-word',
          attributes: { style: 'letter-spacing: ' + tracking + 'px' },
        }).range(from, to));
      }
      const next = Decoration.set(marks, true);
      // A settings change can keep every range intact while changing
      // the advance of a word. Compare the spacing values explicitly.
      if (this.spacing.size === next.size) {
        const a = this.spacing.iter(), b = next.iter();
        while (a.value && b.value && a.from === b.from && a.to === b.to &&
          spacingOf(a.value) === spacingOf(b.value)) {
          a.next();
          b.next();
        }
        if (!a.value && !b.value) return false;
      }
      this.view.dispatch({ effects: setSpacing.of(next) });
      return true;
    }

    sync(configured = false) {
      const state = this.view.state;
      const options = settings();
      // A focused cell can have a nested CodeMirror view. Only the note
      // paints the widget and the cell editor always keeps native text.
      const file = !disposed && options.enabled && state.field(editorLivePreviewField, false)
        && !this.view.contentDOM.closest('.cm-table-widget, .cm-callout')
        ? state.field(editorInfoField, false)?.file?.path : undefined;
      if (file !== this.file) {
        this.layer?.dispose();
        this.layer = undefined;
        this.file = file;
        if (configured && this.spacing.size) this.view.dispatch({ effects: setSpacing.of(Decoration.none) });
        this.spacing = Decoration.none;
        if (file) this.layer = mountCursiveTyping(this.view.contentDOM, livePreviewSelector, options, unavailable,
          metrics => this.align(metrics));
      } else if (configured) this.layer?.configure(options);
    }

    update(update: ViewUpdate) {
      if (update.docChanged) {
        // Re-tokenize edited lines, including joined words and deleted spaces.
        const dirty: [number, number][] = [];
        update.changes.iterChangedRanges((a, b) => {
          dirty.push([update.startState.doc.lineAt(a).from, update.startState.doc.lineAt(b).to]);
        });
        this.spacing = this.spacing.update({
          filter: (from, to) => !dirty.some(([a, b]) => from <= b && to >= a),
        }).map(update.changes);
      }
      for (const tr of update.transactions)
        for (const effect of tr.effects)
          if (effect.is(setSpacing)) this.spacing = effect.value;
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
    extension: ViewPlugin.fromClass(CursiveView, { decorations: instance => instance.spacing }),
    configure() { for (const editor of editors) editor.sync(true); },
    dispose() { disposed = true; for (const editor of editors) editor.destroy(); },
  };
}

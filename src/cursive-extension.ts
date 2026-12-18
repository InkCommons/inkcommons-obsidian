import { StateEffect } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, type ViewUpdate, type DecorationSet } from '@codemirror/view';
import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { livePreviewSelector, mountCursiveTyping, type TypingLayer, type TypingOptions, type WordMetric } from './cursive/typing.js';

const setSpacing = StateEffect.define<DecorationSet>();
const setEmbedLines = StateEffect.define<DecorationSet>();
/** Marks a line that holds an Obsidian widget such as inline `$$…$$`, so typing.css keeps its sizing. */
export const EMBED_LINE = 'inkcommons-embed-line';
const embedLine = Decoration.line({ class: EMBED_LINE });
/** Set on the content while link labels are painted, so styles.base.css draws their underline. */
export const LINK_INK = 'inkcommons-link-ink';
/** The start of each line of the content that contains a `.cm-embed-block`, in document order. */
export function embedLineStarts(view: EditorView): number[] {
  const starts = new Set<number>();
  for (const line of Array.from(view.contentDOM.children)) {
    if (!line.classList.contains('cm-line') || !line.querySelector('.cm-embed-block')) continue;
    starts.add(view.state.doc.lineAt(view.posAtDOM(line, 0)).from);
  }
  return [...starts].sort((a, b) => a - b);
}
/** The letter-spacing style of a word mark. Decoration specs are untyped. */
const spacingOf = (mark: Decoration): unknown => (mark.spec as { attributes?: { style?: unknown } }).attributes?.style;

export function cursiveExtension(settings: () => TypingOptions, unavailable: () => void) {
  const editors = new Set<CursiveView>();
  let disposed = false;

  class CursiveView {
    private layer?: TypingLayer;
    private file?: string;
    spacing = Decoration.none;
    embeds = Decoration.none;
    linkInk = false;
    private destroyed = false;

    constructor(private view: EditorView) {
      editors.add(this);
      this.sync();
      queueMicrotask(() => this.markEmbedLines());
    }

    // typing.css keeps the theme's sizing on a line with an embedded widget. Obsidian decides
    // where its widgets go, so read the rendered lines once CodeMirror has updated them: the
    // microtask runs before the next frame is drawn. This replaces `:has(.cm-embed-block)`.
    private markEmbedLines() {
      if (this.destroyed) return;
      const starts = this.layer ? embedLineStarts(this.view) : [];
      const current: number[] = [];
      for (let it = this.embeds.iter(); it.value; it.next()) current.push(it.from);
      if (starts.length === current.length && starts.every((start, i) => start === current[i])) return;
      this.view.dispatch({ effects: setEmbedLines.of(Decoration.set(starts.map(start => embedLine.range(start)))) });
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
      const linkInk = !!this.layer && options.links;
      if (linkInk !== this.linkInk) {
        this.linkInk = linkInk;
        // Inside an update CodeMirror reads the content attributes afterwards.
        if (configured) this.view.dispatch({});
      }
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
        this.embeds = this.embeds.map(update.changes);
      }
      for (const tr of update.transactions)
        for (const effect of tr.effects) {
          if (effect.is(setSpacing)) this.spacing = effect.value;
          if (effect.is(setEmbedLines)) this.embeds = effect.value;
        }
      this.sync();
      if (update.docChanged || update.viewportChanged)
        this.layer?.refresh(update.transactions.some(t => t.isUserEvent('input.type')));
      queueMicrotask(() => this.markEmbedLines());
    }

    destroy() {
      this.destroyed = true;
      editors.delete(this);
      this.layer?.dispose();
      this.layer = undefined;
    }
  }

  return {
    extension: ViewPlugin.fromClass(CursiveView, {
      decorations: instance => instance.spacing,
      provide: plugin => [
        EditorView.decorations.of(view => view.plugin(plugin)?.embeds ?? Decoration.none),
        EditorView.contentAttributes.of(view => view.plugin(plugin)?.linkInk ? { class: LINK_INK } : null),
      ],
    }),
    configure() { for (const editor of editors) editor.sync(true); },
    dispose() { disposed = true; for (const editor of editors) editor.destroy(); },
  };
}

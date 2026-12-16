import { App, TFile, editorInfoField, editorLivePreviewField } from 'obsidian';
import { StateEffect, StateField, type EditorState, type Extension } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet } from '@codemirror/view';

export interface LiveInkReference { view: EditorView; from: number; to: number; original: string }

/** A widget owns its asynchronous preview and disposes it when CodeMirror removes it. */
class InkWidget extends WidgetType {
  private cleanups = new WeakMap<HTMLElement, () => void>();
  constructor(private file: TFile, private notePath: string, private revision: number, private from: number, private to: number, private original: string, private mount: (el: HTMLElement, file: TFile, notePath: string, reference: LiveInkReference) => () => void) { super(); }
  eq(other: InkWidget): boolean { return this.file.path === other.file.path && this.notePath === other.notePath && this.revision === other.revision && this.from === other.from && this.to === other.to && this.original === other.original; }
  toDOM(view: EditorView): HTMLElement {
    const el = view.dom.ownerDocument.createElement('div'); el.className = 'inkcommons-live-widget';
    this.cleanups.set(el, this.mount(el, this.file, this.notePath, { view, from: this.from, to: this.to, original: this.original })); return el;
  }
  destroy(el: HTMLElement): void { this.cleanups.get(el)?.(); this.cleanups.delete(el); }
  ignoreEvent(): boolean { return true; }
}

/** Standalone links only: retain normal editing for inline links, code blocks and ambiguous cache entries. */
export function createInkLivePreview(app: App, mount: (el: HTMLElement, file: TFile, notePath: string, reference: LiveInkReference) => () => void, showFilename: () => boolean): { extension: Extension; refresh: () => void } {
  const refreshEffect = StateEffect.define<null>();
  const views = new Set<EditorView>();
  const build = (state: EditorState): DecorationSet => {
    if (!state.field(editorLivePreviewField, false)) return Decoration.none;
    const note = state.field(editorInfoField, false)?.file;
    if (!(note instanceof TFile)) return Decoration.none;
    const links = app.metadataCache.getFileCache(note)?.links ?? [];
    const ranges = [];
    for (const reference of links) {
      const start = reference.position.start.offset, end = reference.position.end.offset;
      if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > state.doc.length) continue;
      if (state.doc.sliceString(start, end) !== reference.original) continue;
      const line = state.doc.lineAt(start);
      if (end > line.to || line.text.trim() !== reference.original.trim()) continue;
      if (state.selection.ranges.some(selection => selection.from <= line.to && selection.to >= line.from)) continue;
      let file = app.metadataCache.getFirstLinkpathDest(reference.link, note.path);
      if (!file) {
        try { file = app.metadataCache.getFirstLinkpathDest(decodeURIComponent(reference.link), note.path); } catch { continue; }
      }
      if (!(file instanceof TFile) || file.extension.toLowerCase() !== 'inkml') continue;
      const label = reference.displayText;
      const isFilename = !label || [file.name, file.basename, file.path, reference.link].includes(label);
      const widget = new InkWidget(file, note.path, file.stat.mtime, start, end, reference.original, mount);
      if (showFilename() || !isFilename) ranges.push(Decoration.widget({ widget, block: true, side: 1 }).range(line.to));
      else ranges.push(Decoration.replace({ widget, block: true }).range(line.from, line.to));
    }
    return Decoration.set(ranges, true);
  };
  const field = StateField.define<DecorationSet>({
    create: build,
    update(value, transaction) {
      if (transaction.docChanged || transaction.selection || transaction.effects.length) return build(transaction.state);
      return value;
    },
    provide: field => EditorView.decorations.from(field),
  });
  const track = ViewPlugin.fromClass(class {
    constructor(private view: EditorView) { views.add(view); }
    destroy(): void { views.delete(this.view); }
  });
  return { extension: [field, track], refresh: () => { for (const view of views) view.dispatch({ effects: refreshEffect.of(null) }); } };
}

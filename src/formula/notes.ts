import { MarkdownView, TFile, type App, type EventRef } from 'obsidian';
import type { FormulaNotes } from './reading';

/**
 * Notes for inserting equations. A note open in an editor is read from and written through that
 * editor, so an insertion is one change that Undo reverts; otherwise the file is rewritten only if
 * it still holds the expected text.
 *
 * The revision of a note changes on every editor change (undo and redo included), and on each
 * rename, deletion and write of a note that no editor shows. Writes of a note open in an editor
 * are its own saves; changes from elsewhere reach that editor, and the text is compared before
 * anything is written in any case.
 */
export class ObsidianFormulaNotes implements FormulaNotes {
  private readonly revisions = new Map<string, number>();
  private readonly listeners = new Map<string, Set<() => void>>();
  constructor(private app: App) {}

  /** The events to register with the plugin. */
  events(): EventRef[] {
    const { vault, workspace } = this.app;
    return [
      workspace.on('editor-change', (_editor, info) => { if (info.file) this.changed(info.file.path); }),
      vault.on('modify', file => { if (!this.views(file.path).length) this.changed(file.path); }),
      vault.on('rename', (file, oldPath) => { this.changed(oldPath); this.changed(file.path); }),
      vault.on('delete', file => this.changed(file.path)),
    ];
  }

  changed(path: string): void {
    this.revisions.set(path, (this.revisions.get(path) ?? 0) + 1);
    for (const listener of [...this.listeners.get(path) ?? []]) listener();
  }

  revision(path: string): number { return this.revisions.get(path) ?? 0; }

  watch(path: string, listener: () => void): () => void {
    const set = this.listeners.get(path) ?? new Set<() => void>();
    set.add(listener); this.listeners.set(path, set);
    return () => { set.delete(listener); if (!set.size) this.listeners.delete(path); };
  }

  /** Editors of the note, the one containing `near` first. */
  private views(path: string, near?: HTMLElement): MarkdownView[] {
    const views = this.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.view)
      .filter((view): view is MarkdownView => view instanceof MarkdownView && view.file?.path === path);
    return near ? views.sort((a, b) => Number(b.containerEl.contains(near)) - Number(a.containerEl.contains(near))) : views;
  }

  /** The current text of the note, from its editor when it is open. */
  async read(path: string, near?: HTMLElement): Promise<string> {
    const view = this.views(path, near)[0];
    if (view) return view.editor.getValue();
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error('The note was moved or deleted.');
    return this.app.vault.read(file);
  }

  async insert(path: string, expected: string, at: number, text: string, near?: HTMLElement): Promise<'inserted' | 'conflict'> {
    const view = this.views(path, near)[0];
    if (view) {
      const { editor } = view;
      if (editor.getValue() !== expected) return 'conflict';
      const position = editor.offsetToPos(at);
      editor.replaceRange(text, position, position, 'inkcommons-formula');
      return 'inserted';
    }
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return 'conflict';
    let conflict = false;
    try {
      await this.app.vault.process(file, current => {
        if (current !== expected) { conflict = true; throw new Error('The note changed.'); }
        return current.slice(0, at) + text + current.slice(at);
      });
    } catch (error) { if (conflict) return 'conflict'; throw error; }
    return 'inserted';
  }
}

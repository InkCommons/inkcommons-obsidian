import { Modal, type App } from 'obsidian';
import type { FormulaArtifact, FormulaModel, FormulaPreviewHandle, FormulaSession } from '@inkcommons/plugin';
import { formatBytes } from '../recognition/model';

const host = (url: string): string => { try { return new URL(url).host; } catch { return url; } };

/** Asks before downloading the files of the formula reader. */
export class FormulaDownloadModal extends Modal {
  private confirmed = false;
  constructor(app: App, private files: readonly FormulaArtifact[], private model: FormulaModel, private complete: (confirmed: boolean) => void) { super(app); }
  onOpen(): void {
    this.titleEl.setText('Download the formula reader?');
    const total = this.files.reduce((sum, file) => sum + file.bytes, 0);
    const sources = [...new Set(this.files.map(file => host(file.url)))].join(' and ');
    this.contentEl.createEl('p', { text: `To read handwritten formulas, InkCommons needs the ${this.model.id} research preview. It will download ${formatBytes(total)} once from ${sources}:` });
    const list = this.contentEl.createEl('ul');
    for (const file of this.files) list.createEl('li', { text: `${file.path} (${formatBytes(file.bytes)})` });
    const card = this.contentEl.createEl('p', { text: 'Each file is checked against a pinned size and SHA-256 digest and stored in the plugin folder. Reading then runs locally on this device: no ink leaves the device. ' });
    card.createEl('a', { text: 'Model card', href: this.model.card });
    const buttons = this.contentEl.createDiv('inkcommons-sketch-actions');
    buttons.createEl('button', { text: 'Cancel' }).onclick = () => this.close();
    buttons.createEl('button', { text: 'Download', cls: 'mod-cta' }).onclick = () => { this.confirmed = true; this.close(); };
  }
  onClose(): void { this.contentEl.empty(); this.complete(this.confirmed); }
}

/**
 * The reading of a formula beside its handwriting. The shared plugin's preview draws the strokes,
 * the MathJax rendering (or the LaTeX), the other readings and one symbol's alternatives. Closing
 * the window drops the reading; nothing is written to the drawing or the note.
 */
export class FormulaModal extends Modal {
  private preview: FormulaPreviewHandle | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly lifetime = new AbortController();
  constructor(app: App, private session: FormulaSession, private model: FormulaModel) { super(app); }
  /** Settles after the first rendering. */
  get ready(): Promise<unknown> { return this.preview?.ready ?? Promise.resolve(); }
  onOpen(): void {
    this.modalEl.addClass('inkcommons-formula-modal');
    this.titleEl.setText('Formula reading');
    const note = this.contentEl.createEl('p', { cls: 'inkcommons-formula-note', text: `Research preview (${this.model.id}): check the reading. Choose a symbol to highlight its strokes and see its alternatives; dashed strokes belong to no symbol. The reading stays on this device and is not saved. ` });
    note.createEl('a', { text: 'Model card', href: this.model.card });
    this.preview = this.session.mount(this.contentEl.createDiv('inkcommons-formula-host'), { signal: this.lifetime.signal });
    // The reading ends when the plugin unloads.
    this.unsubscribe = this.session.subscribe(() => { if (this.session.closed) this.close(); });
  }
  onClose(): void {
    this.unsubscribe?.(); this.unsubscribe = null;
    this.lifetime.abort();
    this.session.close();
    this.contentEl.empty();
  }
}

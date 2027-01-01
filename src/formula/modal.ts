import { Modal, type App } from 'obsidian';
import type { FormulaArtifact, FormulaModel, FormulaPreviewHandle, FormulaSession, FormulaStrokeSelection } from '@inkcommons/plugin';
import { LatexEditor, type LatexAnswer } from './latex-editor';
import type { FormulaView, FormulaViewOptions } from './reading';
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

type StrokeSelector = (container: HTMLElement, signal: AbortSignal) => Promise<FormulaStrokeSelection>;

/**
 * The strokes of a formula, chosen in the shared plugin's selection view: a loop drawn around them,
 * a tap or click on a stroke, or the keyboard. **Read formula** in the view confirms; its
 * **Cancel**, Escape, the close button and closing the window cancel. The window closes when the
 * selection ends, and the result is reported once.
 */
export class FormulaSelectModal extends Modal {
  private readonly lifetime = new AbortController();
  private result: FormulaStrokeSelection = { status: 'cancelled' };
  private settled = false;
  private closed = false;
  constructor(app: App, private select: StrokeSelector, private complete: (result: FormulaStrokeSelection) => void) { super(app); }
  onOpen(): void {
    this.modalEl.addClass('inkcommons-formula-select-modal');
    this.titleEl.setText('Select formula strokes');
    const host = this.contentEl.createDiv('inkcommons-formula-select-host');
    this.contentEl.ownerDocument.defaultView?.addEventListener('pagehide', () => this.close(), { signal: this.lifetime.signal });
    void this.select(host, this.lifetime.signal).then(
      result => { this.result = result; },
      (error: unknown) => { this.result = { status: 'failed', message: error instanceof Error ? error.message : String(error) }; },
    ).finally(() => { this.settled = true; if (!this.closed) this.close(); this.finish(); });
  }
  onClose(): void {
    // Closing first cancels the view; the result follows when it has settled.
    this.closed = true;
    this.lifetime.abort();
    this.contentEl.empty();
    this.finish();
  }
  private finish(): void {
    if (!this.settled) return;
    const complete = this.complete;
    this.complete = () => {};
    complete(this.result);
  }
}

/**
 * The reading of a formula beside its handwriting. The shared plugin's preview draws the strokes,
 * the MathJax rendering (or the LaTeX), the other readings and one symbol's alternatives. **Edit
 * LaTeX** opens a LaTeX field below it, prefilled with the selected reading, and inserts the accepted
 * equation in the note after the sketch. Closing the window drops the reading; nothing is written
 * to the drawing, and nothing to the note unless the writer inserts it.
 */
export class FormulaModal extends Modal implements FormulaView {
  private preview: FormulaPreviewHandle | null = null;
  private unsubscribe: (() => void) | null = null;
  private readonly lifetime = new AbortController();
  private editor: LatexEditor | null = null;
  private editorHost: HTMLElement | null = null;
  private editButton: HTMLButtonElement | null = null;
  private status: HTMLElement | null = null;
  private editing = false;
  private closing = false;
  constructor(app: App, private session: FormulaSession, private model: FormulaModel, private view: FormulaViewOptions = { layout: null, report: () => {} }) { super(app); }
  /** Settles after the first rendering. */
  get ready(): Promise<unknown> { return this.preview?.ready ?? Promise.resolve(); }
  onOpen(): void {
    this.modalEl.addClass('inkcommons-formula-modal');
    this.titleEl.setText('Formula reading');
    const note = this.contentEl.createEl('p', { cls: 'inkcommons-formula-note', text: `Research preview (${this.model.id}): check the reading. Choose a symbol to highlight its strokes and see its alternatives; dashed strokes belong to no symbol. The reading stays on this device; nothing is written to the note unless you insert it. ` });
    note.createEl('a', { text: 'Model card', href: this.model.card });
    this.preview = this.session.mount(this.contentEl.createDiv('inkcommons-formula-host'), { signal: this.lifetime.signal });
    const actions = this.contentEl.createDiv('inkcommons-formula-edit');
    const edit = this.editButton = actions.createEl('button', { text: 'Edit LaTeX', attr: { type: 'button' } });
    if (this.view.layout === null) edit.setAttribute('title', 'This sketch cannot be located in the note. Reopen the note to insert its formula.');
    edit.disabled = this.view.layout === null;
    edit.addEventListener('click', () => { void this.edit(); }, { signal: this.lifetime.signal });
    this.status = this.contentEl.createEl('p', { cls: 'inkcommons-formula-edit-status', attr: { role: 'status' } });
    this.editorHost = this.contentEl.createDiv('inkcommons-formula-editor-host');
    // The reading ends when the plugin unloads, and when its window closes.
    this.unsubscribe = this.session.subscribe(() => { if (this.session.closed) this.close(); });
    this.contentEl.ownerDocument.defaultView?.addEventListener('pagehide', () => { this.closing = true; this.close(); }, { signal: this.lifetime.signal });
  }
  /** Edits the selected reading and inserts it once if accepted. */
  async edit(): Promise<void> {
    if (this.editing || this.session.closed || this.view.layout === null) return;
    this.editing = true;
    if (this.editButton) this.editButton.disabled = true;
    this.status?.setText('');
    const result = await this.session.edit({ signal: this.lifetime.signal });
    this.editing = false;
    const reason = this.editor?.reason;
    this.editor?.dispose(); this.editor = null;
    this.view.report(result);
    if (this.lifetime.signal.aborted) return;
    // Other outcomes are reported as notices.
    if (result.status === 'cancelled') this.status?.setText(reason ?? 'Editing cancelled. Nothing was inserted.');
    if (this.editButton) this.editButton.disabled = this.session.closed;
  }
  editLatex(latex: string, signal: AbortSignal): Promise<LatexAnswer> {
    if (!this.editorHost || this.lifetime.signal.aborted || this.editor?.active) return Promise.resolve({ status: 'cancelled' });
    this.editor?.dispose();
    this.editor = new LatexEditor(this.editorHost, { latex, layout: this.view.layout ?? 'block', signal, ...(this.view.renderFormula ? { render: this.view.renderFormula } : {}) });
    return this.editor.answer;
  }
  /** Escape, the close button and a click outside cancel the LaTeX editor first, then close the reading. */
  close(): void {
    if (!this.closing && !this.session.closed && this.editor?.active) { this.editor.cancel(); return; }
    super.close();
  }
  onClose(): void {
    this.unsubscribe?.(); this.unsubscribe = null;
    this.lifetime.abort();
    this.editor?.dispose(); this.editor = null;
    this.session.close();
    this.contentEl.empty();
  }
}

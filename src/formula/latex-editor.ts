import type { FormulaHost } from '@inkcommons/plugin';
import { latexProblem } from './insert';

export type LatexAnswer = { status: 'confirmed'; latex: string } | { status: 'cancelled' };

export interface LatexEditorOptions {
  latex: string;
  /** Where an accepted equation goes, shown to the writer. */
  layout: 'block' | 'inline';
  /** Renders the preview with MathJax in the editor's document; without it the preview shows the LaTeX. */
  render?: FormulaHost['renderFormula'];
  /** Aborting cancels the editor; a string reason is shown to the writer. */
  signal: AbortSignal;
}

/** How long typing pauses before the preview follows, in milliseconds. */
const PREVIEW_DELAY = 150;

/**
 * A local LaTeX field with a live MathJax preview, in the document of `container` (the main window
 * or a popout window). It settles once: confirmed with the LaTeX, or cancelled by the Cancel
 * button, Escape, focus moving out of the editor, the window losing focus, or the signal. The
 * preview is only a check: LaTeX that MathJax cannot render can still be confirmed.
 */
export class LatexEditor {
  readonly answer: Promise<LatexAnswer>;
  readonly field: HTMLTextAreaElement;
  private settle!: (answer: LatexAnswer) => void;
  private settled = false;
  private readonly root: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly problem: HTMLElement;
  private readonly accept: HTMLButtonElement;
  private readonly cancelButton: HTMLButtonElement;
  private readonly lifetime = new AbortController();
  private renderToken = 0;
  private timer: number | null = null;

  constructor(container: HTMLElement, private options: LatexEditorOptions) {
    this.answer = new Promise(resolve => { this.settle = resolve; });
    const doc = container.ownerDocument, win = doc.defaultView;
    this.root = container.createDiv('inkcommons-formula-editor');
    this.root.setAttribute('role', 'group');
    this.root.setAttribute('aria-label', 'Edit LaTeX');
    const id = `inkcommons-latex-${Math.random().toString(36).slice(2)}`;
    this.root.createEl('label', { text: 'LaTeX', attr: { for: id } });
    this.field = this.root.createEl('textarea', { cls: 'inkcommons-formula-field', attr: { id, rows: '3', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', autocorrect: 'off' } });
    this.field.value = options.latex;
    this.root.createEl('p', { cls: 'inkcommons-formula-editor-hint', text: options.layout === 'block'
      ? 'Inserted below the sketch as a display equation ($$…$$). Ctrl+Enter or ⌘+Enter inserts, Escape cancels.'
      : 'Inserted after the sketch as an inline equation ($…$). Ctrl+Enter or ⌘+Enter inserts, Escape cancels.' });
    this.preview = this.root.createDiv('inkcommons-formula-editor-preview');
    this.preview.setAttribute('aria-live', 'polite');
    this.preview.setAttribute('aria-label', 'Preview');
    this.problem = this.root.createEl('p', { cls: 'inkcommons-formula-problem', attr: { role: 'status' } });
    const buttons = this.root.createDiv('inkcommons-formula-editor-buttons');
    this.cancelButton = buttons.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
    this.accept = buttons.createEl('button', { text: 'Insert', cls: 'mod-cta', attr: { type: 'button' } });

    const signal = this.lifetime.signal;
    this.cancelButton.addEventListener('click', () => this.cancel(), { signal });
    this.accept.addEventListener('click', () => this.confirm(), { signal });
    this.field.addEventListener('input', () => this.schedule(), { signal });
    this.root.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); this.cancel(); }
      else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) { event.preventDefault(); this.confirm(); }
    }, { signal });
    // Focus moving to another control ends the edit. A tap that focuses nothing does not.
    this.root.addEventListener('focusout', event => {
      const next = event.relatedTarget;
      if (next instanceof Node && !this.root.contains(next)) this.cancel('Editing ended when the focus left the editor. Nothing was inserted.');
    }, { signal });
    win?.addEventListener('blur', () => this.cancel('Editing ended when the window lost focus. Nothing was inserted.'), { signal });
    // Closing a popout window.
    win?.addEventListener('pagehide', () => this.cancel(), { signal });
    const abort = () => { const reason: unknown = options.signal.reason; this.cancel(typeof reason === 'string' ? reason : undefined); };
    if (options.signal.aborted) abort(); else options.signal.addEventListener('abort', abort, { signal });
    if (!this.settled) { void this.refresh(); this.field.focus(); this.field.select(); }
  }

  /** Why the editor was cancelled, when it was not the writer's choice. */
  reason: string | null = null;

  get active(): boolean { return !this.settled; }

  cancel(reason?: string): void { this.finish({ status: 'cancelled' }, reason); }

  confirm(): void {
    if (this.settled) return;
    const latex = this.field.value.trim();
    const problem = latexProblem(latex);
    if (problem) { this.problem.setText(problem); this.field.focus(); return; }
    this.finish({ status: 'confirmed', latex });
  }

  /** Removes the editor. A pending answer is cancelled. */
  dispose(): void { this.cancel(); this.root.remove(); }

  private finish(answer: LatexAnswer, reason?: string): void {
    if (this.settled) return;
    this.settled = true;
    this.reason = reason ?? null;
    this.lifetime.abort();
    if (this.timer !== null) this.root.ownerDocument.defaultView?.clearTimeout(this.timer);
    this.field.disabled = true; this.accept.disabled = true; this.cancelButton.disabled = true;
    this.settle(answer);
  }

  private schedule(): void {
    const win = this.root.ownerDocument.defaultView;
    if (this.timer !== null) win?.clearTimeout(this.timer);
    this.timer = win ? win.setTimeout(() => { this.timer = null; void this.refresh(); }, PREVIEW_DELAY) : null;
    if (!win) void this.refresh();
  }

  /** Renders the current LaTeX, or explains why it cannot be rendered or inserted. */
  async refresh(): Promise<void> {
    const token = ++this.renderToken, latex = this.field.value.trim();
    const problem = latexProblem(latex);
    this.problem.setText(problem ?? '');
    this.accept.disabled = this.settled || problem !== null;
    const doc = this.root.ownerDocument;
    const text = (message: string, code: string) => {
      const note = doc.createElement('p'); note.className = 'inkcommons-formula-problem'; note.textContent = message;
      const source = doc.createElement('code'); source.className = 'inkcommons-formula-latex'; source.textContent = code;
      this.preview.replaceChildren(note, source);
    };
    if (!latex) { this.preview.replaceChildren(); return; }
    if (!this.options.render) { text('No MathJax preview is available. The LaTeX will be inserted as typed.', latex); return; }
    let rendering;
    try { rendering = await this.options.render({ latex, document: doc }, { signal: this.lifetime.signal }); }
    catch (error) { rendering = { status: 'failed' as const, message: error instanceof Error ? error.message : String(error) }; }
    if (token !== this.renderToken || this.lifetime.signal.aborted) return;
    if (rendering.status === 'rendered') this.preview.replaceChildren(rendering.element);
    else text(`${rendering.message ?? 'MathJax could not render this LaTeX.'} It can still be inserted as typed.`, latex);
  }
}

import { createInkCommonsPlugin, MATH_PREVIEW_M8_17B } from '@inkcommons/plugin';
import type { FormulaArtifact, FormulaEditResult, FormulaHost, FormulaInsertion, FormulaModel, FormulaReadResult, FormulaRuntime, FormulaSession, InkCommonsPlugin, InkContext, InkHost } from '@inkcommons/plugin';
import type { ModelIo } from '../recognition/model';
import { downloadFormulaFiles, formulaFolder, missingFormulaFiles, storedFormulaFile } from './files';
import { FormulaConflict, formulaInsertion, type FormulaAnchor } from './insert';
import type { LatexAnswer } from './latex-editor';

/** One drawing shown in a note: an InkML attachment or an inline `inkml` block. Each occurrence has its own token. */
export interface FormulaOccurrence {
  readonly notePath: string;
  /** The current InkML of the drawing, and a stable id and path for it. */
  read(): Promise<{ id: string; path: string; content: string }>;
  /** Where the occurrence stands in the note now. Throws when it cannot be identified safely: nothing can then be inserted. */
  locate?(): Promise<FormulaAnchor>;
  /** The element showing the occurrence, to insert through the editor that shows it. */
  readonly element?: HTMLElement;
}

/** The notes of the vault, as far as inserting an equation needs them. */
export interface FormulaNotes {
  /** Changes on every change of the note the host sees, undo included. Never a content digest. */
  revision(path: string): number;
  /** Calls `listener` on every change of the note. */
  watch(path: string, listener: () => void): () => void;
  /**
   * Inserts `text` at `at` in one undoable change, only if the note is still `expected`.
   * `conflict` means nothing was written; a thrown error means the outcome is unknown.
   */
  insert(path: string, expected: string, at: number, text: string, near?: HTMLElement): Promise<'inserted' | 'conflict'>;
}

/** What a preview needs to edit and insert its reading. */
export interface FormulaViewOptions {
  /** Where an accepted equation goes, or null when nothing can be inserted from this occurrence. */
  layout: FormulaAnchor['layout'] | null;
  renderFormula?: FormulaHost['renderFormula'];
  /** Tells the writer what an edit did. */
  report(result: FormulaEditResult): void;
}
/** The preview of one reading: it opens the LaTeX editor for the hand-off. */
export interface FormulaView {
  editLatex(latex: string, signal: AbortSignal): Promise<LatexAnswer>;
}

export interface FormulaReadingOptions {
  /** Storage and download operations, as for the handwriting recogniser. */
  io: ModelIo;
  /** Plugin folder, the parent of `formula/<model id>`. */
  folder: string;
  vaultId(): string;
  noteExists(path: string): boolean;
  /** Notes to insert equations in. Without it, readings cannot be inserted. */
  notes?: FormulaNotes;
  /** Renders LaTeX in the preview's document; without it the preview shows the LaTeX. */
  renderFormula?: FormulaHost['renderFormula'];
  /** Asks before any download. */
  confirmDownload(files: readonly FormulaArtifact[], model: FormulaModel): Promise<boolean>;
  /** Shows a lasting status, or hides it with null. */
  progress: (text: string | null) => void;
  notice: (text: string) => void;
  /** Shows the preview of a reading. The session is closed by the view or when reading is disposed. */
  show(session: FormulaSession, view: FormulaViewOptions): FormulaView | void;
  /** The pinned reader; MATH_PREVIEW_M8_17B unless a test supplies synthetic files. */
  model?: FormulaModel;
  /** Instantiates the verified module; tests only. */
  runtime?: FormulaRuntime;
}

export type FormulaReadOutcome = FormulaReadResult | { status: 'declined' | 'busy' };

/** One reading: its occurrence, where it stands in the note and the view that edits it. */
interface Binding {
  occurrence: FormulaOccurrence;
  anchor: FormulaAnchor | null;
  view: FormulaView | null;
  /** Set when an insertion was dispatched: never a second one. */
  inserted: boolean;
}

const text = (error: unknown): string => error instanceof Error ? error.message : String(error);

/**
 * Local formula reading for Obsidian through the shared plugin's optional `formula` capability.
 * The writer turns it on in the settings (the model is a research preview). Readings stay in
 * memory: nothing is written to the drawing. An equation is written to the note only when the
 * writer accepts it in the LaTeX editor, once, after the occurrence it was read from.
 */
export class FormulaReading {
  readonly model: FormulaModel;
  private plugin: InkCommonsPlugin | null = null;
  private readonly epoch = Object.freeze({});
  private readonly occurrences = new WeakSet<object>();
  /** Each reading has its own context object, as given to the shared plugin. */
  private readonly bindings = new WeakMap<InkContext, Binding>();
  private readonly lifetime = new AbortController();
  private busy = false;

  constructor(private options: FormulaReadingOptions) {
    this.model = options.model ?? MATH_PREVIEW_M8_17B;
  }

  get folder(): string { return formulaFolder(this.options.folder, this.model); }

  /** A token for one occurrence of a drawing. Two links to the same file get two tokens. */
  occurrence(notePath: string, read: FormulaOccurrence['read'], locate?: FormulaOccurrence['locate'], element?: HTMLElement): FormulaOccurrence {
    const occurrence: FormulaOccurrence = Object.freeze({ notePath, read, ...(locate ? { locate } : {}), ...(element ? { element } : {}) });
    this.occurrences.add(occurrence);
    return occurrence;
  }

  /** The note revision is read first: a change while the occurrence is located makes the reading stale. */
  private async context(occurrence: FormulaOccurrence): Promise<InkContext> {
    const { notes } = this.options;
    const noteRevision = notes ? notes.revision(occurrence.notePath) : null;
    let anchor: FormulaAnchor | null = null;
    if (notes && occurrence.locate) {
      try { anchor = await occurrence.locate(); } catch { anchor = null; }
      if (anchor?.notePath !== occurrence.notePath) anchor = null;
    }
    const context: InkContext = Object.freeze({ vaultId: this.options.vaultId(), epoch: this.epoch, noteId: occurrence.notePath, noteRevision, selectionToken: anchor });
    this.bindings.set(context, { occurrence, anchor, view: null, inserted: false });
    return context;
  }

  /** Why `context` is no longer current, or null. */
  private stale(context: InkContext): string | null {
    if (context.vaultId !== this.options.vaultId() || context.epoch !== this.epoch) return 'The vault changed.';
    if (!this.options.noteExists(context.noteId)) return 'The note was moved or deleted.';
    const { notes } = this.options;
    if (notes && context.noteRevision !== notes.revision(context.noteId)) return 'The note changed since the formula was read.';
    return null;
  }

  private report(result: FormulaEditResult): void {
    const message = formulaEditMessage(result);
    if (message) this.options.notice(message);
  }

  private host(): InkHost {
    const { io, notes } = this.options;
    const formula: FormulaHost = {
      model: this.model,
      // Only the local copy: the plugin never triggers a download.
      readArtifact: artifact => storedFormulaFile(io, this.folder, artifact),
      ...(this.options.renderFormula ? { renderFormula: this.options.renderFormula } : {}),
      ...(notes ? {
        editFormula: (context, handoff, call) => this.editFormula(context, handoff.latex, call.signal),
        insertFormulaConditionally: (context, input, call) => this.insertFormula(context, input.occurrenceToken, input.formula.latex, call.signal),
        reportResult: result => this.report(result),
      } : {}),
    };
    return {
      formula,
      reportResult: () => {},
      editorContainer: () => { throw new Error('InkCommons opens its own editors.'); },
      validateContext: async context => {
        const stale = this.stale(context);
        return stale ? { status: 'conflict', message: stale } : { status: 'valid' };
      },
      readAttachment: async (_context, token) => {
        if (typeof token !== 'object' || token === null || !this.occurrences.has(token)) return { status: 'failed', message: 'Unknown drawing.' };
        try {
          const { id, path, content } = await (token as FormulaOccurrence).read();
          return { status: 'read', attachment: { id, path, revision: content, format: 'inkml' }, content };
        } catch (error) { return { status: 'failed', message: text(error) }; }
      },
    };
  }

  /** Opens the view's LaTeX editor. A change of the note while it is open cancels it. */
  private async editFormula(context: InkContext, latex: string, signal: AbortSignal): Promise<LatexAnswer> {
    const binding = this.bindings.get(context), notes = this.options.notes;
    if (!binding?.view || !binding.anchor || !notes || signal.aborted) return { status: 'cancelled' };
    const editing = new AbortController();
    const cancel = (reason?: string) => editing.abort(reason);
    const abort = () => cancel();
    signal.addEventListener('abort', abort, { once: true });
    const unwatch = notes.watch(context.noteId, () => cancel('The note changed. Nothing was inserted.'));
    try { return await binding.view.editLatex(latex, editing.signal); }
    finally { unwatch(); signal.removeEventListener('abort', abort); }
  }

  /**
   * Inserts an accepted equation after the occurrence it was read from, once. Refused when the
   * vault, the note or the occurrence changed since the formula was read.
   */
  private async insertFormula(context: InkContext, occurrence: unknown, latex: string, signal: AbortSignal): Promise<FormulaInsertion> {
    const binding = this.bindings.get(context), notes = this.options.notes;
    if (signal.aborted) return { status: 'cancelled' };
    if (!binding || !notes || binding.occurrence !== occurrence || !binding.anchor) return { status: 'conflict', message: 'Cannot locate this sketch in the note.' };
    if (binding.inserted) return { status: 'conflict', message: 'This reading was already inserted.' };
    const stale = this.stale(context);
    if (stale) return { status: 'conflict', message: stale };
    const anchor = binding.anchor;
    let change;
    try { change = formulaInsertion(anchor.snapshot, anchor, latex); }
    catch (error) { return error instanceof FormulaConflict ? { status: 'conflict', message: error.message } : { status: 'failed', message: text(error) }; }
    // Dispatched once: whatever happens next, this reading is never inserted again.
    binding.inserted = true; binding.anchor = null;
    try {
      const done = await notes.insert(anchor.notePath, anchor.snapshot, change.at, change.text, binding.occurrence.element);
      return done === 'inserted' ? { status: 'inserted' } : { status: 'conflict', message: 'The note changed.' };
    } catch (error) { return { status: 'unknown', path: anchor.notePath, message: text(error) }; }
  }

  /**
   * Reads the drawing as one formula and shows the preview. The first use asks before downloading
   * the reader files; nothing is downloaded or read when the writer declines.
   */
  async read(occurrence: FormulaOccurrence): Promise<FormulaReadOutcome> {
    if (this.busy) { this.options.notice('A formula is already being read.'); return { status: 'busy' }; }
    if (this.lifetime.signal.aborted) return { status: 'cancelled' };
    this.busy = true;
    const { io, progress, notice } = this.options;
    try {
      const missing = await missingFormulaFiles(io, this.folder, this.model);
      if (missing.length) {
        if (!await this.options.confirmDownload(missing, this.model)) return { status: 'declined' };
        progress('Downloading the formula reader…');
        await downloadFormulaFiles(io, this.folder, missing, this.lifetime.signal);
      }
      progress('Reading the formula…');
      this.plugin ??= createInkCommonsPlugin(this.host(), this.options.runtime ? { formulaRuntime: this.options.runtime } : {});
      const context = await this.context(occurrence);
      const result = await this.plugin.readFormula(context, occurrence, { signal: this.lifetime.signal });
      progress(null);
      if (result.status === 'ready') {
        const binding = this.bindings.get(context)!;
        const view = this.options.show(result.session, {
          layout: binding.anchor?.layout ?? null,
          ...(this.options.renderFormula ? { renderFormula: this.options.renderFormula } : {}),
          report: edit => this.report(edit),
        });
        binding.view = view ?? null;
      } else { const message = formulaMessage(result); if (message) notice(message); }
      return result;
    } catch (error) {
      notice(`InkCommons: formula reading failed. ${text(error)}`);
      return { status: 'failed', message: text(error) };
    } finally { progress(null); this.busy = false; }
  }

  /** Cancels a reading in progress and closes every open reading and editor. */
  dispose(): void {
    this.lifetime.abort();
    this.plugin?.dispose();
  }
}

/** What to tell the writer when no reading is shown. Vocabulary limits are reported apart from rendering. */
export function formulaMessage(result: Exclude<FormulaReadResult, { status: 'ready' }>): string | null {
  switch (result.status) {
    case 'cancelled': return null;
    case 'conflict': return result.message ? `${result.message} Try again.` : 'The drawing or the note changed while it was read. Try again.';
    case 'failed': return `InkCommons: formula reading failed. ${result.message ?? ''}`.trim();
    case 'unavailable': {
      const file = result.artifact ? `The formula reader file ${result.artifact}` : 'A formula reader file';
      return result.reason === 'missing' ? `${file} is missing. Read a formula again to download it.`
        : result.reason === 'digest' ? `${file} does not match its pinned digest and was not used.`
          : `The formula reader could not start. ${result.message ?? ''}`.trim();
    }
    case 'unsupported':
      switch (result.reason) {
        case 'capability': return 'Formula reading is not available.';
        case 'format': return 'Only InkML sketches can be read as a formula.';
        case 'vocabulary': return 'This formula uses a symbol set that the reader or InkCommons does not support. The drawing was left unchanged.';
        case 'annotation': return 'This drawing holds a formula reading that InkCommons cannot read. The drawing was left unchanged.';
        case 'strokes': return 'The strokes of this drawing cannot be read as one formula.';
        case 'layout': return 'No formula was recognised in this drawing.';
      }
  }
  return null;
}

/** What to tell the writer after an edit. Nothing for a cancelled edit: the editor says why. */
export function formulaEditMessage(result: FormulaEditResult): string | null {
  switch (result.status) {
    case 'inserted': return 'Equation inserted in the note.';
    case 'cancelled': return null;
    case 'unknown': return `The equation may have been inserted in the note. Check the note before inserting it again. ${result.message ?? ''}`.trim();
    case 'conflict': return `${result.message ?? 'The note or the vault changed.'} Nothing was inserted.`;
    case 'failed': return `InkCommons: the equation was not inserted. ${result.message ?? ''}`.trim();
    case 'unsupported': return 'Inserting equations is not available.';
    case 'stale':
      switch (result.reason) {
        case 'superseded': return 'The reading changed while it was edited. Nothing was inserted.';
        case 'empty': return 'The LaTeX was empty. Nothing was inserted.';
        case 'document': case 'revision': case 'region': case 'ink': return 'The drawing changed. Nothing was inserted. Read the formula again.';
        default: return 'The edit ended. Nothing was inserted.';
      }
  }
}

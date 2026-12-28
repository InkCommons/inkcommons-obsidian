import { createInkCommonsPlugin, MATH_PREVIEW_M8_17B } from '@inkcommons/plugin';
import type { FormulaArtifact, FormulaHost, FormulaModel, FormulaReadResult, FormulaRuntime, FormulaSession, InkCommonsPlugin, InkContext, InkHost } from '@inkcommons/plugin';
import type { ModelIo } from '../recognition/model';
import { downloadFormulaFiles, formulaFolder, missingFormulaFiles, storedFormulaFile } from './files';

/** One drawing shown in a note: an InkML attachment or an inline `inkml` block. Each occurrence has its own token. */
export interface FormulaOccurrence {
  readonly notePath: string;
  /** The current InkML of the drawing, and a stable id and path for it. */
  read(): Promise<{ id: string; path: string; content: string }>;
}

export interface FormulaReadingOptions {
  /** Storage and download operations, as for the handwriting recogniser. */
  io: ModelIo;
  /** Plugin folder, the parent of `formula/<model id>`. */
  folder: string;
  vaultId(): string;
  noteExists(path: string): boolean;
  /** Renders LaTeX in the preview's document; without it the preview shows the LaTeX. */
  renderFormula?: FormulaHost['renderFormula'];
  /** Asks before any download. */
  confirmDownload(files: readonly FormulaArtifact[], model: FormulaModel): Promise<boolean>;
  /** Shows a lasting status, or hides it with null. */
  progress: (text: string | null) => void;
  notice: (text: string) => void;
  /** Shows the preview of a reading. The session is closed by the view or when reading is disposed. */
  show(session: FormulaSession): void;
  /** The pinned reader; MATH_PREVIEW_M8_17B unless a test supplies synthetic files. */
  model?: FormulaModel;
  /** Instantiates the verified module; tests only. */
  runtime?: FormulaRuntime;
}

export type FormulaReadOutcome = FormulaReadResult | { status: 'declined' | 'busy' };

/**
 * Local formula reading for Obsidian through the shared plugin's optional `formula` capability.
 * The writer turns it on in the settings (the model is a research preview). Readings stay in
 * memory: nothing is written to the drawing or the note.
 */
export class FormulaReading {
  readonly model: FormulaModel;
  private plugin: InkCommonsPlugin | null = null;
  private readonly epoch = Object.freeze({});
  private readonly occurrences = new WeakSet<object>();
  private readonly lifetime = new AbortController();
  private busy = false;

  constructor(private options: FormulaReadingOptions) {
    this.model = options.model ?? MATH_PREVIEW_M8_17B;
  }

  get folder(): string { return formulaFolder(this.options.folder, this.model); }

  /** A token for one occurrence of a drawing. Two links to the same file get two tokens. */
  occurrence(notePath: string, read: FormulaOccurrence['read']): FormulaOccurrence {
    const occurrence: FormulaOccurrence = Object.freeze({ notePath, read });
    this.occurrences.add(occurrence);
    return occurrence;
  }

  context(occurrence: FormulaOccurrence): InkContext {
    return { vaultId: this.options.vaultId(), epoch: this.epoch, noteId: occurrence.notePath, noteRevision: null, selectionToken: null };
  }

  private host(): InkHost {
    const { io } = this.options;
    const formula: FormulaHost = {
      model: this.model,
      // Only the local copy: the plugin never triggers a download.
      readArtifact: artifact => storedFormulaFile(io, this.folder, artifact),
      ...(this.options.renderFormula ? { renderFormula: this.options.renderFormula } : {}),
    };
    return {
      formula,
      reportResult: () => {},
      editorContainer: () => { throw new Error('InkCommons opens its own editors.'); },
      validateContext: async context => context.vaultId === this.options.vaultId() && context.epoch === this.epoch && this.options.noteExists(context.noteId)
        ? { status: 'valid' } : { status: 'conflict', message: 'The note or the vault changed.' },
      readAttachment: async (_context, token) => {
        if (typeof token !== 'object' || token === null || !this.occurrences.has(token)) return { status: 'failed', message: 'Unknown drawing.' };
        try {
          const { id, path, content } = await (token as FormulaOccurrence).read();
          return { status: 'read', attachment: { id, path, revision: content, format: 'inkml' }, content };
        } catch (error) { return { status: 'failed', message: error instanceof Error ? error.message : String(error) }; }
      },
    };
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
      const result = await this.plugin.readFormula(this.context(occurrence), occurrence, { signal: this.lifetime.signal });
      progress(null);
      if (result.status === 'ready') this.options.show(result.session);
      else { const message = formulaMessage(result); if (message) notice(message); }
      return result;
    } catch (error) {
      notice(`InkCommons: formula reading failed. ${error instanceof Error ? error.message : String(error)}`);
      return { status: 'failed', message: error instanceof Error ? error.message : String(error) };
    } finally { progress(null); this.busy = false; }
  }

  /** Cancels a reading in progress and closes every open reading. */
  dispose(): void {
    this.lifetime.abort();
    this.plugin?.dispose();
  }
}

/** What to tell the writer when no reading is shown. Vocabulary limits are reported apart from rendering. */
export function formulaMessage(result: Exclude<FormulaReadResult, { status: 'ready' }>): string | null {
  switch (result.status) {
    case 'cancelled': return null;
    case 'conflict': return 'The drawing or the note changed while it was read. Try again.';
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

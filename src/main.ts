import { cursiveExtension } from './cursive-extension';
import { typingOptions, type TypingOptions } from './cursive/typing.js';
import { App, Component, Editor, MarkdownRenderChild, MarkdownView, type MarkdownPostProcessorContext, Menu, Modal, Notice, Plugin, TFile, TFolder, editorInfoField, finishRenderMath, getLanguage, loadMathJax, renderMath, requestUrl, setIcon } from 'obsidian';
import { emptyDrawing, newId, type Drawing, type FreeShape } from '@inkcommons/core';
import { parseOwned, serialize } from './sketch';
import { ReplayControls } from './replay-controls';
import { removeSketchBlock } from './empty-sketch';
import { DEFAULT_SETTINGS, choosePaper, deletePaperPaths, filePaperKind, migratePaperSettings, recognitionSettings, renamePaperPaths, resolveSketchFolder, settingsPaper, settingsPapers, type InkSettings, type RecognitionLanguage, type RecognitionOutput } from './storage';
import { addPaperLayer } from './paper-layer';
import type { Paper, PaperBox, PaperKind } from './paper';
import { createSketchActions } from './sketch-actions';
import { flattenTiming, insertSketchCopy, replaceSketchPath } from './flatten';
import { openExtendedEditor, drawingFormat, drawingSvg, drawingStatus, flattenComposite, compositePaper, type EditorPaper } from './extended-editor';
import { renderMermaid } from './mermaid-renderer';
import { toInkml, fromInkml, mmToDrawingUnits } from '@inkcommons/core';
import { surface, render, previewBounds } from './surface';
import { prepareNewDrawing } from './new-drawing';
import { requireSafeSvg } from './safe-svg';
import type { EditorStorage } from '@inkcommons/core/editor/host';
import { DrawingThemes, drawingThemeSetting, themedPicture, type DrawingTheme, type DrawingThemeTarget } from './drawing-theme';
import { replaceInlineInkml } from './inline-ink';
import { createInkLivePreview, type LiveInkReference } from './live-preview';
import { removeLinkAt } from './link-removal';
import { InkSettingsTab } from './settings-tab';
import { RecognitionDebugModal } from './recognition/debug-modal';
import { inkmlStrokes, type InkStroke } from './recognition/lines';
import { formatBytes, loadModelFiles, missingModelFiles, MODEL_FILES, MODEL_REPOSITORY, MODEL_REVISION, modelFolder, usesMathLm, type ModelFile, type ModelIo } from './recognition/model';
import { describeLines, truncate, type RecognitionSettings } from './recognition/recognise';
import { RecognitionWorker } from './recognition/runtime';
import { sketchAtCursor } from './recognition/cursor';
import { FormulaReading, type FormulaOccurrence } from './formula/reading';
import { FormulaDownloadModal, FormulaModal, FormulaSelectModal } from './formula/modal';
import { mathJaxRenderer } from './formula/render';
import { ObsidianFormulaNotes } from './formula/notes';
import { blockAnchor, linkAnchor, type FormulaAnchor } from './formula/insert';


class SketchModal extends Modal {
  private drawing: Drawing;
  private svg!: SVGSVGElement;
  private color = '#111111';
  private width = 3;
  private dirty = false;
  private saving = false;
  private confirmingDiscard = false;
  private active: FreeShape | null = null;
  private started = 0;
  private sessionStart = performance.now();
  private session: number;
  private untrackTheme: (() => void) | null = null;
  constructor(app: App, drawing: Drawing, private saveDrawing: (drawing: Drawing) => Promise<void>, private themes?: DrawingThemeTarget) {
    super(app); this.drawing = drawing;
    this.session = Math.max(0, ...drawing.shapes.map(s => s.timeSession ?? 0)) + 1;
  }
  onOpen(): void {
    this.modalEl.addClass('inkcommons-editor');
    this.untrackTheme = this.themes?.track(this.modalEl) ?? null;
    this.titleEl.setText('InkCommons sketch');
    const bar = this.contentEl.createDiv('inkcommons-toolbar');
    bar.createSpan({ text: 'Pen color' });
    const color = bar.createEl('input', { type: 'color', attr: { 'aria-label': 'Pen color' } }); color.value = this.color;
    color.oninput = () => { this.color = color.value; };
    bar.createSpan({ text: 'Width' });
    const width = bar.createEl('input', { type: 'number', attr: { min: '1', max: '30', 'aria-label': 'Pen width' } }); width.value = String(this.width);
    width.onchange = () => { this.width = Math.max(1, Math.min(30, Number(width.value) || 3)); };
    const undo = bar.createEl('button', { text: 'Undo stroke' });
    undo.onclick = () => { if (this.drawing.shapes.pop()) { this.dirty = true; render(this.svg, this.drawing); } };
    const save = bar.createEl('button', { text: 'Save', cls: 'mod-cta' });
    save.onclick = () => { void this.save(); };
    const cancel = bar.createEl('button', { text: 'Cancel' }); cancel.onclick = () => this.close();
    this.svg = surface(this.drawing); this.svg.addClass('inkcommons-surface'); this.contentEl.appendChild(this.svg); render(this.svg, this.drawing);
    const point = (e: PointerEvent): [number, number] => {
      const transform = this.svg.getScreenCTM();
      if (transform) {
        const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(transform.inverse());
        return [p.x, p.y];
      }
      const rect = this.svg.getBoundingClientRect();
      return [(this.drawing.originX ?? 0) + (e.clientX - rect.left) * this.drawing.width / rect.width, (this.drawing.originY ?? 0) + (e.clientY - rect.top) * this.drawing.height / rect.height];
    };
    const add = (e: PointerEvent): void => {
      if (!this.active) return;
      this.active.points.push(point(e)); this.active.time!.push(Math.max(0, Math.round(e.timeStamp - this.started)));
      if (this.active.pressure) this.active.pressure.push(e.pressure);
      if (this.active.tilt) this.active.tilt.push([e.tiltX, e.tiltY]);
      render(this.svg, this.drawing);
    };
    this.svg.onpointerdown = e => {
      if (this.active || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault(); this.svg.setPointerCapture(e.pointerId); this.started = e.timeStamp;
      this.active = { id: newId(this.drawing), kind: 'free', points: [], stroke: this.color, width: this.width, time: [], timeSession: this.session, timeOffset: Math.max(0, Math.round(performance.now() - this.sessionStart)), ...(e.pointerType === 'pen' ? { pressure: [], tilt: [] } : {}) };
      this.drawing.shapes.push(this.active); this.dirty = true; add(e);
    };
    this.svg.onpointermove = e => { if (this.active && this.svg.hasPointerCapture(e.pointerId)) { e.preventDefault(); const samples = e.getCoalescedEvents?.() ?? []; for (const sample of samples.length ? samples : [e]) add(sample); } };
    this.svg.onpointerup = e => { if (this.active && this.svg.hasPointerCapture(e.pointerId)) { add(e); this.active = null; } };
    this.svg.onpointercancel = () => { this.active = null; };
    this.contentEl.createEl('p', { text: 'InkML preserves captured timing and pen data. Preview currently uses a constant stroke width.' });
  }
  private async save(): Promise<void> {
    if (this.saving || this.active) return;
    this.saving = true;
    try { await this.saveDrawing(this.drawing); this.dirty = false; super.close(); }
    catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
    finally { this.saving = false; }
  }
  close(): void {
    if (this.saving || this.confirmingDiscard) return;
    if (!this.dirty) { super.close(); return; }
    this.confirmingDiscard = true;
    new DiscardSketchModal(this.app, confirmed => {
      this.confirmingDiscard = false;
      if (confirmed) { this.dirty = false; super.close(); }
    }).open();
  }
  onClose(): void { this.untrackTheme?.(); this.untrackTheme = null; this.contentEl.empty(); }
}

class DiscardSketchModal extends Modal {
  private confirmed = false;
  constructor(app: App, private complete: (confirmed: boolean) => void) { super(app); }
  onOpen(): void {
    this.titleEl.setText('Discard unsaved sketch changes?');
    const buttons = this.contentEl.createDiv('inkcommons-sketch-actions');
    buttons.createEl('button', { text: 'Keep editing' }).onclick = () => this.close();
    buttons.createEl('button', { text: 'Discard changes', cls: 'mod-warning' }).onclick = () => { this.confirmed = true; this.close(); };
  }
  onClose(): void { this.contentEl.empty(); this.complete(this.confirmed); }
}

class FlattenChoiceModal extends Modal {
  private result: 'copy' | 'overwrite' | null = null;
  constructor(app: App, private complete: (result: 'copy' | 'overwrite' | null) => void) { super(app); }
  onOpen(): void {
    this.titleEl.setText('Flatten recorded timing');
    this.contentEl.createEl('p', { text: 'Remove recorded timing from a copy or replace the original sketch?' });
    const buttons = this.contentEl.createDiv('inkcommons-sketch-actions');
    const copy = buttons.createEl('button', { text: 'Create a copy' });
    copy.onclick = () => { this.result = 'copy'; this.close(); };
    const overwrite = buttons.createEl('button', { text: 'Replace original' });
    overwrite.onclick = () => { this.result = 'overwrite'; this.close(); };
    const cancel = buttons.createEl('button', { text: 'Cancel' }); cancel.onclick = () => this.close();
  }
  onClose(): void { this.contentEl.empty(); this.complete(this.result); }
}

class DeleteAttachmentModal extends Modal {
  private confirmed = false;
  constructor(app: App, private complete: (confirmed: boolean) => void) { super(app); }
  onOpen(): void {
    this.titleEl.setText('Remove sketch and delete file?');
    this.contentEl.createEl('p', { text: 'This removes the link from this note and moves the attachment to the trash. Other notes may also refer to the file.' });
    const buttons = this.contentEl.createDiv('inkcommons-sketch-actions');
    buttons.createEl('button', { text: 'Cancel' }).onclick = () => this.close();
    buttons.createEl('button', { text: 'Remove and delete', cls: 'mod-warning' }).onclick = () => { this.confirmed = true; this.close(); };
  }
  onClose(): void { this.contentEl.empty(); this.complete(this.confirmed); }
}

class ModelDownloadModal extends Modal {
  private confirmed = false;
  constructor(app: App, private files: ModelFile[], private language: RecognitionLanguage, private complete: (confirmed: boolean) => void) { super(app); }
  onOpen(): void {
    this.titleEl.setText('Download handwriting recognition files?');
    const total = this.files.reduce((sum, file) => sum + file.bytes, 0);
    const name = this.language === 'fr' ? 'French' : 'English';
    const maths = this.files.includes(MODEL_FILES.math);
    const needs = this.files.every(file => file === MODEL_FILES.math)
      ? 'the maths language model for inline maths and alphanumeric'
      : `the research preview model and the ${name} 4-gram language model${maths ? ', and the maths language model for inline maths and alphanumeric' : ''}`;
    this.contentEl.createEl('p', { text: `To recognise handwriting, InkCommons needs ${needs}. It will download ${formatBytes(total)} once from Hugging Face (${MODEL_REPOSITORY}, revision ${MODEL_REVISION.slice(0, 7)}):` });
    const list = this.contentEl.createEl('ul');
    for (const file of this.files) list.createEl('li', { text: `${file.path} (${formatBytes(file.bytes)})` });
    this.contentEl.createEl('p', { text: 'Each file is checked against a pinned SHA-256 digest and stored in the plugin folder. Recognition then runs locally on this device: no ink leaves the device.' });
    const buttons = this.contentEl.createDiv('inkcommons-sketch-actions');
    buttons.createEl('button', { text: 'Cancel' }).onclick = () => this.close();
    buttons.createEl('button', { text: 'Download', cls: 'mod-cta' }).onclick = () => { this.confirmed = true; this.close(); };
  }
  onClose(): void { this.contentEl.empty(); this.complete(this.confirmed); }
}

/** What to recognise: the text of an InkML sketch, or an SVG drawing, which has no pen strokes. */
type RecognitionSource = { xml: string } | { svg: true };

type RemoveAttachment = (deleteFile: boolean, original: string) => Promise<void>;
type PrepareReferenceRemoval = () => Promise<() => Promise<void>>;

export default class InkCommonsPlugin extends Plugin {
  settings: InkSettings = { ...DEFAULT_SETTINGS };
  private newEditor: AbortController | null = null;
  private recognition = new RecognitionWorker();
  private recognising = false;
  private formula: FormulaReading | null = null;
  /** Note revisions and editors, to insert accepted equations. */
  private readonly formulaNotes = new ObsidianFormulaNotes(this.app);
  private settingsWrites: Promise<void> = Promise.resolve();
  readonly editorStorage: EditorStorage = {
    getItem: key => this.settings.editorData[key] ?? null,
    setItem: (key, value) => { this.settings.editorData = { ...this.settings.editorData, [key]: value }; void this.persistSettings().catch(error => new Notice(`InkCommons: Could not save editor preferences: ${error instanceof Error ? error.message : String(error)}`, 10000)); },
    removeItem: key => { const data = { ...this.settings.editorData }; delete data[key]; this.settings.editorData = data; void this.persistSettings().catch(error => new Notice(`InkCommons: Could not save editor preferences: ${error instanceof Error ? error.message : String(error)}`, 10000)); },
  };
  persistSettings(): Promise<void> {
    const next = this.settingsWrites.catch(() => {}).then(() => this.saveData(this.settings));
    this.settingsWrites = next; return next;
  }
  private filenameParagraphs = new Set<HTMLElement>();
  private refreshLivePreviews: () => void = () => {};
  /** The theme of open editors and previews. */
  readonly themes = new DrawingThemes(() => this.settings.drawingTheme);
  private cursive = cursiveExtension(() => this.settings.typing, () => {
    new Notice('InkCommons could not display cursive in this window. Your text remains editable.');
  });
  async setTyping(change: Partial<TypingOptions>): Promise<void> {
    this.settings.typing = typingOptions({ ...this.settings.typing, ...change });
    this.cursive.configure();
    await this.persistSettings();
  }
  onunload(): void {
    this.cursive.dispose();
    this.newEditor?.abort();
    this.recognition.dispose();
    this.formula?.dispose(); this.formula = null;
    for (const paragraph of this.filenameParagraphs) paragraph.classList.remove('inkcommons-hidden-filename');
    this.filenameParagraphs.clear();
    this.themes.clear();
  }
  /** Applies a new drawing theme to open editors and previews, without reloading them. */
  setDrawingTheme(theme: DrawingTheme): void {
    this.settings.drawingTheme = theme;
    this.themes.refresh();
  }
  setShowFilename(show: boolean): void {
    this.settings.showFilename = show;
    for (const paragraph of this.filenameParagraphs) paragraph.classList.toggle('inkcommons-hidden-filename', !show);
    this.refreshLivePreviews();
  }
  async onload(): Promise<void> {
    const loaded: unknown = await this.loadData();
    const saved = loaded && typeof loaded === 'object' && !Array.isArray(loaded) ? loaded as Partial<InkSettings> : {};
    const stored = saved.editorData && typeof saved.editorData === 'object' && !Array.isArray(saved.editorData) ? saved.editorData : {};
    const editorData = Object.fromEntries(Object.entries(stored).filter(([key, value]) => key !== '__proto__' && typeof value === 'string'));
    this.settings = { ...DEFAULT_SETTINGS, ...saved, editorData, typing: typingOptions(saved.typing), ...migratePaperSettings(saved) };
    // Replaced by the paper settings (0.7 grid switch).
    delete (this.settings as Partial<Record<'gridVisible', unknown>>).gridVisible;
    if (typeof this.settings.fixedFolder !== 'string') this.settings.fixedFolder = DEFAULT_SETTINGS.fixedFolder;
    if (typeof this.settings.relativeFolder !== 'string') this.settings.relativeFolder = DEFAULT_SETTINGS.relativeFolder;
    if (!['obsidian', 'fixed', 'relative'].includes(this.settings.folderMode)) this.settings.folderMode = 'obsidian';
    if (!['ask', 'copy', 'overwrite'].includes(this.settings.flattenMode)) this.settings.flattenMode = 'ask';
    if (typeof this.settings.showFilename !== 'boolean') this.settings.showFilename = false;
    if (typeof this.settings.cropPreview !== 'boolean') this.settings.cropPreview = true;
    if (!Number.isFinite(this.settings.cropPadding) || this.settings.cropPadding < 0 || this.settings.cropPadding > 200) this.settings.cropPadding = 20;
    Object.assign(this.settings, recognitionSettings(saved, getLanguage()));
    this.settings.drawingTheme = drawingThemeSetting(saved.drawingTheme);
    const live = createInkLivePreview(this.app, (box, file, notePath, reference) => {
      let disposed = false;
      const component = new Component(); component.load();
      box.textContent = 'Loading sketch…'; box.setAttribute('role', 'status');
      const context = { sourcePath: notePath, addChild: (child: MarkdownRenderChild) => component.addChild(child) } as unknown as MarkdownPostProcessorContext;
      void (async () => {
        try {
          const source = await this.app.vault.read(file);
          if (disposed) return;
          box.removeAttribute('role'); box.classList.add('inkcommons-preview');
          await this.renderStandardInk(box, context, source, async (original, updated) => {
            await this.app.vault.process(file, current => {
              if (disposed || current !== original) throw new Error('The sketch changed or the preview closed.');
              return updated;
            });
          }, (deleteFile, original) => this.removeAttachment(file, original, deleteFile, () => this.prepareLiveRemoval(reference, notePath)), file.path, async () => {
            if (reference.view.state.field(editorInfoField, false)?.file?.path !== notePath) throw new Error('The active note changed.');
            return linkAnchor(notePath, reference.view.state.doc.toString(), reference.from, reference.to, reference.original);
          });
        } catch (error) { if (!disposed) box.textContent = `InkCommons: ${error instanceof Error ? error.message : String(error)}`; }
      })();
      return () => { disposed = true; component.unload(); };
    }, () => this.settings.showFilename);
    this.refreshLivePreviews = live.refresh;
    this.registerEditorExtension(live.extension);
    this.registerEditorExtension(this.cursive.extension);
    this.addCommand({ id: 'toggle-cursive-typing', name: 'Toggle cursive typing in Live Preview',
      callback: () => this.setTyping({ enabled: !this.settings.typing.enabled }) });
    // Auto follows Obsidian's theme as it changes.
    if (this.app.workspace?.on) this.registerEvent(this.app.workspace.on('css-change', () => this.themes.refresh()));
    if (this.app.metadataCache?.on) this.registerEvent(this.app.metadataCache.on('changed', () => live.refresh()));
    if (this.app.vault?.on) this.registerEvent(this.app.vault.on('modify', () => live.refresh()));
    if (typeof this.app.vault?.on === 'function' && typeof this.app.workspace?.on === 'function') for (const ref of this.formulaNotes.events()) this.registerEvent(ref);
    // Papers chosen for InkML files follow renamed and deleted files.
    if (this.app.vault?.on) this.registerEvent(this.app.vault.on('rename', (file, oldPath) => this.updatePaperPaths(renamePaperPaths(this.settings.paperByFile, oldPath, file.path))));
    if (this.app.vault?.on) this.registerEvent(this.app.vault.on('delete', file => this.updatePaperPaths(deletePaperPaths(this.settings.paperByFile, file.path))));
    this.addSettingTab(new InkSettingsTab(this.app, this));
    this.addCommand({ id: 'new-sketch', name: 'Create handwritten sketch', editorCallback: (editor, view) => {
      if (view instanceof MarkdownView) void this.createSketch(editor, view);
      else new Notice('Open a note in the main editor first.');
    } });
    this.addCommand({ id: 'copy-recognised-text', name: 'Copy recognised text of the sketch at the cursor', editorCallback: (editor, view) => {
      void this.copySketchAtCursor(editor, view.file?.path ?? '');
    } });
    this.addRibbonIcon('pencil', 'Create handwritten sketch', () => {
      const view = this.app.workspace.getActiveViewOfType(MarkdownView);
      if (!view?.file || view.getMode() !== 'source') { new Notice('Open a note in editing mode first.'); return; }
      void this.createSketch(view.editor, view);
    });
    this.registerMarkdownCodeBlockProcessor('inkml', async (source, el, ctx) => {
      const box = el.createDiv('inkcommons-preview');
      const note = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
      if (!(note instanceof TFile)) { box.setText('InkCommons: note not found.'); return; }
      await this.renderStandardInk(box, ctx, source, async (original, updated) => {
        const section = ctx.getSectionInfo(el);
        if (!section) throw new Error('Cannot locate this InkML block. Reopen the note and try again.');
        await this.app.vault.process(note, text => replaceInlineInkml(text, section.lineStart, section.lineEnd, original, updated));
      }, undefined, null, () => this.locateBlock(el, ctx, box));
    });
    this.registerMarkdownPostProcessor(async (el, ctx) => {
      const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('a.internal-link'));
      for (const link of links) {
        if (link.dataset.inkcommonsProcessed || link.closest('.inkcommons-preview')) continue;
        const target = link.getAttribute('data-href') || link.getAttribute('href') || '';
        if (!/\.(?:inkml|svg)$/i.test(target) || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
        let file = this.app.metadataCache.getFirstLinkpathDest(target, ctx.sourcePath);
        if (!file) {
          try { file = this.app.metadataCache.getFirstLinkpathDest(decodeURIComponent(target), ctx.sourcePath); } catch { continue; }
        }
        if (!(file instanceof TFile) || !['inkml', 'svg'].includes(file.extension.toLowerCase())) continue;
        link.dataset.inkcommonsProcessed = 'true';
        const parent = link.closest('p') || link;
        const box = parent.createDiv('inkcommons-preview');
        box.remove();
        const isInk = file.extension.toLowerCase() === 'inkml';
        let disposed = false;
        const paragraphs = this.filenameParagraphs;
        const track = (): void => {
          ctx.addChild(new class extends MarkdownRenderChild {
            onunload(): void { disposed = true; parent.classList.remove('inkcommons-hidden-filename'); paragraphs.delete(parent); delete link.dataset.inkcommonsProcessed; box.remove(); }
          }(box));
        };
        if (isInk) {
          box.setAttribute('role', 'status'); box.textContent = 'Loading sketch…';
          parent.insertAdjacentElement('afterend', box);
          track();
        }
        let source: string;
        try {
          source = await this.app.vault.read(file);
          if (!isInk) {
            if (source.length > 4_000_000 || /<!DOCTYPE/i.test(source) || await drawingStatus(source) !== 'drawing') continue;
            requireSafeSvg(source);
          }
        } catch (error) {
          if (isInk && !disposed) box.textContent = `InkCommons: ${error instanceof Error ? error.message : String(error)}`;
          continue;
        }
        if (disposed) continue;
        if (!isInk) { parent.insertAdjacentElement('afterend', box); track(); }
        box.removeAttribute('role');
        const save = async (original: string, updated: string): Promise<void> => {
          await this.app.vault.process(file, current => {
            if (current !== original) throw new Error('The sketch changed elsewhere. Reopen it before saving.');
            return updated;
          });
        };
        const remove: RemoveAttachment = (deleteFile, original) => this.removeAttachment(file, original, deleteFile, () => this.prepareReadingRemoval(el, link, ctx, file));
        if (!isInk) await this.renderStandardSvg(box, ctx, source, save, remove);
        else await this.renderStandardInk(box, ctx, source, save, remove, file.path, async () => {
          const { from, to, original } = this.readingLink(el, link, ctx, file);
          return linkAnchor(ctx.sourcePath, await this.formulaNotes.read(ctx.sourcePath, box), from, to, original);
        });
        if (disposed) continue;
        const label = link.textContent?.trim() ?? '';
        let decodedTarget = target;
        try { decodedTarget = decodeURIComponent(target); } catch { /* Keep the original target. */ }
        const isFilename = [file.name, file.basename, file.path, target, decodedTarget].some(name => !!name && name === label);
        const alone = parent.tagName === 'P' && Array.from(parent.childNodes).every(node => node === link || (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()));
        const hasPreview = !!box.querySelector('svg[aria-label="Handwritten sketch"], img, .inkcommons-warning');
        if (alone && isFilename && hasPreview) {
          this.filenameParagraphs.add(parent);
          parent.classList.toggle('inkcommons-hidden-filename', !this.settings.showFilename);
        }
      }
    });
    this.registerMarkdownCodeBlockProcessor('inkcommons', async (source, el, ctx) => {
      const path = source.trim();
      const box = el.createDiv('inkcommons-preview');
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile) || !['inkml', 'svg'].includes(file.extension)) { box.setText('InkCommons sketch not found.'); return; }
      try {
        let xml = await this.app.vault.read(file);
        let replay: ReplayControls | null = null;
        let previewUrl: string | null = null;
        let editorAbort: AbortController | null = null;
        let composite = false;
        const untrackTheme = this.themes.track(box, () => { if (composite) void show(null).catch(error => box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`)); });
        const edit = (): void => { if (file.extension === 'svg') { advanced(); return; } void this.editSketch(file, xml, (updated, sketch) => { xml = updated; void show(sketch); }); };
        const advanced = (): void => { void editAdvanced(); };
        const unlink = (): void => { void removeSketch(false); };
        const remove = (): void => { void removeSketch(true); };
        const flatten = (): void => { void createUntimedCopy(); };
        const copyText = (): void => { void this.copyRecognisedText(file.extension === 'inkml' ? { xml } : { svg: true }); };
        const debugText = (): void => { void this.debugRecognition({ xml }); };
        let occurrence: FormulaOccurrence | null = null;
        const formula = (select: boolean): void => {
          occurrence ??= this.formulaReading().occurrence(ctx.sourcePath, async () => ({ id: file.path, path: file.path, content: await this.app.vault.read(file) }), () => this.locateBlock(el, ctx, box), box);
          void (select ? this.formulaReading().select(occurrence) : this.formulaReading().read(occurrence));
        };
        const readFormula = (): void => formula(false);
        const selectFormula = (): void => formula(true);
        const makeMenu = (): Menu => {
          const menu = new Menu();
          menu.addItem(item => item.setTitle('Edit drawing').setIcon('pencil').onClick(advanced));
          if (file.extension === 'inkml') menu.addItem(item => item.setTitle('Simple ink editor').setIcon('pen-line').onClick(edit));
          menu.addItem(item => item.setTitle('Copy recognised text').setIcon('clipboard-copy').onClick(copyText));
          if (file.extension === 'inkml' && this.settings.recognitionDebug) menu.addItem(item => item.setTitle('Debug recognition').setIcon('bug').onClick(debugText));
          if (file.extension === 'inkml' && this.settings.formulaReading) {
            menu.addItem(item => item.setTitle('Read formula').setIcon('sigma').onClick(readFormula));
            menu.addItem(item => item.setTitle('Select formula strokes…').setIcon('lasso-select').onClick(selectFormula));
          }
          menu.addItem(item => item.setTitle('Flatten timing').setIcon('copy').onClick(flatten));
          menu.addItem(item => item.setTitle('Remove from note').setIcon('unlink').onClick(unlink));
          menu.addItem(item => item.setTitle('Remove from note and delete file').setIcon('trash').onClick(remove));
          return menu;
        };
        const contextMenu = (event: MouseEvent): void => {
          event.preventDefault(); event.stopPropagation(); makeMenu().showAtMouseEvent(event);
        };
        const more = (button: HTMLButtonElement): void => { const rect = button.getBoundingClientRect(); makeMenu().showAtPosition({ x: rect.left, y: rect.bottom }, button.ownerDocument); };
        box.addEventListener('contextmenu', contextMenu);
        ctx.addChild(new class extends MarkdownRenderChild {
          onunload(): void { untrackTheme(); editorAbort?.abort(); replay?.destroy(); replay = null; if (previewUrl) URL.revokeObjectURL(previewUrl); box.removeEventListener('contextmenu', contextMenu); }
        }(box));
        const show = async (drawing: Drawing | null): Promise<void> => {
          replay?.destroy(); replay = null; box.empty();
          if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
          composite = drawing === null;
          if (drawing === null) {
            if (xml.length > 4_000_000 || /<!DOCTYPE/i.test(xml)) throw new Error('Unsupported or oversized drawing.');
            if (await drawingStatus(xml) !== 'drawing') throw new Error('This SVG was changed outside InkCommons and cannot safely be edited.');
            const picture = await drawingSvg(xml);
            if (!picture) throw new Error('Cannot display this drawing.');
            requireSafeSvg(picture);
            previewUrl = URL.createObjectURL(new Blob([themedPicture(picture, this.themes.resolve(box.ownerDocument))], { type: 'image/svg+xml' }));
            this.showComposite(box, box.createEl('img', { attr: { src: previewUrl, alt: 'Drawing' } }), xml);
            box.createEl('p', { text: 'Replay is not yet available for composite drawings.', cls: 'inkcommons-warning' });
          } else if (!drawing.shapes.length) {
            box.createEl('p', { text: 'This InkML sketch is empty. Edit it, remove its block from this note, or remove both the block and the file.', cls: 'inkcommons-warning' });
          } else {
            const svg = this.showInk(box, drawing, file.path);
            const replayHost = box.createDiv('inkcommons-replay');
            replay = new ReplayControls(replayHost, drawing, current => render(svg, current), setIcon);
          }
          box.appendChild(createSketchActions(advanced, more, setIcon, drawing?.shapes.length ? copyText : null));
        };
        const editAdvanced = async (): Promise<void> => {
          if (editorAbort) return;
          const controller = new AbortController(); editorAbort = controller;
          try {
            const current = await this.app.vault.read(file);
            if (controller.signal.aborted) return;
            if (current !== xml) throw new Error('The drawing changed. Reopen the note before editing.');
            const source = file.extension === 'inkml' ? toInkml(parseOwned(current)) : current;
            const paper = this.editorPaper(file.path);
            const result = await openExtendedEditor(source, controller.signal, paper.options, this.editorStorage, { renderMermaid }, this.themes);
            if (controller.signal.aborted) return;
            // Only the paper changed: InkML is unchanged, the preview shows the new paper.
            if (result.status === 'unchanged' && paper.changed() && file.extension === 'inkml') { await show(parseOwned(xml)); return; }
            if (result.status === 'cancelled' || result.status === 'unchanged') return;
            if (result.status === 'emptied') { new Notice('The drawing was emptied. The original was kept; remove it from the note if desired.', 10000); return; }
            const format = drawingFormat(result.text);
            if (format === 'inkml' && file.extension === 'inkml') {
              const updated = serialize(fromInkml(result.text, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 }));
              await this.app.vault.process(file, existing => { if (controller.signal.aborted || existing !== current) throw new Error('The sketch changed or the editor closed.'); return updated; });
              xml = updated; await show(parseOwned(updated)); new Notice('Sketch saved.'); return;
            }
            if (format !== 'svg') throw new Error('Unsupported drawing format.');
            if (file.extension === 'svg') {
              await this.app.vault.process(file, existing => { if (controller.signal.aborted || existing !== current) throw new Error('The drawing changed or the editor closed.'); return result.text; });
              xml = result.text; await show(null); new Notice('Drawing saved.'); return;
            }
            const section = ctx.getSectionInfo(el), note = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
            if (!section || !(note instanceof TFile)) throw new Error('Cannot locate this block in the note. Reopen it before converting.');
            const parent = file.parent?.path === '/' ? '' : file.parent?.path ?? '';
            let target = '';
            for (let i = 0; i < 10000; i++) {
              const candidate = `${parent ? `${parent}/` : ''}${file.basename}${i ? ` ${i}` : ''}.svg`;
              if (!this.app.vault.getAbstractFileByPath(candidate)) { target = candidate; break; }
            }
            if (!target) throw new Error('Could not find an available SVG filename.');
            if (await this.app.vault.read(file) !== current || controller.signal.aborted) throw new Error('The sketch changed or the editor closed.');
            await this.app.vault.create(target, result.text);
            try { await this.app.vault.process(note, text => { if (controller.signal.aborted) throw new Error('Editor closed'); return replaceSketchPath(text, section.lineStart, section.lineEnd, path, target); }); }
            catch { new Notice(`InkCommons: the SVG was saved at ${target}, but the note was not updated.`, 12000); return; }
            new Notice('Drawing saved as SVG; the original InkML was kept.', 10000);
          } catch (error) { if (!controller.signal.aborted) new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 12000); }
          finally { editorAbort = null; }
        };
        const createUntimedCopy = async (): Promise<void> => {
          const mode = this.settings.flattenMode === 'ask'
            ? await new Promise<'copy' | 'overwrite' | null>(resolve => new FlattenChoiceModal(this.app, resolve).open())
            : this.settings.flattenMode;
          if (!mode) return;
          try {
            const current = await this.app.vault.read(file);
            if (current !== xml) throw new Error('The sketch changed. Reopen the note before copying it.');
            const drawing = file.extension === 'inkml' ? parseOwned(current) : null;
            const untimed = drawing ? serialize(flattenTiming(drawing)) : await flattenComposite(current);
            if (!untimed) throw new Error('This drawing cannot safely be flattened.');
            if (mode === 'overwrite') {
              const updated = untimed;
              await this.app.vault.process(file, existing => {
                if (existing !== current) throw new Error('The sketch changed elsewhere. Reopen it before saving.');
                return updated;
              });
              xml = updated; await show(drawing ? parseOwned(updated) : null);
              new Notice('Recorded timing removed from the original sketch.');
              return;
            }
            const section = ctx.getSectionInfo(el);
            const note = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
            if (!section || !(note instanceof TFile)) throw new Error('Cannot locate this block in the note. Reopen it and try again.');
            const parent = file.parent?.path === '/' ? '' : file.parent?.path ?? '';
            let copyPath = '';
            for (let i = 0; i < 10000; i++) {
              const candidate = `${parent ? `${parent}/` : ''}${file.basename} untimed${i ? ` ${i}` : ''}.${file.extension}`;
              if (!this.app.vault.getAbstractFileByPath(candidate)) { copyPath = candidate; break; }
            }
            if (!copyPath) throw new Error('Could not find an available filename for the copy.');
            await this.app.vault.create(copyPath, untimed);
            try {
              await this.app.vault.process(note, text => insertSketchCopy(text, section.lineStart, section.lineEnd, path, copyPath));
            } catch {
              throw new Error(`The copy was saved at ${copyPath}, but the note changed and was not updated.`);
            }
            new Notice('Untimed copy created; the original was kept.');
          } catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
        };
        const removeSketch = async (deleteFile: boolean): Promise<void> => {
          if (deleteFile && !await new Promise<boolean>(resolve => new DeleteAttachmentModal(this.app, resolve).open())) return;
          try {
            const current = await this.app.vault.read(file);
            if (current !== xml) throw new Error('The sketch changed. Reopen the note before removing it.');
            const section = ctx.getSectionInfo(el);
            const note = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
            if (!section || !(note instanceof TFile)) throw new Error('Cannot locate this block in the note. Reopen it and try again.');
            await this.app.vault.process(note, text => removeSketchBlock(text, section.lineStart, section.lineEnd, path));
            if (deleteFile) {
              if (await this.app.vault.read(file) !== current) throw new Error('The block was removed, but the file changed and was not deleted.');
              try { if (!await this.app.fileManager.trashFile(file)) throw new Error('File was not removed.'); }
              catch { throw new Error('The block was removed, but the file could not be deleted.'); }
            }
            new Notice(deleteFile ? 'Sketch block removed and file deleted.' : 'Sketch block removed; the file was kept.');
          } catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
        };
        await show(file.extension === 'inkml' ? parseOwned(xml) : null);
      } catch (error) { box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`); }
    });
  }
  private async renderStandardInk(box: HTMLElement, ctx: MarkdownPostProcessorContext, initial: string, save: (original: string, updated: string) => Promise<void>, remove?: RemoveAttachment, path: string | null = null, locate?: () => Promise<FormulaAnchor>): Promise<void> {
    let source = initial;
    let replay: ReplayControls | null = null;
    let editor: AbortController | null = null;
    let disposed = false;
    const untrackTheme = this.themes.track(box);
    ctx.addChild(new class extends MarkdownRenderChild {
      onunload(): void { disposed = true; untrackTheme(); editor?.abort(); replay?.destroy(); replay = null; }
    }(box));
    // One token per occurrence: two links to the same file are read separately.
    let occurrence: FormulaOccurrence | null = null;
    const formula = (select: boolean): void => {
      occurrence ??= this.formulaReading().occurrence(ctx.sourcePath, async () => {
        if (path === null) return { id: `${ctx.sourcePath}#inkml`, path: ctx.sourcePath, content: source };
        const file = this.app.vault.getAbstractFileByPath(path);
        if (!(file instanceof TFile)) throw new Error('The sketch was moved or deleted.');
        return { id: file.path, path: file.path, content: await this.app.vault.read(file) };
      }, locate, box);
      void (select ? this.formulaReading().select(occurrence) : this.formulaReading().read(occurrence));
    };
    const readFormula = (): void => formula(false);
    const selectFormula = (): void => formula(true);
    const inspect = (xml: string): { drawing: Drawing; canonical: string | null; owned: boolean } => {
      if (xml.length > 4_000_000 || /<!DOCTYPE/i.test(xml)) throw new Error('Unsupported or oversized InkML.');
      const document = new DOMParser().parseFromString(xml, 'application/xml');
      if (document.querySelector('parsererror') || document.documentElement.localName !== 'ink' || document.documentElement.namespaceURI !== 'http://www.w3.org/2003/InkML') throw new Error('Invalid InkML.');
      const owned = xml.includes('<!-- InkCommons sketch v1 -->');
      const drawing = fromInkml(xml, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 });
      const canonical = toInkml(drawing);
      const comparable = xml.replace('<!-- InkCommons sketch v1 -->\n', '');
      return { drawing, canonical: canonical.replace(/\n$/, '') === comparable.replace(/\n$/, '') ? canonical : null, owned };
    };
    const show = (): void => {
      replay?.destroy(); replay = null; box.empty();
      const { drawing, canonical } = inspect(source);
      if (!drawing.shapes.length) box.createEl('p', { text: 'This InkML sketch is empty.', cls: 'inkcommons-warning' });
      else {
        const svg = this.showInk(box, drawing, path);
        replay = new ReplayControls(box.createDiv('inkcommons-replay'), drawing, current => render(svg, current), setIcon);
      }
      if (!canonical) box.createEl('p', { text: 'Preview only: this InkML contains data that cannot safely be rewritten.', cls: 'inkcommons-warning' });
      const copyText = drawing.shapes.length ? () => { void this.copyRecognisedText({ xml: source }); } : null;
      const debugText = drawing.shapes.length ? () => { void this.debugRecognition({ xml: source }); } : null;
      if (remove) this.addStandardActions(box, canonical ? () => { void edit(); } : null, deleteFile => { void remove(deleteFile, source); }, copyText, true, debugText, drawing.shapes.length ? { read: readFormula, select: selectFormula } : null);
      else {
        const icon = (label: string, name: string, action: () => void): void => {
          const button = box.createEl('button', { cls: 'clickable-icon inkcommons-icon-button', attr: { 'aria-label': label, title: label } });
          setIcon(button, name);
          button.addEventListener('click', action);
        };
        if (canonical) icon('Edit drawing', 'pencil', () => { void edit(); });
        if (copyText) icon('Copy recognised text', 'clipboard-copy', copyText);
        if (drawing.shapes.length && this.settings.formulaReading) {
          icon('Read formula', 'sigma', readFormula);
          icon('Select formula strokes…', 'lasso-select', selectFormula);
        }
      }
    };
    const edit = async (): Promise<void> => {
      if (editor || disposed) return;
      const controller = new AbortController(); editor = controller;
      try {
        const original = source; const { canonical, owned } = inspect(original);
        if (!canonical) throw new Error('This InkML cannot safely be edited.');
        const paper = this.editorPaper(path);
        const result = await openExtendedEditor(canonical, controller.signal, paper.options, this.editorStorage, { renderMermaid }, this.themes);
        if (!controller.signal.aborted && !disposed && result.status === 'unchanged' && paper.changed()) { show(); return; }
        if (controller.signal.aborted || result.status === 'cancelled' || result.status === 'unchanged') return;
        if (result.status === 'emptied') { new Notice('The drawing was emptied. The original was kept.', 10000); return; }
        if (drawingFormat(result.text) === 'svg') {
          const name = `InkCommons ${new Date().toISOString().replace(/[:.]/g, '-')}.svg`;
          const path = await this.sketchPath(name, ctx.sourcePath);
          if (controller.signal.aborted) return;
          const copy = await this.app.vault.create(path, result.text);
          new Notice(`Composite drawing saved at ${copy.path}. Add a link to it in the note; the original ink was kept.`, 15000);
          return;
        }
        if (drawingFormat(result.text) !== 'inkml') throw new Error('Unsupported drawing format.');
        const updated = owned ? serialize(fromInkml(result.text, { preserveCoordinates: true, minWidth: 1200, minHeight: 800 })) : result.text;
        await save(original, updated);
        if (!disposed) { source = updated; show(); }
        new Notice('Sketch saved.');
      } catch (error) { if (!controller.signal.aborted) new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 12000); }
      finally { editor = null; }
    };
    try { show(); } catch (error) { box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`); }
  }
  private async renderStandardSvg(box: HTMLElement, ctx: MarkdownPostProcessorContext, initial: string, save: (original: string, updated: string) => Promise<void>, remove?: RemoveAttachment): Promise<void> {
    let source = initial, previewUrl: string | null = null;
    let editor: AbortController | null = null, disposed = false;
    // Composite pictures are re-rendered: their embedded pictures are turned back on a dark sheet.
    const untrackTheme = this.themes.track(box, () => { if (!disposed) void show().catch(error => box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`)); });
    ctx.addChild(new class extends MarkdownRenderChild {
      onunload(): void { disposed = true; untrackTheme(); editor?.abort(); if (previewUrl) URL.revokeObjectURL(previewUrl); }
    }(box));
    const show = async (): Promise<void> => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      previewUrl = null; box.empty();
      requireSafeSvg(source);
      const picture = await drawingSvg(source);
      if (disposed) return;
      if (!picture) throw new Error('Cannot display this drawing.');
      requireSafeSvg(picture);
      previewUrl = URL.createObjectURL(new Blob([themedPicture(picture, this.themes.resolve(box.ownerDocument))], { type: 'image/svg+xml' }));
      this.showComposite(box, box.createEl('img', { attr: { src: previewUrl, alt: 'Drawing' } }), source);
      box.createEl('p', { text: 'Replay is not yet available for composite drawings.', cls: 'inkcommons-warning' });
      if (remove) this.addStandardActions(box, () => { void edit(); }, deleteFile => { void remove(deleteFile, source); }, () => { void this.copyRecognisedText({ svg: true }); });
      else {
        const button = box.createEl('button', { cls: 'clickable-icon inkcommons-icon-button', attr: { 'aria-label': 'Edit drawing', title: 'Edit drawing' } });
        setIcon(button, 'pencil'); button.addEventListener('click', () => { void edit(); });
      }
    };
    const edit = async (): Promise<void> => {
      if (editor || disposed) return;
      const controller = new AbortController(); editor = controller;
      try {
        const original = source;
        const result = await openExtendedEditor(original, controller.signal, this.editorPaper(null).options, this.editorStorage, { renderMermaid }, this.themes);
        if (controller.signal.aborted || result.status === 'cancelled' || result.status === 'unchanged') return;
        if (result.status === 'emptied') { new Notice('The drawing was emptied. The original was kept.', 10000); return; }
        if (drawingFormat(result.text) !== 'svg') throw new Error('Unsupported drawing format.');
        await save(original, result.text);
        if (!disposed) { source = result.text; await show(); }
        new Notice('Drawing saved.');
      } catch (error) { if (!controller.signal.aborted) new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 12000); }
      finally { editor = null; }
    };
    try { await show(); } catch (error) { if (!disposed) box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`); }
  }
  /**
   * The paper of the editor for a file. For InkML files, a paper chosen in the
   * editor is remembered by path; SVG drawings keep it in their metadata.
   */
  private editorPaper(path: string | null): { options: EditorPaper; changed: () => PaperKind | undefined } {
    let chosen: PaperKind | undefined;
    const remember = path !== null && /\.inkml$/i.test(path) ? path : null;
    const options: EditorPaper = {
      gridSpacing: mmToDrawingUnits(this.settings.gridStepMm),
      paper: settingsPaper(this.settings, filePaperKind(this.settings, remember)),
      papers: settingsPapers(this.settings),
      onPaperChange: (paper: Paper) => { chosen = paper.kind; if (remember) this.rememberPaper(remember, paper.kind); },
    };
    return { options, changed: () => chosen };
  }
  private rememberPaper(path: string, kind: PaperKind): void {
    this.updatePaperPaths(choosePaper(this.settings.paperByFile, path, kind, this.settings.paper));
  }
  private updatePaperPaths(next: Record<string, PaperKind> | null): void {
    if (!next) return;
    this.settings.paperByFile = next;
    void this.persistSettings().catch(error => new Notice(`InkCommons: Could not save the paper of a sketch: ${error instanceof Error ? error.message : String(error)}`, 10000));
  }
  /** The ink preview of a sketch, over its paper when shown in notes. */
  private showInk(box: HTMLElement, drawing: Drawing, path: string | null): SVGSVGElement {
    const options = { crop: this.settings.cropPreview, padding: this.settings.cropPadding };
    const svg = surface(drawing, options);
    const paper = this.settings.paperInPreview ? settingsPaper(this.settings, filePaperKind(this.settings, path)) : undefined;
    addPaperLayer(box.createDiv('inkcommons-picture'), svg, paper, previewBounds(drawing, options));
    return svg;
  }
  /** Puts the picture of a composite drawing over its paper when shown in notes: its own, else the default. */
  private showComposite(box: HTMLElement, image: HTMLImageElement, source: string): void {
    if (!this.settings.paperInPreview) return;
    let stored: { paper: Paper | undefined; box: PaperBox };
    try { stored = compositePaper(source); } catch { return; }
    const paper = stored.paper ?? settingsPaper(this.settings, this.settings.paper);
    if (paper.kind === 'blank') return;
    const frame = box.createDiv('inkcommons-picture');
    addPaperLayer(frame, image, paper, stored.box);
  }
  private addStandardActions(box: HTMLElement, edit: (() => void) | null, remove: (deleteFile: boolean) => void, copyText: (() => void) | null = null, copyButton = false, debugText: (() => void) | null = null, formula: { read: () => void; select: () => void } | null = null): void {
    const makeMenu = (): Menu => {
      const menu = new Menu();
      if (edit) menu.addItem(item => item.setTitle('Edit drawing').setIcon('pencil').onClick(edit));
      if (copyText) menu.addItem(item => item.setTitle('Copy recognised text').setIcon('clipboard-copy').onClick(copyText));
      if (debugText && this.settings.recognitionDebug) menu.addItem(item => item.setTitle('Debug recognition').setIcon('bug').onClick(debugText));
      if (formula && this.settings.formulaReading) {
        menu.addItem(item => item.setTitle('Read formula').setIcon('sigma').onClick(formula.read));
        menu.addItem(item => item.setTitle('Select formula strokes…').setIcon('lasso-select').onClick(formula.select));
      }
      menu.addItem(item => item.setTitle('Remove from note').setIcon('unlink').onClick(() => remove(false)));
      menu.addItem(item => item.setTitle('Remove from note and delete file').setIcon('trash').onClick(() => remove(true)));
      return menu;
    };
    const more = (button: HTMLButtonElement): void => { const rect = button.getBoundingClientRect(); makeMenu().showAtPosition({ x: rect.left, y: rect.bottom }, button.ownerDocument); };
    box.oncontextmenu = event => { event.preventDefault(); event.stopPropagation(); makeMenu().showAtMouseEvent(event); };
    box.appendChild(createSketchActions(edit, more, setIcon, copyButton ? copyText : null));
  }
  /** Copies the sketch at the cursor: an `inkcommons` block, an inline `inkml` block or a link to a drawing. */
  private async copySketchAtCursor(editor: Editor, notePath: string): Promise<void> {
    const cursor = editor.getCursor();
    const found = sketchAtCursor(editor.getValue().split('\n'), cursor.line, cursor.ch);
    if (!found) { new Notice('Place the cursor on a sketch block or on a link to a sketch.'); return; }
    if (found.kind === 'inline') { await this.copyRecognisedText({ xml: found.xml }); return; }
    const file = found.kind === 'block' ? this.app.vault.getAbstractFileByPath(found.path) : this.resolveSketchLink(found.target, notePath);
    if (!(file instanceof TFile) || !['inkml', 'svg'].includes(file.extension.toLowerCase())) { new Notice('InkCommons sketch not found.'); return; }
    if (file.extension.toLowerCase() === 'svg') { await this.copyRecognisedText({ svg: true }); return; }
    try { await this.copyRecognisedText({ xml: await this.app.vault.read(file) }); }
    catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
  }
  /** Recognises the sketch line by line and copies the text. The clipboard is never changed to empty text. */
  async copyRecognisedText(source: RecognitionSource): Promise<void> {
    await this.withRecognizer(source, 'recognition failed. The clipboard was not changed.', async (strokes, settings, progress) => {
      const reading = await this.recognition.read(strokes, settings);
      progress(null);
      if (!reading.text) { new Notice('No text was recognised in this sketch. The clipboard was not changed.', 10000); return; }
      await navigator.clipboard.writeText(reading.text);
      const notes = [
        reading.uncertain.length ? `Low confidence on ${describeLines(reading.uncertain)}: check the text before using it.` : '',
        reading.unread.length ? `Nothing was recognised on ${describeLines(reading.unread)}, which ${reading.unread.length > 1 ? 'were' : 'was'} left out.` : '',
      ].filter(Boolean);
      new Notice([`Copied recognised text: “${truncate(reading.text)}”`, ...notes].join('\n'), notes.length ? 15000 : 6000);
    });
  }
  /** Recognises the sketch line by line with the recogniser's debug output and shows it. Nothing is copied. */
  async debugRecognition(source: RecognitionSource): Promise<void> {
    await this.withRecognizer(source, 'recognition debug failed.', async (strokes, settings, progress) => {
      const lines = await this.recognition.debug(strokes, settings);
      progress(null);
      new RecognitionDebugModal(this.app, strokes, lines, settings).open();
    });
  }
  /**
   * Reads the strokes of a sketch, loads the recogniser (asking before any download) and runs
   * `use` with the current settings. One recognition runs at a time; errors become notices.
   */
  private async withRecognizer(source: RecognitionSource, failure: string, use: (strokes: InkStroke[], settings: RecognitionSettings, progress: (text: string | null) => void) => Promise<void>): Promise<void> {
    if ('svg' in source) { new Notice('This drawing is an SVG picture without pen strokes. Only InkML sketches can be recognised.', 8000); return; }
    if (this.recognising) { new Notice('Recognition is already running.'); return; }
    let strokes;
    try { strokes = inkmlStrokes(source.xml); }
    catch (error) { new Notice(`InkCommons: cannot read the strokes of this sketch. ${error instanceof Error ? error.message : String(error)}`, 10000); return; }
    if (!strokes.length) { new Notice('This sketch has no pen strokes to recognise.'); return; }
    this.recognising = true;
    const progress = { notice: null as Notice | null, show(text: string | null) { this.notice?.hide(); this.notice = text ? new Notice(text, 0) : null; } };
    try {
      const language = this.settings.recognitionLanguage;
      if (!await this.prepareRecognizer(language, this.settings.recognitionOutput, text => progress.show(text))) return;
      progress.show('Recognising handwriting…');
      await use(strokes, { language, outputType: this.settings.recognitionOutput, markOrder: this.settings.recognitionMarkOrder }, text => progress.show(text));
    } catch (error) {
      new Notice(`InkCommons: ${failure} ${error instanceof Error ? error.message : String(error)}`, 12000);
    } finally { progress.show(null); this.recognising = false; }
  }
  /**
   * Loads the recogniser for a language, asking before any download. Inline maths and alphanumeric
   * also need the maths LM, downloaded the first time one of them is used. A recogniser with the
   * maths LM serves every output type. Returns false when the user declines.
   */
  private async prepareRecognizer(language: RecognitionLanguage, outputType: RecognitionOutput, status: (text: string) => void): Promise<boolean> {
    const maths = usesMathLm(outputType), key = `${MODEL_REVISION}/${language}`;
    if (this.recognition.model === `${key}+math` || (!maths && this.recognition.model === key)) return true;
    const io = this.modelIo(), folder = modelFolder(this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`);
    const missing = await missingModelFiles(io, folder, language, maths);
    if (missing.length) {
      if (!await new Promise<boolean>(resolve => new ModelDownloadModal(this.app, missing, language, resolve).open())) return false;
      status('Downloading handwriting recognition files…');
    } else status('Loading handwriting recognition…');
    await this.recognition.load(maths ? `${key}+math` : key, await loadModelFiles(io, folder, language, missing.length > 0, maths));
    return true;
  }
  /** Local formula reading, created on first use. Turned on in the settings: the reader is a research preview. */
  private formulaReading(): FormulaReading {
    if (this.formula) return this.formula;
    const progress = { notice: null as Notice | null };
    this.formula = new FormulaReading({
      io: this.modelIo(),
      folder: this.manifest.dir ?? `${this.app.vault.configDir}/plugins/${this.manifest.id}`,
      vaultId: () => this.app.vault.getName(),
      noteExists: path => this.app.vault.getAbstractFileByPath(path) instanceof TFile,
      renderFormula: mathJaxRenderer({ loadMathJax, renderMath, finishRenderMath }),
      confirmDownload: (files, model) => new Promise<boolean>(resolve => new FormulaDownloadModal(this.app, files, model, resolve).open()),
      selectStrokes: select => new Promise(resolve => new FormulaSelectModal(this.app, select, resolve).open()),
      progress: text => { progress.notice?.hide(); progress.notice = text ? new Notice(text, 0) : null; },
      notice: text => { new Notice(text, 10000); },
      notes: this.formulaNotes,
      show: (session, view) => { const modal = new FormulaModal(this.app, session, this.formula!.model, view); modal.open(); return modal; },
    });
    return this.formula;
  }
  private modelIo(): ModelIo {
    const adapter = this.app.vault.adapter;
    return {
      exists: path => adapter.exists(path),
      read: path => adapter.readBinary(path),
      write: (path, data) => adapter.writeBinary(path, data),
      remove: path => adapter.remove(path),
      mkdir: async path => {
        let current = '';
        for (const part of path.split('/')) {
          current = current ? `${current}/${part}` : part;
          if (!await adapter.exists(current)) await adapter.mkdir(current);
        }
      },
      download: async url => {
        const response = await requestUrl({ url, throw: false });
        if (response.status !== 200) throw new Error(`Download failed (HTTP ${response.status}).`);
        return response.arrayBuffer;
      },
    };
  }
  private resolveSketchLink(target: string, notePath: string): TFile | null {
    const first = this.app.metadataCache.getFirstLinkpathDest(target, notePath);
    if (first) return first;
    try { return this.app.metadataCache.getFirstLinkpathDest(decodeURIComponent(target), notePath); } catch { return null; }
  }
  /** The block rendered in `el`, where it stands in the note now. */
  private async locateBlock(el: HTMLElement, ctx: MarkdownPostProcessorContext, box: HTMLElement): Promise<FormulaAnchor> {
    const section = ctx.getSectionInfo(el);
    if (!section) throw new Error('Cannot locate this block in the note.');
    return blockAnchor(ctx.sourcePath, await this.formulaNotes.read(ctx.sourcePath, box), section.lineStart, section.lineEnd, section.text);
  }
  /** The exact link rendered as `link` in `el`, as recorded in the metadata cache. */
  private readingLink(el: HTMLElement, link: HTMLAnchorElement, ctx: MarkdownPostProcessorContext, file: TFile): { note: TFile; from: number; to: number; original: string } {
    const note = this.app.vault.getAbstractFileByPath(ctx.sourcePath), section = ctx.getSectionInfo(el);
    if (!(note instanceof TFile) || !section) throw new Error('Cannot locate this link in the note. Reopen it and try again.');
    const matches = (this.app.metadataCache.getFileCache(note)?.links ?? []).filter(ref =>
      ref.position.start.line >= section.lineStart && ref.position.end.line <= section.lineEnd && this.resolveSketchLink(ref.link, note.path)?.path === file.path)
      .sort((a, b) => a.position.start.offset - b.position.start.offset);
    const anchors = Array.from(el.querySelectorAll<HTMLAnchorElement>('a.internal-link')).filter(anchor => {
      if (anchor.closest('.inkcommons-preview')) return false;
      const target = anchor.getAttribute('data-href') || anchor.getAttribute('href') || '';
      return this.resolveSketchLink(target, note.path)?.path === file.path;
    });
    const index = anchors.indexOf(link);
    if (index < 0 || matches.length !== anchors.length || !matches[index]) throw new Error('Cannot identify this link safely. Reopen the note and try again.');
    const reference = matches[index];
    return { note, from: reference.position.start.offset, to: reference.position.end.offset, original: reference.original };
  }
  private async prepareReadingRemoval(el: HTMLElement, link: HTMLAnchorElement, ctx: MarkdownPostProcessorContext, file: TFile): Promise<() => Promise<void>> {
    const { note, from, to, original } = this.readingLink(el, link, ctx, file);
    const snapshot = await this.app.vault.read(note);
    removeLinkAt(snapshot, snapshot, from, to, original);
    return async () => { await this.app.vault.process(note, text => removeLinkAt(text, snapshot, from, to, original)); };
  }
  private async prepareLiveRemoval(reference: LiveInkReference, notePath: string): Promise<() => Promise<void>> {
    const { view, from, to, original } = reference;
    if (view.state.field(editorInfoField, false)?.file?.path !== notePath) throw new Error('The active note changed.');
    const snapshot = view.state.doc.toString();
    removeLinkAt(snapshot, snapshot, from, to, original);
    return async () => {
      if (view.state.field(editorInfoField, false)?.file?.path !== notePath) throw new Error('The active note changed.');
      removeLinkAt(view.state.doc.toString(), snapshot, from, to, original);
      view.dispatch({ changes: { from, to, insert: '' } });
    };
  }
  private async removeAttachment(file: TFile, original: string, deleteFile: boolean, prepare: PrepareReferenceRemoval): Promise<void> {
    try {
      const expectedPath = file.path;
      const removeReference = await prepare();
      if (deleteFile && !await new Promise<boolean>(resolve => new DeleteAttachmentModal(this.app, resolve).open())) return;
      if (file.path !== expectedPath || this.app.vault.getAbstractFileByPath(expectedPath) !== file) throw new Error('The sketch was moved or replaced. Reopen the note before removing it.');
      if (await this.app.vault.read(file) !== original) throw new Error('The sketch changed. Reopen the note before removing it.');
      await removeReference();
      if (deleteFile) {
        if (file.path !== expectedPath || this.app.vault.getAbstractFileByPath(expectedPath) !== file || await this.app.vault.read(file) !== original) throw new Error('The link was removed, but the file changed or moved and was not deleted.');
        try { if (!await this.app.fileManager.trashFile(file)) throw new Error('File was not removed.'); }
        catch { throw new Error('The link was removed, but the file could not be deleted.'); }
      }
      new Notice(deleteFile ? 'Sketch link removed and file deleted.' : 'Sketch link removed; the file was kept.');
    } catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
  }
  private async createSketch(editor: Editor, view: MarkdownView): Promise<void> {
    const note = view.file;
    if (!note) { new Notice('Open a note first.'); return; }
    if (this.newEditor) return;
    const controller = new AbortController(); this.newEditor = controller;
    const drawing = emptyDrawing(1200, 800); drawing.showGrid = false;
    const noteIsCurrent = (): boolean => view.file === note && view.editor === editor && this.app.workspace.getActiveViewOfType(MarkdownView) === view;
    try {
      const source = toInkml(drawing);
      const paper = this.editorPaper(null);
      const result = await openExtendedEditor(source, controller.signal, paper.options, this.editorStorage, { renderMermaid }, this.themes);
      if (controller.signal.aborted) return;
      const prepared = prepareNewDrawing(result);
      if (!prepared) return;
      const { extension, content } = prepared;
      if (!noteIsCurrent()) throw new Error('The active note changed. Return to the original note before saving.');
      const name = `InkCommons ${new Date().toISOString().replace(/[:.]/g, '-')}.${extension}`;
      const path = await this.sketchPath(name, note.path);
      if (controller.signal.aborted || !noteIsCurrent()) throw new Error('The active note changed.');
      const file = await this.app.vault.create(path, content);
      const chosen = paper.changed();
      if (chosen && extension === 'inkml') this.rememberPaper(file.path, chosen);
      if (controller.signal.aborted || !noteIsCurrent()) { new Notice(`Sketch saved at ${file.path}, but the note changed before it could be linked.`, 10000); return; }
      editor.replaceSelection(`\n${this.app.fileManager.generateMarkdownLink(file, note.path)}\n`);
    } catch (error) { if (!controller.signal.aborted) new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 12000); }
    finally { this.newEditor = null; }
  }
  private async editSketch(file: TFile, original: string, onSaved: (xml: string, drawing: Drawing) => void): Promise<void> {
    try {
      const current = await this.app.vault.read(file);
      if (current !== original) throw new Error('The sketch changed. Reopen the note before editing.');
      const drawing = parseOwned(current);
      new SketchModal(this.app, drawing, async data => {
        const updated = serialize(data);
        await this.app.vault.process(file, existing => {
          if (existing !== current) throw new Error('The sketch changed elsewhere. Reopen it before saving.');
          return updated;
        });
        onSaved(updated, data);
        new Notice('Sketch saved.');
      }, this.themes).open();
    } catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
  }
  private async sketchPath(name: string, notePath: string): Promise<string> {
    if (this.settings.folderMode === 'obsidian') return this.app.fileManager.getAvailablePathForAttachment(name, notePath);
    const mode = this.settings.folderMode;
    const folder = resolveSketchFolder(mode, mode === 'fixed' ? this.settings.fixedFolder : this.settings.relativeFolder, notePath);
    let parent = '';
    for (const component of folder.split('/').filter(Boolean)) {
      parent = parent ? `${parent}/${component}` : component;
      let existing = this.app.vault.getAbstractFileByPath(parent);
      if (!existing) {
        try { await this.app.vault.createFolder(parent); }
        catch (error) { if (!this.app.vault.getAbstractFileByPath(parent)) throw error; }
        existing = this.app.vault.getAbstractFileByPath(parent);
      }
      if (!(existing instanceof TFolder)) throw new Error(`Not a folder: ${parent}`);
    }
    const dot = name.lastIndexOf('.');
    const stem = name.slice(0, dot), extension = name.slice(dot);
    for (let i = 0; i < 10000; i++) {
      const candidate = `${folder ? `${folder}/` : ''}${stem}${i ? ` ${i}` : ''}${extension}`;
      if (!this.app.vault.getAbstractFileByPath(candidate)) return candidate;
    }
    throw new Error('Could not find an available sketch filename.');
  }
}


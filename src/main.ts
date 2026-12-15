import { App, Editor, MarkdownRenderChild, MarkdownView, Menu, Modal, Notice, Plugin, PluginSettingTab, Setting, TFile, TFolder } from 'obsidian';
import { emptyDrawing, newId, type Drawing, type FreeShape } from '@inkcommons/core';
import { parseOwned, serialize } from './sketch';
import { ReplayControls } from './replay-controls';
import { removeSketchBlock } from './empty-sketch';
import { DEFAULT_SETTINGS, resolveSketchFolder, type InkSettings, type FolderMode } from './storage';
import { createSketchActions } from './sketch-actions';

const svgNs = 'http://www.w3.org/2000/svg';
function surface(drawing: Drawing): SVGSVGElement {
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', `0 0 ${drawing.width} ${drawing.height}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Handwritten sketch');
  return svg;
}
function render(svg: SVGSVGElement, drawing: Drawing): void {
  svg.replaceChildren();
  for (const stroke of drawing.shapes) {
    if (!stroke.points.length) continue;
    const el = document.createElementNS(svgNs, stroke.points.length === 1 ? 'circle' : 'polyline');
    if (stroke.points.length === 1) {
      el.setAttribute('cx', String(stroke.points[0]![0])); el.setAttribute('cy', String(stroke.points[0]![1]));
      el.setAttribute('r', String((stroke.width ?? 2.5) / 2)); el.setAttribute('fill', stroke.stroke ?? '#000000');
    } else {
      el.setAttribute('points', stroke.points.map(p => p.join(',')).join(' ')); el.setAttribute('fill', 'none');
      el.setAttribute('stroke', stroke.stroke ?? '#000000'); el.setAttribute('stroke-width', String(stroke.width ?? 2.5));
      el.setAttribute('stroke-linecap', 'round'); el.setAttribute('stroke-linejoin', 'round');
    }
    if (stroke.opacity !== undefined) el.setAttribute('opacity', String(stroke.opacity));
    svg.appendChild(el);
  }
}

class SketchModal extends Modal {
  private drawing: Drawing;
  private svg!: SVGSVGElement;
  private color = '#111111';
  private width = 3;
  private dirty = false;
  private saving = false;
  private active: FreeShape | null = null;
  private started = 0;
  private sessionStart = performance.now();
  private session: number;
  constructor(app: App, drawing: Drawing, private saveDrawing: (drawing: Drawing) => Promise<void>) {
    super(app); this.drawing = drawing;
    this.session = Math.max(0, ...drawing.shapes.map(s => s.timeSession ?? 0)) + 1;
  }
  onOpen(): void {
    this.modalEl.addClass('inkcommons-editor');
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
      const rect = this.svg.getBoundingClientRect();
      return [Math.max(0, Math.min(this.drawing.width, (e.clientX - rect.left) * this.drawing.width / rect.width)), Math.max(0, Math.min(this.drawing.height, (e.clientY - rect.top) * this.drawing.height / rect.height))];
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
    if (this.saving) return;
    if (this.dirty && !window.confirm('Discard unsaved sketch changes?')) return;
    super.close();
  }
  onClose(): void { this.contentEl.empty(); }
}

export default class InkCommonsPlugin extends Plugin {
  settings: InkSettings = { ...DEFAULT_SETTINGS };
  async onload(): Promise<void> {
    this.settings = { ...DEFAULT_SETTINGS, ...await this.loadData() };
    if (!['obsidian', 'fixed', 'relative'].includes(this.settings.folderMode)) this.settings.folderMode = 'obsidian';
    this.addSettingTab(new InkSettingsTab(this.app, this));
    this.addCommand({ id: 'new-sketch', name: 'Create handwritten sketch', editorCallback: (editor, view) => {
      if (view instanceof MarkdownView) this.createSketch(editor, view);
      else new Notice('Open a note in the main editor first.');
    } });
    this.registerMarkdownCodeBlockProcessor('inkcommons', async (source, el, ctx) => {
      const path = source.trim();
      const box = el.createDiv('inkcommons-preview');
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile) || file.extension !== 'inkml') { box.setText('InkCommons sketch not found.'); return; }
      try {
        let xml = await this.app.vault.read(file);
        let replay: ReplayControls | null = null;
        const edit = (): void => { void this.editSketch(file, xml, (updated, sketch) => { xml = updated; show(sketch); }); };
        const unlink = (): void => { void removeSketch(false); };
        const remove = (): void => { void removeSketch(true); };
        const contextMenu = (event: MouseEvent): void => {
          event.preventDefault(); event.stopPropagation();
          const menu = new Menu();
          menu.addItem(item => item.setTitle('Edit sketch').setIcon('pencil').onClick(edit));
          menu.addItem(item => item.setTitle('Remove from note').setIcon('unlink').onClick(unlink));
          menu.addItem(item => item.setTitle('Remove from note and delete file').setIcon('trash').onClick(remove));
          menu.showAtMouseEvent(event);
        };
        box.addEventListener('contextmenu', contextMenu);
        ctx.addChild(new class extends MarkdownRenderChild {
          onunload(): void { replay?.destroy(); replay = null; box.removeEventListener('contextmenu', contextMenu); }
        }(box));
        const show = (drawing: Drawing): void => {
          replay?.destroy(); replay = null; box.empty();
          if (!drawing.shapes.length) {
            box.createEl('p', { text: 'This InkML sketch is empty. Edit it, remove its block from this note, or remove both the block and the file.', cls: 'inkcommons-warning' });
          } else {
            const svg = surface(drawing); render(svg, drawing); box.appendChild(svg);
            const replayHost = box.createDiv('inkcommons-replay');
            replay = new ReplayControls(replayHost, drawing, current => render(svg, current));
          }
          box.appendChild(createSketchActions(edit, unlink, remove));
        };
        const removeSketch = async (deleteFile: boolean): Promise<void> => {
          if (deleteFile && !window.confirm('Remove this block and delete the InkML file? Other notes may also refer to the file.')) return;
          try {
            const current = await this.app.vault.read(file);
            if (current !== xml) throw new Error('The sketch changed. Reopen the note before removing it.');
            const section = ctx.getSectionInfo(el);
            const note = this.app.vault.getAbstractFileByPath(ctx.sourcePath);
            if (!section || !(note instanceof TFile)) throw new Error('Cannot locate this block in the note. Reopen it and try again.');
            await this.app.vault.process(note, text => removeSketchBlock(text, section.lineStart, section.lineEnd, path));
            if (deleteFile) {
              if (await this.app.vault.read(file) !== current) throw new Error('The block was removed, but the file changed and was not deleted.');
              try { await this.app.fileManager.trashFile(file); }
              catch { throw new Error('The block was removed, but the file could not be deleted.'); }
            }
            new Notice(deleteFile ? 'Sketch block removed and file deleted.' : 'Sketch block removed; the file was kept.');
          } catch (error) { new Notice(`InkCommons: ${error instanceof Error ? error.message : String(error)}`, 10000); }
        };
        show(parseOwned(xml));
      } catch (error) { box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`); }
    });
  }
  private createSketch(editor: Editor, view: MarkdownView): void {
    const note = view.file;
    if (!note) { new Notice('Open a note first.'); return; }
    const drawing = emptyDrawing(1200, 800); drawing.showGrid = false;
    new SketchModal(this.app, drawing, async data => {
      if (view.file !== note || view.editor !== editor) throw new Error('The active note changed. Return to the original note before saving.');
      const name = `InkCommons ${new Date().toISOString().replace(/[:.]/g, '-')}.inkml`;
      const path = await this.sketchPath(name, note.path);
      const file = await this.app.vault.create(path, serialize(data));
      if (view.file !== note || view.editor !== editor) { new Notice(`Sketch saved at ${file.path}, but the note changed before it could be linked.`, 10000); return; }
      editor.replaceSelection(`\n\`\`\`inkcommons\n${file.path}\n\`\`\`\n`);
    }).open();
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
      }).open();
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
    const stem = name.slice(0, -6);
    for (let i = 0; i < 10000; i++) {
      const candidate = `${folder ? `${folder}/` : ''}${stem}${i ? ` ${i}` : ''}.inkml`;
      if (!this.app.vault.getAbstractFileByPath(candidate)) return candidate;
    }
    throw new Error('Could not find an available sketch filename.');
  }
}

class InkSettingsTab extends PluginSettingTab {
  constructor(app: App, private plugin: InkCommonsPlugin) { super(app, plugin); }
  display(): void {
    const { containerEl } = this; containerEl.empty();
    new Setting(containerEl).setName('Sketch storage').setDesc('Choose where new InkML files are saved. Existing sketches stay where they are.').addDropdown(dropdown => dropdown
      .addOption('obsidian', 'Obsidian attachment location')
      .addOption('fixed', 'Specific vault folder')
      .addOption('relative', 'Folder relative to the note')
      .setValue(this.plugin.settings.folderMode)
      .onChange(async value => { this.plugin.settings.folderMode = value as FolderMode; await this.plugin.saveData(this.plugin.settings); this.display(); }));
    if (this.plugin.settings.folderMode !== 'obsidian') {
      const fixed = this.plugin.settings.folderMode === 'fixed';
      new Setting(containerEl).setName(fixed ? 'Vault folder' : 'Relative folder')
        .setDesc(fixed ? 'Path from the vault root. Leave empty for the vault root.' : 'Subfolder of the note’s folder. Leave empty to store beside the note.')
        .addText(text => text.setPlaceholder('InkCommons').setValue(fixed ? this.plugin.settings.fixedFolder : this.plugin.settings.relativeFolder)
          .onChange(async value => { if (fixed) this.plugin.settings.fixedFolder = value; else this.plugin.settings.relativeFolder = value; await this.plugin.saveData(this.plugin.settings); }));
    }
  }
}

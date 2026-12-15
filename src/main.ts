import { App, Editor, MarkdownView, Modal, Notice, Plugin, TFile } from 'obsidian';
import { emptyDrawing, newId, type Drawing, type FreeShape } from '@inkcommons/core';
import { parseOwned, serialize } from './sketch';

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
  async onload(): Promise<void> {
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
        let xml = await this.app.vault.read(file); const drawing = parseOwned(xml);
        const svg = surface(drawing); render(svg, drawing); box.appendChild(svg);
        const button = box.createEl('button', { text: 'Edit sketch' });
        button.onclick = () => { void this.editSketch(file, xml, (updated, sketch) => { xml = updated; render(svg, sketch); }); };
      } catch (error) { box.setText(`InkCommons: ${error instanceof Error ? error.message : String(error)}`); }
    });
  }
  private createSketch(editor: Editor, view: MarkdownView): void {
    const note = view.file;
    if (!note) { new Notice('Open a note first.'); return; }
    const drawing = emptyDrawing(1200, 800); drawing.showGrid = false;
    new SketchModal(this.app, drawing, async data => {
      if (!data.shapes.length) throw new Error('Draw at least one stroke before saving.');
      if (view.file !== note || view.editor !== editor) throw new Error('The active note changed. Return to the original note before saving.');
      const name = `InkCommons ${new Date().toISOString().replace(/[:.]/g, '-')}.inkml`;
      const path = await this.app.fileManager.getAvailablePathForAttachment(name, note.path);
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
        if (!data.shapes.length) throw new Error('A sketch must contain at least one stroke.');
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
}

import { Modal, type App } from 'obsidian';
import { layoutLine, scoreTerms, unionBox, type Box, type DebugLineLayout, type InkPiece } from './debug-layout';
import type { InkStroke } from './lines';
import type { LineDebug, RecognitionSettings } from './recognise';

/** Letter colours cycle through the theme's named colours (styles.base.css). */
const COLOURS = 8;
const SVG = 'http://www.w3.org/2000/svg';
const outputNames = { auto: 'Automatic', text: 'Text', number: 'Number', alphanumeric: 'Alphanumeric', 'inline-math': 'Inline maths' } as const;
const markNames = { strokes: 'Move after their letter', off: 'Keep the writing order', split: 'Split connected letters' } as const;

const fixed = (value: number, digits = 2): string => Number.isFinite(value) ? value.toFixed(digits) : '–';
const quote = (text: string): string => `“${text}”`;
const colour = (letter: number): string => `inkcommons-debug-c${((letter % COLOURS) + COLOURS) % COLOURS}`;

/**
 * Shows how the recogniser read a sketch: a box per line and per letter over the ink, delayed
 * marks with an arrow to their letter, then per line the network frames and the candidates with
 * their score terms. Hovering or focusing a letter or a frame highlights its ink.
 */
export class RecognitionDebugModal extends Modal {
  private sketch: SVGSVGElement | null = null;
  private highlight: SVGGElement | null = null;
  private unit = 1;

  constructor(app: App, private strokes: readonly InkStroke[], private lines: readonly LineDebug[], private settings: RecognitionSettings) { super(app); }

  onOpen(): void {
    this.modalEl.addClass('inkcommons-debug-modal');
    this.titleEl.setText('Recognition debug');
    const layouts = this.lines.map((line, i) => layoutLine(line, this.strokes, i + 1));
    this.summary();
    this.drawSketch(layouts);
    layouts.forEach((layout, i) => this.lineSection(layout, this.lines[i]));
  }

  onClose(): void { this.contentEl.empty(); this.sketch = null; this.highlight = null; }

  private summary(): void {
    const debug = this.lines.find(line => line.debug)?.debug ?? null;
    const list = this.contentEl.createEl('dl', { cls: 'inkcommons-debug-facts' });
    const fact = (name: string, value: string): void => { list.createEl('dt', { text: name }); list.createEl('dd', { text: value }); };
    if (debug) fact('Model', `${debug.model.id} ${debug.model.version}`);
    fact('Language', this.settings.language === 'fr' ? 'French' : 'English');
    fact('Output', outputNames[this.settings.outputType]);
    fact('Delayed marks', markNames[this.settings.markOrder]);
    if (debug) {
      const { request } = debug;
      const decoder = request.decoder === 'beam' ? `Beam of ${request.beamWidth}` : 'Greedy';
      fact('Decoder', request.lm ? `${decoder}, language model order ${request.lmOrder ?? 'all'}, weight ${fixed(request.lmWeight)}` : `${decoder}, no language model`);
      fact('Bonuses', `Word ${fixed(request.wordBonus)}, letter ${fixed(request.charBonus)}`);
    }
    const total = this.lines.reduce((sum, line) => sum + (line.debug?.timings.total ?? 0), 0);
    fact('Time', `${this.lines.length} ${this.lines.length === 1 ? 'line' : 'lines'} in ${fixed(total, 1)} ms`);
    this.contentEl.createEl('p', { cls: 'setting-item-description', text: 'Dashed boxes are lines, coloured boxes letters of the best reading. A dashed outline with an arrow marks an accent, dot or bar written late and read with the letter it points to. Point at a letter or a frame to highlight its ink.' });
  }

  private drawSketch(layouts: readonly DebugLineLayout[]): void {
    const bounds = unionBox(layouts.map(layout => layout.box));
    if (!bounds) return;
    const width = Math.max(1, bounds.right - bounds.left), height = Math.max(1, bounds.bottom - bounds.top);
    this.unit = Math.max(width, height) / 60;
    const pad = this.unit * 2.5;
    const frame = this.contentEl.createDiv('inkcommons-debug-sketch');
    const svg = this.svg(frame, 'svg', {
      viewBox: `${bounds.left - pad} ${bounds.top - pad * 1.6} ${width + pad * 2} ${height + pad * 2.6}`,
      role: 'img', 'aria-label': `Sketch with ${layouts.length} ${layouts.length === 1 ? 'line' : 'lines'}: ${layouts.map(layout => quote(layout.text)).join(', ')}`,
    });
    this.sketch = svg;
    const font = String(this.unit * 1.6);
    for (const stroke of this.strokes) {
      if (stroke.length) this.svg(svg, 'polyline', { class: 'inkcommons-debug-ink', points: stroke.map(({ x, y }) => `${x},${y}`).join(' ') });
    }
    for (const layout of layouts) {
      if (layout.box) {
        const box = this.grow(layout.box, this.unit * 0.8);
        this.rect(svg, box, 'inkcommons-debug-line');
        this.svg(svg, 'text', { class: 'inkcommons-debug-label', x: String(box.left), y: String(box.top - this.unit * 0.4), 'font-size': font }).textContent = `Line ${layout.number}`;
      }
      layout.letters.forEach((letter, i) => {
        if (!letter.box) return;
        const rect = this.rect(svg, this.grow(letter.box, this.unit * 0.25), `inkcommons-debug-letter ${colour(i)}`);
        rect.dataset.line = String(layout.number); rect.dataset.letter = String(i);
        this.svg(rect, 'title', {}).textContent = letter.char;
        this.svg(svg, 'text', { class: `inkcommons-debug-char ${colour(i)}`, x: String(letter.box.left), y: String(letter.box.bottom + this.unit * 1.9), 'font-size': font }).textContent = letter.char;
      });
      for (const mark of layout.marks) {
        const host = layout.letters[mark.letter]?.box ?? null;
        const cls = mark.letter >= 0 ? colour(mark.letter) : '';
        this.rect(svg, this.grow(mark.box, this.unit * 0.4), `inkcommons-debug-mark ${cls}`);
        if (host) this.arrow(svg, mark.box, host, cls);
      }
    }
    this.highlight = this.svg(svg, 'g', { class: 'inkcommons-debug-highlight' });
  }

  private lineSection(layout: DebugLineLayout, line: LineDebug): void {
    const section = this.contentEl.createDiv('inkcommons-debug-line-section');
    section.createEl('h3', { text: `Line ${layout.number}: ${layout.text ? quote(layout.text) : 'nothing read'}` });
    const debug = line.debug;
    if (!debug) { section.createEl('p', { text: 'The recogniser returned no debug output for this line.' }); return; }

    if (layout.letters.length) {
      const chips = section.createDiv('inkcommons-debug-chips');
      layout.letters.forEach((letter, i) => {
        const chip = chips.createEl('button', { cls: `inkcommons-debug-chip ${colour(i)}`, text: letter.char === ' ' ? '␣' : letter.char, attr: { 'aria-label': `Letter ${i + 1}: ${letter.char === ' ' ? 'space' : letter.char}` } });
        const on = (): void => this.showLetter(layout.number, i);
        chip.addEventListener('pointerenter', on); chip.addEventListener('focus', on);
        chip.addEventListener('pointerleave', () => this.clear()); chip.addEventListener('blur', () => this.clear());
      });
    }
    const marks = layout.marks.map(mark => mark.letter >= 0
      ? `Stroke ${mark.stroke + 1} was written late and is read with ${quote(layout.letters[mark.letter].char)}.`
      : `Stroke ${mark.stroke + 1} was written late.`);
    section.createEl('p', { cls: 'setting-item-description', text: marks.length ? marks.join(' ') : 'No accent, dot or bar was moved.' });

    if (layout.frames.length) this.strip(section, layout);
    this.candidates(section, line);
    const { timings } = debug;
    section.createEl('p', { cls: 'setting-item-description', text: `${layout.frames.length} frames. Network ${fixed(timings.encode, 1)} ms, search ${fixed(timings.decode, 1)} ms, total ${fixed(timings.total, 1)} ms.` });
  }

  /** One column per frame, in writing order: bar for the best character, grey band for blank. */
  private strip(section: HTMLElement, layout: DebugLineLayout): void {
    const height = 48, step = 6;
    const holder = section.createDiv('inkcommons-debug-strip');
    const svg = this.svg(holder, 'svg', { width: String(layout.frames.length * step), height: String(height), viewBox: `0 0 ${layout.frames.length * step} ${height}`, 'aria-hidden': 'true' });
    const cursor = this.svg(svg, 'rect', { class: 'inkcommons-debug-cursor', x: '0', y: '0', width: String(step), height: String(height) });
    cursor.addClass('is-off');
    layout.frames.forEach((frame, f) => {
      const top = frame.top[0]?.probability ?? 0;
      this.svg(svg, 'rect', { class: 'inkcommons-debug-blank', x: String(f * step), y: '0', width: String(step - 1), height: String(frame.blank * height) });
      this.svg(svg, 'rect', { class: `inkcommons-debug-bar ${frame.letter >= 0 ? colour(frame.letter) : 'is-blank'}`, x: String(f * step), y: String(height - top * height), width: String(step - 1), height: String(top * height) });
    });
    const controls = section.createDiv('inkcommons-debug-frame');
    const slider = controls.createEl('input', { type: 'range', attr: { min: '1', max: String(layout.frames.length), value: '1', 'aria-label': `Frame of line ${layout.number}` } });
    const readout = section.createEl('p', { cls: 'setting-item-description', text: 'One column per frame, in writing order. Bar: probability of the best character. Grey band: probability of no character (blank). Point at a frame or use the slider to see its ink.', attr: { 'aria-live': 'polite' } });
    const select = (f: number): void => {
      const frame = layout.frames[f];
      cursor.setAttribute('x', String(f * step)); cursor.removeClass('is-off');
      slider.value = String(f + 1);
      const best = frame.top.slice(0, 3).map(({ char, probability }) => `${quote(char)} ${fixed(probability)}`).join(', ');
      const ink = frame.ink ? `, stroke ${frame.ink.stroke + 1}, points ${frame.ink.start + 1}–${frame.ink.end}` : '';
      readout.setText(`Frame ${f + 1} of ${layout.frames.length}: blank ${fixed(frame.blank)}; best ${best || 'none'}${ink}.`);
      this.clear();
      if (frame.ink) this.trace(frame.ink);
    };
    svg.addEventListener('pointermove', event => {
      const rect = svg.getBoundingClientRect();
      const f = Math.floor((event.clientX - rect.left) / Math.max(1, rect.width) * layout.frames.length);
      if (f >= 0 && f < layout.frames.length) select(f);
    });
    svg.addEventListener('pointerleave', () => { cursor.addClass('is-off'); this.clear(); });
    slider.addEventListener('input', () => select(Number(slider.value) - 1));
  }

  private candidates(section: HTMLElement, line: LineDebug): void {
    const rows = line.debug?.candidates ?? [];
    if (!rows.length) { section.createEl('p', { text: 'No candidate.' }); return; }
    const holder = section.createDiv('inkcommons-debug-table');
    const table = holder.createEl('table');
    const head = table.createEl('thead').createEl('tr');
    for (const name of ['Candidate', 'Score', 'Total', 'Optical', 'Language model', 'Word bonus', 'Letter bonus', 'Other']) head.createEl('th', { text: name, attr: { scope: 'col' } });
    const body = table.createEl('tbody');
    for (const candidate of rows) {
      const row = body.createEl('tr');
      row.createEl('th', { text: candidate.text ? quote(candidate.text) : '(empty)', attr: { scope: 'row' } });
      const terms = scoreTerms(candidate);
      for (const value of [fixed(candidate.score, 3), fixed(terms.total), fixed(terms.optical), fixed(terms.lm), fixed(terms.wordBonus), fixed(terms.charBonus), fixed(terms.other)]) row.createEl('td', { text: value });
    }
    section.createEl('p', { cls: 'setting-item-description', text: 'Score is the share of probability among these candidates. Total, in natural log units, is the optical term plus the language terms. Other adds the numeric and unknown word terms.' });
  }

  private showLetter(line: number, letter: number): void {
    this.clear();
    this.sketch?.querySelectorAll(`rect[data-line="${line}"][data-letter="${letter}"]`).forEach(rect => rect.addClass('is-active'));
  }

  private clear(): void {
    this.highlight?.empty();
    this.sketch?.querySelectorAll('.is-active').forEach(rect => rect.removeClass('is-active'));
  }

  /** Draws the points of a frame over the ink. */
  private trace({ stroke, start, end }: InkPiece): void {
    const points = (this.strokes[stroke] ?? []).slice(Math.max(0, start), Math.max(start + 1, end));
    if (!this.highlight || !points.length) return;
    if (points.length === 1) this.svg(this.highlight, 'circle', { cx: String(points[0].x), cy: String(points[0].y), r: String(this.unit * 0.5) });
    else this.svg(this.highlight, 'polyline', { points: points.map(({ x, y }) => `${x},${y}`).join(' ') });
  }

  private arrow(svg: SVGElement, from: Box, to: Box, cls: string): void {
    const x0 = (from.left + from.right) / 2, y0 = from.bottom + this.unit * 0.4;
    const x1 = (to.left + to.right) / 2, y1 = to.top - this.unit * 0.25;
    const angle = Math.atan2(y1 - y0, x1 - x0), size = this.unit * 0.9;
    const head = [angle - 0.45, angle + 0.45].map(a => `${x1 - size * Math.cos(a)},${y1 - size * Math.sin(a)}`);
    this.svg(svg, 'path', { class: `inkcommons-debug-arrow ${cls}`, d: `M${x0},${y0} L${x1},${y1} M${head[0]} L${x1},${y1} L${head[1]}` });
  }

  private grow(box: Box, by: number): Box {
    return { left: box.left - by, top: box.top - by, right: box.right + by, bottom: box.bottom + by };
  }

  private rect(parent: SVGElement, box: Box, cls: string): SVGRectElement {
    return this.svg(parent, 'rect', { class: cls, x: String(box.left), y: String(box.top), width: String(box.right - box.left), height: String(box.bottom - box.top) });
  }

  private svg<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
    const el = parent.ownerDocument.createElementNS(SVG, tag);
    for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, value);
    parent.appendChild(el);
    return el;
  }
}

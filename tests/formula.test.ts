// @vitest-environment jsdom
// Formula reading in Obsidian with synthetic ink and synthetic reader files: straight segments, a
// fake maths runtime and an in-memory file store. The network is disabled: the only download goes
// through the store's `download`, after consent, and serves synthetic bytes.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { MATH_PREVIEW_M8_17B, canonicalLatex, formulaArtifacts, type FormulaArtifact, type FormulaModel, type FormulaSession } from '@inkcommons/plugin';
import type { MathRelation, MathResult } from '@inkcommons/core';

vi.mock('obsidian', () => {
  class Modal {
    /** The document the next modal opens in: the main window or a popout window. */
    static document: Document = document;
    static open: Modal[] = [];
    containerEl: HTMLElement; modalEl: HTMLElement; titleEl: HTMLElement; contentEl: HTMLElement;
    constructor(public app: unknown) {
      const doc = Modal.document;
      this.containerEl = doc.createElement('div'); this.modalEl = doc.createElement('div');
      this.titleEl = doc.createElement('h2'); this.contentEl = doc.createElement('div');
      this.modalEl.append(this.titleEl, this.contentEl); this.containerEl.append(this.modalEl);
    }
    open() { Modal.document.body.append(this.containerEl); Modal.open.push(this); (this as any).onOpen(); }
    close() { if (!Modal.open.includes(this)) return; Modal.open.splice(Modal.open.indexOf(this), 1); (this as any).onClose(); this.containerEl.remove(); }
  }
  class TFile { constructor(public path: string) {} }
  class MarkdownView { file: TFile | null = null; containerEl!: HTMLElement; editor: unknown; }
  return { Modal, MarkdownView, TFile };
});

const { FormulaReading } = await import('../src/formula/reading');
const { FormulaDownloadModal, FormulaModal, FormulaSelectModal } = await import('../src/formula/modal');
const { mathJaxRenderer } = await import('../src/formula/render');
const { blockAnchor, formulaInsertion, insertFormula, latexProblem, linkAnchor } = await import('../src/formula/insert');
const { ObsidianFormulaNotes } = await import('../src/formula/notes');
const { Modal } = await import('obsidian') as unknown as { Modal: { document: Document; open: { close(): void; contentEl: HTMLElement; ready?: Promise<unknown> }[] } };

beforeAll(() => {
  const proto = HTMLElement.prototype as any;
  proto.createDiv = function(cls?: string) { const el = this.ownerDocument.createElement('div'); if (cls) el.className = cls; this.appendChild(el); return el; };
  proto.createEl = function(tag: string, options: any = {}) {
    const el = this.ownerDocument.createElement(tag); if (options.text) el.textContent = options.text; if (options.cls) el.className = options.cls; if (options.href) el.setAttribute('href', options.href);
    for (const [name, value] of Object.entries(options.attr ?? {})) el.setAttribute(name, String(value));
    this.appendChild(el); return el;
  };
  proto.empty = function() { this.replaceChildren(); };
  proto.setText = function(text: string) { this.textContent = text; };
  proto.addClass = function(cls: string) { this.classList.add(cls); };
});

// Synthetic ink: straight segments with distinctive coordinates.
const segment = (x: number, y: number, t: number) => [0, 1, 2].map(i => `${(x + 4.5 * i).toFixed(3)} ${(y + 4.5 * i).toFixed(3)} ${t + i * 10}`).join(', ');
const inkml = (strokes: number) => `<ink xmlns="http://www.w3.org/2003/InkML"><traceFormat><channel name="X" type="decimal"/><channel name="Y" type="decimal"/><channel name="T" type="integer"/></traceFormat>${
  Array.from({ length: strokes }, (_, i) => `<trace>${segment(101.125 + 20 * i, 7.375 + 10 * (i % 2), 100 * i)}</trace>`).join('')}</ink>`;

type Spec = { labels: string[]; relations: [number, number, MathRelation['relation']][]; alternatives?: Record<number, string[]>; unassigned?: number[] };
const relations = (spec: Spec) => spec.relations.map(([parent, child, relation]) => ({ parent, child, relation }));
/** One symbol per stroke unless `unassigned` lists strokes that no symbol explains. */
function result(specs: Spec[], vocabulary = 'inkcommons-math/1'): MathResult {
  return {
    kind: 'math', version: 1, vocabulary, partial: false, model: { ...MATH_PREVIEW_M8_17B.model },
    candidates: specs.map((spec, c) => {
      const strokes = spec.labels.map((_, i) => i).concat(spec.unassigned ?? []);
      return {
        score: 0.9 - c * 0.1,
        symbols: spec.labels.map((label, i) => ({ label, score: 0.8, ink: [{ stroke: strokes[i], start: 0, end: 3 }], alternatives: (spec.alternatives?.[i] ?? []).map((l, k) => ({ label: l, score: 0.1 - k * 0.01 })) })),
        relations: relations(spec), latex: canonicalLatex(spec.labels, relations(spec))!, mathml: '<math xmlns="http://www.w3.org/1998/Math/MathML"><mi>x</mi></math>',
        unassigned: (spec.unassigned ?? []).map(stroke => ({ stroke, start: 0, end: 3 })),
      };
    }),
  };
}
const fraction: Spec = { labels: ['-', 'a', 'b'], relations: [[0, 1, 'Above'], [0, 2, 'Below']], alternatives: { 1: ['\\alpha', 'o'], 2: ['6', 'h'] } };
const fractionOther: Spec = { labels: ['-', 'a', '6'], relations: [[0, 1, 'Above'], [0, 2, 'Below']] };
// \prod_{i=1}^{n} i
const product: Spec = { labels: ['\\prod', 'i', '=', '1', 'n', 'i'], relations: [[0, 1, 'Below'], [1, 2, 'Right'], [2, 3, 'Right'], [0, 4, 'Above'], [0, 5, 'Right']] };
// Read by stroke count, as the recogniser would read each synthetic drawing.
const readings: Record<number, () => unknown> = {
  3: () => result([fraction, fractionOther]),
  4: () => result([{ ...fraction, unassigned: [3] }]),
  6: () => result([product]),
  // A symbol outside the model's vocabulary, and a reading in a later vocabulary.
  7: () => result([{ labels: Array(7).fill('x').map((x, i) => i === 3 ? '\\heartsuit' : x), relations: [0, 1, 2, 3, 4, 5].map(i => [i, i + 1, 'Right'] as [number, number, 'Right']) }]),
  8: () => ({ ...result([{ labels: Array(8).fill('x'), relations: [0, 1, 2, 3, 4, 5, 6].map(i => [i, i + 1, 'Right'] as [number, number, 'Right']) }]), vocabulary: 'inkcommons-math/3' }),
  // A symbol the renderer cannot display.
  2: () => result([{ labels: ['\\Omega', 'x'], relations: [[0, 1, 'Right']] }]),
};

// Synthetic reader files with their own digests in place of the pinned ones.
const bytesOf = (name: string) => new TextEncoder().encode(`synthetic ${name}`);
const synthetic = (name: FormulaArtifact['name']): FormulaArtifact => {
  const b = bytesOf(name);
  return { name, path: `${name}.bin`, url: `https://example.invalid/${name}.bin`, sha256: createHash('sha256').update(b).digest('hex'), bytes: b.byteLength };
};
const model: FormulaModel = {
  ...MATH_PREVIEW_M8_17B,
  module: synthetic('module'), pairs: synthetic('pairs'), pairsAlphabet: synthetic('pairsAlphabet'), context: synthetic('context'), contextAlphabet: synthetic('contextAlphabet'),
  prior: { artifact: synthetic('prior'), weight: 0.25 },
};

/** A fake of Obsidian's MathJax: renders in the main window and keeps its stylesheet there. */
function fakeMathJax(unknown: string[] = ['\\Omega']) {
  return {
    loadMathJax: vi.fn(async () => {}),
    renderMath: vi.fn((latex: string) => {
      const el = document.createElement('mjx-container');
      el.textContent = `rendered ${latex}`;
      const command = unknown.find(name => latex.includes(name));
      if (command) { const error = document.createElement('mjx-merror'); error.setAttribute('data-mjx-error', `Undefined control sequence ${command}`); el.append(error); }
      return el;
    }),
    finishRenderMath: vi.fn(async () => {
      let style = document.getElementById('MJX-CHTML-styles');
      if (!style) { style = document.createElement('style'); style.id = 'MJX-CHTML-styles'; document.head.append(style); }
      style.textContent = 'mjx-container { display: inline-block }';
    }),
  };
}

/** The note with two identical links to the sketch. */
const NOTE = 'Intro\n![[formula.inkml]]\nMiddle\n![[formula.inkml]]\nEnd';
const LINK = '![[formula.inkml]]';

/** A note open in an editor: every change, Undo included, gets a new revision. */
function fakeNotes(initial: string) {
  const state = { text: initial, revision: 0 };
  const listeners = new Set<() => void>();
  const history: string[] = [];
  const changed = () => { state.revision++; for (const listener of [...listeners]) listener(); };
  return {
    state,
    revision: vi.fn((_path: string) => state.revision),
    watch: vi.fn((_path: string, listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }),
    insert: vi.fn(async (_path: string, expected: string, at: number, text: string): Promise<'inserted' | 'conflict'> => {
      if (state.text !== expected) return 'conflict';
      history.push(state.text); state.text = state.text.slice(0, at) + text + state.text.slice(at); changed();
      return 'inserted';
    }),
    /** A change by the writer or another program. */
    edit(text: string) { history.push(state.text); state.text = text; changed(); },
    /** The editor's Undo. */
    undo() { state.text = history.pop()!; changed(); },
  };
}

function setup(options: { strokes?: number; confirm?: boolean; files?: Map<string, Uint8Array>; mathJax?: ReturnType<typeof fakeMathJax>; note?: string } = {}) {
  const files = options.files ?? new Map<string, Uint8Array>();
  const contents = new Map<string, string>([['ink/formula.inkml', inkml(options.strokes ?? 3)]]);
  const download = vi.fn(async (url: string) => bytesOf(url.slice(url.lastIndexOf('/') + 1).replace('.bin', '')).slice().buffer);
  const io = {
    exists: vi.fn(async (path: string) => files.has(path) || [...files.keys()].some(key => key.startsWith(`${path}/`))),
    read: vi.fn(async (path: string) => files.get(path)!.slice().buffer),
    write: vi.fn(async (path: string, data: ArrayBuffer) => { files.set(path, new Uint8Array(data)); }),
    mkdir: vi.fn(async () => {}),
    remove: vi.fn(async (path: string) => { files.delete(path); }),
    download,
  };
  const recognize = vi.fn(async (strokes: readonly unknown[]) => readings[strokes.length]());
  const runtime = vi.fn(async () => ({ recognize }));
  const notices: string[] = [];
  const confirm = vi.fn(async (_files: readonly FormulaArtifact[], _model: FormulaModel) => options.confirm ?? true);
  const mathJax = options.mathJax ?? fakeMathJax();
  const sessions: FormulaSession[] = [];
  const notes = fakeNotes(options.note ?? NOTE);
  const vault = { id: 'vault' };
  let reading!: InstanceType<typeof FormulaReading>;
  reading = new FormulaReading({
    io, folder: '.obsidian/plugins/inkcommons', vaultId: () => vault.id, noteExists: path => path === 'notes/note.md',
    renderFormula: mathJaxRenderer(mathJax), notes,
    confirmDownload: confirm, progress: () => {}, notice: text => notices.push(text),
    selectStrokes: select => new Promise(resolve => new FormulaSelectModal({} as never, select, resolve).open()),
    show: (session, view) => { sessions.push(session); const shown = new FormulaModal({} as never, session, reading.model, view); shown.open(); return shown; },
    model, runtime,
  });
  /** The `index`th link to the sketch in the note: located in the note's current text, as the metadata cache does. */
  const occurrence = (path = 'ink/formula.inkml', index = 0) => reading.occurrence('notes/note.md', async () => ({ id: path, path, content: contents.get(path)! }), async () => {
    let from = -1;
    for (let i = 0; i <= index; i++) from = notes.state.text.indexOf(LINK, from + 1);
    return linkAnchor('notes/note.md', notes.state.text, from, from + LINK.length, LINK);
  });
  return { reading, io, files, contents, download, recognize, runtime, notices, confirm, mathJax, sessions, occurrence, notes, vault };
}
const modal = () => Modal.open.at(-1)!;
const within = () => modal().contentEl;
const buttons = (group: string) => [...within().querySelectorAll<HTMLButtonElement>(`.inkcommons-formula-${group} button`)];
const traces = (cls: string) => [...within().querySelectorAll(`polyline.inkcommons-formula-${cls}`)].map(p => Number(p.getAttribute('data-trace')));

beforeEach(() => {
  // No network: any request outside the store's download fails the test.
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('Network disabled in tests.'); }));
  vi.stubGlobal('XMLHttpRequest', vi.fn(() => { throw new Error('Network disabled in tests.'); }));
});
afterEach(() => {
  // A first close cancels an open LaTeX editor, the second closes the reading.
  for (const open of [...Modal.open]) { open.close(); open.close(); }
  Modal.document = document;
  document.body.className = '';
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('reader files', () => {
  it('stay off by default and ask before any download; nothing is read when the writer declines', async () => {
    const { DEFAULT_SETTINGS } = await import('../src/storage');
    expect(DEFAULT_SETTINGS.formulaReading).toBe(false);
    expect(MATH_PREVIEW_M8_17B.experimental).toBe(true);
    const f = setup({ confirm: false });
    expect(await f.reading.read(f.occurrence())).toEqual({ status: 'declined' });
    expect(f.confirm).toHaveBeenCalledWith(formulaArtifacts(model), model);
    expect(f.download).not.toHaveBeenCalled();
    expect(f.runtime).not.toHaveBeenCalled();
    expect(Modal.open).toHaveLength(0);
  });
  it('lists every file, its size and source before downloading', () => {
    const complete = vi.fn();
    new FormulaDownloadModal({} as never, formulaArtifacts(MATH_PREVIEW_M8_17B), MATH_PREVIEW_M8_17B, complete).open();
    const text = within().textContent!;
    expect(text).toContain('1.7 MB'); expect(text).toContain('inkcommons.github.io and huggingface.co');
    for (const file of formulaArtifacts(MATH_PREVIEW_M8_17B)) expect(text).toContain(file.path);
    expect(within().querySelector('a')!.getAttribute('href')).toBe(MATH_PREVIEW_M8_17B.card);
    [...within().querySelectorAll('button')].find(b => b.textContent === 'Cancel')!.click();
    expect(complete).toHaveBeenCalledWith(false);
  });
  it('downloads once after consent, checks every digest and then works offline', async () => {
    const f = setup();
    expect((await f.reading.read(f.occurrence())).status).toBe('ready');
    expect(f.download.mock.calls.map(c => c[0])).toEqual(formulaArtifacts(model).map(a => a.url));
    expect([...f.files.keys()].sort()).toEqual(formulaArtifacts(model).map(a => `.obsidian/plugins/inkcommons/formula/${model.id}/${a.path}`).sort());
    modal().close();
    f.download.mockImplementation(async () => { throw new Error('offline'); });
    expect((await f.reading.read(f.occurrence())).status).toBe('ready');
    expect(f.download).toHaveBeenCalledTimes(formulaArtifacts(model).length);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('never saves a downloaded file that does not match its pin', async () => {
    const f = setup();
    f.download.mockImplementation(async () => new TextEncoder().encode('other bytes').slice().buffer);
    expect((await f.reading.read(f.occurrence())).status).toBe('failed');
    expect(f.files.size).toBe(0);
    expect(f.notices.at(-1)).toContain('does not match its pinned size and SHA-256 digest');
    expect(f.runtime).not.toHaveBeenCalled();
  });
  it('drops a stored file that was changed and asks again', async () => {
    const f = setup();
    await f.reading.read(f.occurrence()); modal().close();
    f.files.set(`.obsidian/plugins/inkcommons/formula/${model.id}/context.bin`, new TextEncoder().encode('changed'));
    const fresh = setup({ files: f.files, confirm: false });
    expect(await fresh.reading.read(fresh.occurrence())).toEqual({ status: 'declined' });
    expect(fresh.confirm.mock.calls[0][0]).toEqual([model.context]);
  });
});

describe.each([
  { name: 'desktop', mobile: false },
  { name: 'mobile', mobile: true },
])('preview on $name', ({ mobile }) => {
  /** Activates a control by touch on mobile and from the keyboard on desktop. */
  const press = (button: HTMLButtonElement) => {
    expect(button.tagName).toBe('BUTTON');
    if (mobile) {
      for (const type of ['pointerdown', 'pointerup']) button.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType: 'touch' }));
    } else {
      button.focus();
      expect(button.ownerDocument.activeElement).toBe(button);
    }
    button.click();
  };
  beforeEach(() => { if (mobile) document.body.classList.add('is-mobile'); });

  it('renders a fraction with MathJax beside the handwriting and links each symbol to its strokes', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    expect(within().querySelectorAll('polyline.inkcommons-formula-stroke')).toHaveLength(3);
    const rendering = within().querySelector('.inkcommons-formula-rendering mjx-container')!;
    expect(rendering.textContent).toBe('rendered \\frac { a } { b }');
    expect(rendering.getAttribute('aria-label')).toBe('\\frac { a } { b }');
    expect(f.mathJax.renderMath).toHaveBeenCalledWith('\\frac { a } { b }', true);
    expect(buttons('symbols').map(b => b.textContent)).toEqual(['-', 'a', 'b']);
    press(buttons('symbols')[2]);
    expect(traces('highlight')).toEqual([2]);
    expect(buttons('symbols')[2].getAttribute('aria-pressed')).toBe('true');
    // The ink stays visible: the region's strokes are all still drawn.
    expect(within().querySelectorAll('polyline.inkcommons-formula-stroke')).toHaveLength(3);
  });

  it('marks the symbol of a hovered or focused stroke; the MathJax rendering is not linked', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    const ink = within().querySelector<SVGSVGElement>('.inkcommons-formula-ink')!;
    if (mobile) {
      // A tap on a stroke focuses its symbol.
      within().querySelector('polyline.inkcommons-formula-target[data-symbol="1"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(traces('highlight')).toEqual([1]);
      expect(buttons('symbols')[1].getAttribute('aria-pressed')).toBe('true');
    } else {
      within().querySelector('polyline.inkcommons-formula-target[data-symbol="1"]')!.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }));
      expect(traces('hover')).toEqual([1]);
      expect(buttons('symbols').map(b => b.classList.contains('is-linked'))).toEqual([false, true, false]);
      ink.dispatchEvent(new MouseEvent('pointerleave'));
      expect(traces('hover')).toEqual([]);
      // From the keyboard: the arrow keys move between strokes and Enter focuses the symbol.
      ink.focus();
      ink.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      ink.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      expect(within().querySelector('.inkcommons-formula .inkcommons-formula-hint')!.textContent).toBe('Stroke 2 of 3: a');
      expect(traces('cursor')).toEqual([1]);
      ink.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(traces('highlight')).toEqual([1]);
    }
    // MathJax keeps no symbol attributes: nothing in the rendering is marked.
    expect(within().querySelectorAll('.inkcommons-formula-rendering [data-symbol]')).toHaveLength(0);
  });

  it('offers alternatives for one symbol, refreshes after a correction and undoes it', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    press(buttons('symbols')[2]);
    expect(buttons('alternatives').map(b => b.textContent)).toEqual(['6', 'h']);
    press(buttons('alternatives')[0]);
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-rendering')!.textContent).toBe('rendered \\frac { a } { 6 }'));
    expect(f.sessions[0].reading()).toMatchObject({ latex: '\\frac { a } { 6 }', corrected: true });
    // The corrected symbol keeps its strokes.
    expect(traces('highlight')).toEqual([2]);
    press(within().querySelector<HTMLButtonElement>('button[aria-label="Undo correction"]')!);
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-rendering')!.textContent).toBe('rendered \\frac { a } { b }'));
    // Another reading of the same ink, chosen from the list.
    const select = within().querySelector('select')!;
    select.value = '1'; select.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-rendering')!.textContent).toBe('rendered \\frac { a } { 6 }'));
  });

  it('renders a bounded product', async () => {
    const f = setup({ strokes: 6 });
    await f.reading.read(f.occurrence());
    await modal().ready;
    expect(within().querySelector('.inkcommons-formula-rendering')!.textContent).toBe('rendered \\prod _ { i = 1 } ^ { n } i');
    press(buttons('symbols')[0]);
    expect(traces('highlight')).toEqual([0]);
  });

  it('keeps unassigned ink visible and dashed', async () => {
    const f = setup({ strokes: 4 });
    await f.reading.read(f.occurrence());
    await modal().ready;
    expect(within().querySelectorAll('polyline.inkcommons-formula-stroke')).toHaveLength(4);
    expect(traces('unassigned')).toEqual([3]);
  });

  it('shows readable LaTeX for a symbol MathJax cannot render', async () => {
    const f = setup({ strokes: 2 });
    await f.reading.read(f.occurrence());
    expect(await modal().ready).toEqual({ status: 'ready', rendered: 'latex' });
    expect(within().querySelector('.inkcommons-formula-rendering code')!.textContent).toBe('\\Omega x');
    expect(within().querySelector('mjx-container')).toBeNull();
  });

  it('reports vocabulary limits apart from rendering', async () => {
    const outside = setup({ strokes: 7 });
    expect((await outside.reading.read(outside.occurrence())).status).toBe('failed');
    expect(outside.notices.at(-1)).toContain('invalid result');
    const later = setup({ strokes: 8 });
    expect(await later.reading.read(later.occurrence())).toEqual({ status: 'unsupported', reason: 'vocabulary' });
    expect(later.notices.at(-1)).toBe('This formula uses a symbol set that the reader or InkCommons does not support. The drawing was left unchanged.');
    expect(Modal.open).toHaveLength(0);
    expect(later.mathJax.renderMath).not.toHaveBeenCalled();
  });
});

/** The open stroke selection, its strokes and its buttons. */
const selection = () => Modal.open.at(-1)?.contentEl.querySelector<HTMLElement>('.inkcommons-formula-select') ?? null;
const selectionButton = (text: string) => [...selection()!.querySelectorAll<HTMLButtonElement>('button')].find(b => b.textContent === text)!;
const selected = () => [...selection()!.querySelectorAll('polyline.inkcommons-formula-stroke.is-selected')].map(p => Number(p.getAttribute('data-trace')));
/** Synthetic ink with the second stroke moved by one unit. */
const moved = (strokes: number, trace: number) => {
  const xml = inkml(strokes), start = segment(101.125 + 20 * trace, 7.375 + 10 * (trace % 2), 100 * trace);
  return xml.replace(start, segment(102.125 + 20 * trace, 7.375 + 10 * (trace % 2), 100 * trace));
};

describe.each([
  { name: 'desktop', mobile: false },
  { name: 'mobile', mobile: true },
])('stroke selection on $name', ({ mobile }) => {
  const touch = (target: Element, types: string[]) => { for (const type of types) target.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, button: 0 }), { pointerType: mobile ? 'touch' : 'mouse' })); };
  /** Taps each stroke on mobile; moves to it with the arrow keys and selects it with Space on desktop. */
  const choose = (strokes: number[]) => {
    const ink = selection()!.querySelector<SVGSVGElement>('.inkcommons-formula-ink')!;
    if (mobile) for (const trace of strokes) touch(selection()!.querySelector(`polyline.inkcommons-formula-target[data-trace="${trace}"]`)!, ['pointerdown', 'pointerup']);
    else {
      ink.focus();
      ink.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      for (let trace = 0; trace <= Math.max(...strokes); trace++) {
        if (trace) ink.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
        if (strokes.includes(trace)) ink.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
      }
    }
    expect(selected()).toEqual(strokes);
  };
  /** Read formula in the selection: a tap on mobile, Enter on the drawing on desktop. */
  const confirm = () => {
    if (mobile) { const read = selectionButton('Read formula'); touch(read, ['pointerdown', 'pointerup']); read.click(); }
    else selection()!.querySelector('.inkcommons-formula-ink')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  };
  const cancel = () => {
    if (mobile) { const button = selectionButton('Cancel'); touch(button, ['pointerdown', 'pointerup']); button.click(); }
    else selection()!.querySelector('.inkcommons-formula-ink')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  };
  beforeEach(() => { if (mobile) document.body.classList.add('is-mobile'); });

  it('reads only the chosen strokes, and asks before downloading only once they are chosen', async () => {
    const f = setup({ strokes: 4 });
    const pending = f.reading.select(f.occurrence());
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    expect(modal()).toBeInstanceOf(FormulaSelectModal);
    expect(selection()!.querySelectorAll('polyline.inkcommons-formula-stroke')).toHaveLength(4);
    expect(f.confirm).not.toHaveBeenCalled();
    // One reading at a time, the selection included.
    expect(await f.reading.read(f.occurrence())).toEqual({ status: 'busy' });
    choose([0, 1, 2]);
    expect(selection()!.querySelector('.inkcommons-formula-status')!.textContent).toBe('3 strokes selected.');
    confirm();
    const result = await pending;
    expect(result.status).toBe('ready');
    expect(f.confirm).toHaveBeenCalledOnce();
    expect(f.recognize).toHaveBeenCalledOnce();
    expect(f.recognize.mock.calls[0][0]).toHaveLength(3);
    expect(f.sessions[0].strokes).toEqual([0, 1, 2]);
    // The selection closed and the reading opened with the chosen strokes only.
    expect(Modal.open).toHaveLength(1);
    await modal().ready;
    expect(traces('stroke')).toEqual([0, 1, 2]);
    expect(within().querySelector('.inkcommons-formula-rendering')!.textContent).toBe('rendered \\frac { a } { b }');
    expect(f.contents.get('ink/formula.inkml')).toBe(inkml(4));
    expect(f.notices).toEqual(['A formula is already being read.']);
  });

  it('reads nothing and downloads nothing when the writer cancels', async () => {
    const f = setup({ strokes: 4 });
    const pending = f.reading.select(f.occurrence());
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    choose([0, 1]);
    cancel();
    expect(await pending).toEqual({ status: 'cancelled' });
    expect(f.notices).toEqual(['Stroke selection cancelled. Nothing was read.']);
    // Closing the window cancels as well.
    const closed = f.reading.select(f.occurrence());
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    modal().close();
    expect(await closed).toEqual({ status: 'cancelled' });
    expect(f.notices).toHaveLength(2);
    expect(f.confirm).not.toHaveBeenCalled();
    expect(f.download).not.toHaveBeenCalled();
    expect(f.recognize).not.toHaveBeenCalled();
    expect(Modal.open).toHaveLength(0);
    expect(f.contents.get('ink/formula.inkml')).toBe(inkml(4));
  });

  it('refuses the chosen strokes once they changed, and offers them again', async () => {
    const f = setup({ strokes: 4 });
    const occurrence = f.occurrence();
    const pending = f.reading.select(occurrence);
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    choose([0, 1, 2]);
    // An ink edit, for instance from another window or a sync, moves a chosen stroke.
    f.contents.set('ink/formula.inkml', moved(4, 1));
    confirm();
    expect(await pending).toEqual({ status: 'stale', reason: 'selection' });
    expect(f.notices).toEqual(['The selected strokes changed after you chose them. Nothing was read. Select the strokes again.']);
    expect(f.recognize).not.toHaveBeenCalled();
    expect(Modal.open).toHaveLength(0);
    // Choosing again starts from the previous strokes and reads the drawing as it is now.
    const again = f.reading.select(occurrence);
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    expect(selected()).toEqual([0, 1, 2]);
    confirm();
    expect((await again).status).toBe('ready');
    expect(f.sessions[0].strokes).toEqual([0, 1, 2]);
  });

  it('reads the chosen strokes when only another stroke changed', async () => {
    const f = setup({ strokes: 4 });
    const pending = f.reading.select(f.occurrence());
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    choose([0, 1, 2]);
    f.contents.set('ink/formula.inkml', moved(4, 3));
    confirm();
    expect((await pending).status).toBe('ready');
    expect(f.sessions[0].strokes).toEqual([0, 1, 2]);
  });

  it('leaves whole-drawing reading unchanged', async () => {
    const f = setup({ strokes: 4 });
    const occurrence = f.occurrence();
    const chosen = f.reading.select(occurrence);
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    choose([0, 1, 2]);
    confirm();
    expect((await chosen).status).toBe('ready');
    modal().close();
    expect((await f.reading.read(occurrence)).status).toBe('ready');
    expect(f.sessions[1].strokes).toEqual([0, 1, 2, 3]);
    expect(f.recognize.mock.calls[1][0]).toHaveLength(4);
    await modal().ready;
    expect(traces('unassigned')).toEqual([3]);
  });

  it('closes the selection when the plugin unloads', async () => {
    const f = setup({ strokes: 4 });
    const pending = f.reading.select(f.occurrence());
    await vi.waitFor(() => expect(selection()).not.toBeNull());
    f.reading.dispose();
    expect((await pending).status).toBe('cancelled');
    expect(Modal.open).toHaveLength(0);
    expect(f.recognize).not.toHaveBeenCalled();
    expect(f.notices).toEqual([]);
  });
});

describe('sessions', () => {
  it('render in a popout window, with the MathJax stylesheet copied there', async () => {
    const popout = document.implementation.createHTMLDocument('popout');
    Modal.document = popout;
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    const rendering = popout.querySelector('.inkcommons-formula-rendering mjx-container')!;
    expect(rendering.ownerDocument).toBe(popout);
    expect(popout.getElementById('MJX-CHTML-styles')!.textContent).toContain('mjx-container');
    expect(document.querySelector('.inkcommons-formula')).toBeNull();
  });

  it('keep two identical occurrences apart and leave the drawing unchanged', async () => {
    const f = setup();
    const first = f.occurrence(), second = f.occurrence();
    await f.reading.read(first);
    const firstModal = modal();
    await f.reading.read(second);
    expect(Modal.open).toHaveLength(2);
    expect(f.sessions[0]).not.toBe(f.sessions[1]);
    expect(f.sessions[0].correct(2, '6').status).toBe('changed');
    expect(f.sessions[1].reading().latex).toBe('\\frac { a } { b }');
    firstModal.close();
    expect(f.sessions[0].closed).toBe(true);
    expect(f.sessions[1].closed).toBe(false);
    expect(f.contents.get('ink/formula.inkml')).toBe(inkml(3));
  });

  it('end when the preview closes, and reopen as read, with the model loaded once', async () => {
    const f = setup();
    const occurrence = f.occurrence();
    await f.reading.read(occurrence);
    f.sessions[0].correct(2, '6');
    modal().close();
    expect(f.sessions[0].closed).toBe(true);
    await f.reading.read(occurrence);
    await modal().ready;
    // Readings are not stored: the reopened preview shows the recogniser's reading again.
    expect(f.sessions[1].reading()).toMatchObject({ latex: '\\frac { a } { b }', corrected: false });
    expect(f.runtime).toHaveBeenCalledOnce();
    expect(f.recognize).toHaveBeenCalledTimes(2);
    expect(f.contents.get('ink/formula.inkml')).toBe(inkml(3));
  });

  it('open nothing when reading is cancelled by unloading, and close open previews', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    const opened = f.sessions[0];
    let release!: () => void;
    f.recognize.mockImplementationOnce(async () => { await new Promise<void>(resolve => { release = resolve; }); return readings[3](); });
    const pending = f.reading.read(f.occurrence());
    await vi.waitFor(() => expect(release).toBeTypeOf('function'));
    f.reading.dispose();
    release();
    expect((await pending).status).toBe('cancelled');
    expect(opened.closed).toBe(true);
    expect(Modal.open).toHaveLength(0);
  });

  it('refuse a drawing whose note is gone, and a second reading while one runs', async () => {
    const f = setup();
    const gone = f.reading.occurrence('notes/deleted.md', async () => ({ id: 'x', path: 'x', content: inkml(3) }));
    expect((await f.reading.read(gone)).status).toBe('conflict');
    const one = f.reading.read(f.occurrence());
    expect(await f.reading.read(f.occurrence())).toEqual({ status: 'busy' });
    expect((await one).status).toBe('ready');
  });
});

const editButton = () => within().querySelector<HTMLButtonElement>('.inkcommons-formula-edit button')!;
const field = () => Modal.open.at(-1)?.contentEl.querySelector<HTMLTextAreaElement>('.inkcommons-formula-field') ?? null;
const editorButton = (text: string) => [...within().querySelectorAll<HTMLButtonElement>('.inkcommons-formula-editor button')].find(b => b.textContent === text)!;
const editStatus = () => within().querySelector('.inkcommons-formula-edit-status')!.textContent;
const type = (latex: string) => { const f = field()!; f.value = latex; f.dispatchEvent(new Event('input', { bubbles: true })); };
const DRAWING = inkml(3);

describe.each([
  { name: 'desktop', mobile: false },
  { name: 'mobile', mobile: true },
])('Edit LaTeX on $name', ({ mobile }) => {
  /** Activates a control by touch on mobile and from the keyboard on desktop. */
  const press = (button: HTMLButtonElement) => {
    expect(button.disabled).toBe(false);
    if (mobile) for (const type of ['pointerdown', 'pointerup']) button.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true }), { pointerType: 'touch' }));
    else button.focus();
    button.click();
  };
  /** Accepts with the Insert button by touch, with Ctrl+Enter from the keyboard. */
  const accept = () => {
    if (mobile) press(editorButton('Insert'));
    else field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
  };
  const openEditor = async () => {
    press(editButton());
    await vi.waitFor(() => expect(field()).not.toBeNull());
    return field()!;
  };
  beforeEach(() => { if (mobile) document.body.classList.add('is-mobile'); });

  it('inserts the corrected reading after the occurrence it was read from, of two identical ones', async () => {
    const f = setup();
    await f.reading.read(f.occurrence('ink/formula.inkml', 1));
    await modal().ready;
    press(buttons('symbols')[2]); press(buttons('alternatives')[0]);
    const latex = await openEditor();
    expect(latex.value).toBe('\\frac { a } { 6 }');
    expect(latex.ownerDocument.activeElement).toBe(latex);
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-editor-preview mjx-container')!.textContent).toBe('rendered \\frac { a } { 6 }'));
    expect(within().querySelector('.inkcommons-formula-editor-hint')!.textContent).toContain('$$…$$');
    accept();
    await vi.waitFor(() => expect(f.notices).toContain('Equation inserted in the note.'));
    expect(f.notes.state.text).toBe('Intro\n![[formula.inkml]]\nMiddle\n![[formula.inkml]]\n\n$$\n\\frac { a } { 6 }\n$$\n\nEnd');
    expect(f.notes.insert).toHaveBeenCalledOnce();
    // The reading ends with its insertion; the drawing is unchanged.
    expect(f.sessions[0].closed).toBe(true);
    expect(Modal.open).toHaveLength(0);
    expect(f.contents.get('ink/formula.inkml')).toBe(DRAWING);
  });

  it('inserts edited LaTeX that MathJax cannot render as text, with a readable error and no stroke links', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    type('\\Omega + \\frac{a}{b}');
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-editor-preview')!.textContent).toContain('MathJax could not render this LaTeX: Undefined control sequence \\Omega. It can still be inserted as typed.'));
    expect(within().querySelector('.inkcommons-formula-editor-preview code')!.textContent).toBe('\\Omega + \\frac{a}{b}');
    accept();
    const result = await edit;
    expect(result).toMatchObject({ status: 'inserted', formula: { kind: 'math-edit', latex: '\\Omega + \\frac{a}{b}', origin: 'edited', symbols: [] } });
    expect(f.notes.state.text).toBe('Intro\n![[formula.inkml]]\n\n$$\n\\Omega + \\frac{a}{b}\n$$\n\nMiddle\n![[formula.inkml]]\nEnd');
    expect(f.contents.get('ink/formula.inkml')).toBe(DRAWING);
  });

  it('links the strokes of an unchanged reading only', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    accept();
    expect(await edit).toMatchObject({ status: 'inserted', formula: { origin: 'recognition', symbols: [{ label: '-' }, { label: 'a' }, { label: 'b' }] } });
  });

  it.each([
    ['the Cancel button', () => press(editorButton('Cancel')), 'Editing cancelled. Nothing was inserted.'],
    ['Escape', () => field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), 'Editing cancelled. Nothing was inserted.'],
    ['closing the dialog once', () => modal().close(), 'Editing cancelled. Nothing was inserted.'],
    ['focus moving to another control', () => field()!.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: within().querySelector('button[aria-label="Undo correction"]') })), 'Editing ended when the focus left the editor. Nothing was inserted.'],
    ['the window losing focus', () => window.dispatchEvent(new FocusEvent('blur')), 'Editing ended when the window lost focus. Nothing was inserted.'],
  ])('cancels on %s without inserting or clearing ink, and can edit again', async (_name, cancel, message) => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    await openEditor();
    type('x^2');
    cancel();
    await vi.waitFor(() => expect(editStatus()).toBe(message));
    expect(field()).toBeNull();
    expect(f.notes.insert).not.toHaveBeenCalled();
    expect(f.notes.state.text).toBe(NOTE);
    expect(f.contents.get('ink/formula.inkml')).toBe(DRAWING);
    expect(within().querySelectorAll('polyline.inkcommons-formula-stroke')).toHaveLength(3);
    expect(f.sessions[0].closed).toBe(false);
    // Edit again: the field starts from the reading, not from the cancelled text.
    expect((await openEditor()).value).toBe('\\frac { a } { b }');
    accept();
    await vi.waitFor(() => expect(f.notes.insert).toHaveBeenCalledOnce());
  });

  it('really focuses another control to cancel', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await openEditor();
    // Inside the editor, focus may move freely.
    editorButton('Insert').focus();
    expect(field()).not.toBeNull();
    const undo = within().querySelector<HTMLButtonElement>('button[aria-label="Undo correction"]')!;
    undo.focus();
    expect(undo.ownerDocument.activeElement).toBe(undo);
    await vi.waitFor(() => expect(editStatus()).toBe('Editing ended when the focus left the editor. Nothing was inserted.'));
    expect(f.notes.insert).not.toHaveBeenCalled();
  });

  it('cancels when the note changes during the edit, and refuses the stale reading after', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await openEditor();
    f.notes.edit(`${NOTE}\nmore`);
    await vi.waitFor(() => expect(editStatus()).toBe('The note changed. Nothing was inserted.'));
    expect(f.notes.insert).not.toHaveBeenCalled();
    press(editButton());
    await vi.waitFor(() => expect(f.notices.at(-1)).toBe('The note changed since the formula was read. Nothing was inserted.'));
    expect(field()).toBeNull();
    expect(f.notes.state.text).toBe(`${NOTE}\nmore`);
    expect(f.sessions[0].closed).toBe(true);
  });

  it('refuses a stale note revision even when Undo restored the same text', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    f.notes.edit('Changed'); f.notes.undo();
    expect(f.notes.state.text).toBe(NOTE);
    expect(await f.sessions[0].edit()).toEqual({ status: 'conflict', message: 'The note changed since the formula was read.' });
    expect(f.notes.insert).not.toHaveBeenCalled();
    expect(field()).toBeNull();
  });

  it('inserts nothing when the vault changes', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    f.vault.id = 'other vault';
    accept();
    expect(await edit).toEqual({ status: 'conflict', message: 'The vault changed.' });
    expect(f.notes.insert).not.toHaveBeenCalled();
    expect(f.notes.state.text).toBe(NOTE);
  });

  it('inserts nothing when the drawing changes during the edit', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    f.contents.set('ink/formula.inkml', inkml(4));
    accept();
    expect(await edit).toEqual({ status: 'stale', reason: 'revision' });
    expect(f.notes.insert).not.toHaveBeenCalled();
  });

  it('inserts nothing after the correction is undone during the edit', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await modal().ready;
    press(buttons('symbols')[2]); press(buttons('alternatives')[0]);
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()!.value).toBe('\\frac { a } { 6 }'));
    // The editor shows the corrected reading: undoing the correction ends its hand-off.
    f.sessions[0].undo();
    accept();
    expect(await edit).toEqual({ status: 'stale', reason: 'superseded' });
    expect(f.notes.insert).not.toHaveBeenCalled();
  });

  it('inserts once, never retries an uncertain insertion, and reopens with a new reading', async () => {
    const f = setup();
    const occurrence = f.occurrence();
    await f.reading.read(occurrence);
    f.notes.insert.mockImplementationOnce(async () => { throw new Error('Disk full.'); });
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    accept();
    expect(await edit).toMatchObject({ status: 'unknown', operation: 'insert-formula', message: 'Disk full.' });
    expect(f.notes.insert).toHaveBeenCalledOnce();
    expect(f.sessions[0].closed).toBe(true);
    expect(await f.sessions[0].edit()).toEqual({ status: 'stale', reason: 'cancelled' });
    expect(f.notes.insert).toHaveBeenCalledOnce();
    // Reopen: a new reading of the same occurrence, located in the current note.
    await f.reading.read(occurrence);
    expect(f.sessions[1].reading().latex).toBe('\\frac { a } { b }');
    const again = f.sessions[1].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    accept();
    expect((await again).status).toBe('inserted');
    expect(f.notes.state.text).toBe('Intro\n![[formula.inkml]]\n\n$$\n\\frac { a } { b }\n$$\n\nMiddle\n![[formula.inkml]]\nEnd');
    // Undo in the note reverts the insertion as one change.
    f.notes.undo();
    expect(f.notes.state.text).toBe(NOTE);
  });

  it('refuses LaTeX with dollar signs or no LaTeX at all', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    await openEditor();
    type('$x$');
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-editor > .inkcommons-formula-problem')!.textContent).toBe('Remove the $ signs: InkCommons adds the equation delimiters.'));
    expect(editorButton('Insert').disabled).toBe(true);
    type('   ');
    await vi.waitFor(() => expect(within().querySelector('.inkcommons-formula-editor > .inkcommons-formula-problem')!.textContent).toBe('Enter the LaTeX of the equation.'));
    field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    expect(field()).not.toBeNull();
    expect(f.notes.insert).not.toHaveBeenCalled();
  });
});

describe('Edit LaTeX', () => {
  it('opens in a popout window with its MathJax preview there', async () => {
    const popout = document.implementation.createHTMLDocument('popout');
    Modal.document = popout;
    const f = setup();
    await f.reading.read(f.occurrence());
    within().querySelector<HTMLButtonElement>('.inkcommons-formula-edit button')!.click();
    await vi.waitFor(() => expect(popout.querySelector('.inkcommons-formula-editor-preview mjx-container')).not.toBeNull());
    expect(popout.querySelector('.inkcommons-formula-field')!.ownerDocument).toBe(popout);
    expect(document.querySelector('.inkcommons-formula-field')).toBeNull();
  });

  it('is unavailable when the occurrence cannot be located', async () => {
    const f = setup({ note: 'No link here' });
    await f.reading.read(f.occurrence());
    expect(editButton().disabled).toBe(true);
    expect(editButton().title).toContain('cannot be located');
    expect(await f.sessions[0].edit()).toEqual({ status: 'cancelled' });
    expect(f.notes.insert).not.toHaveBeenCalled();
  });

  it('closes the editor and the reading when the plugin unloads', async () => {
    const f = setup();
    await f.reading.read(f.occurrence());
    const edit = f.sessions[0].edit();
    await vi.waitFor(() => expect(field()).not.toBeNull());
    f.reading.dispose();
    expect((await edit).status).toMatch(/cancelled|stale/);
    expect(Modal.open).toHaveLength(0);
    expect(f.notes.insert).not.toHaveBeenCalled();
  });
});

describe('equation format', () => {
  const at = (text: string, original: string, index = 0) => { let from = -1; for (let i = 0; i <= index; i++) from = text.indexOf(original, from + 1); return linkAnchor('n.md', text, from, from + original.length, original); };
  it('puts a display equation on its own lines after a sketch alone on its line', () => {
    const text = '![[a.inkml]]';
    expect(insertFormula(text, at(text, '![[a.inkml]]'), 'x^2\n\n+ 1')).toBe('![[a.inkml]]\n\n$$\nx^2\n+ 1\n$$');
    const followed = 'A\n[a](a.inkml)\n\nB';
    expect(insertFormula(followed, at(followed, '[a](a.inkml)'), 'x')).toBe('A\n[a](a.inkml)\n\n$$\nx\n$$\n\nB');
  });
  it('keeps a block quote or callout around the equation', () => {
    const text = '> [!note]\n> ![[a.inkml]]\n> after';
    expect(insertFormula(text, at(text, '![[a.inkml]]'), 'x')).toBe('> [!note]\n> ![[a.inkml]]\n>\n> $$\n> x\n> $$\n>\n> after');
  });
  it('puts an inline equation after a sketch within a line', () => {
    const text = 'See [a](a.inkml), then [a](a.inkml)then.';
    expect(insertFormula(text, at(text, '[a](a.inkml)'), ' x \n+ 1 ')).toBe('See [a](a.inkml) $x + 1$, then [a](a.inkml)then.');
    expect(insertFormula(text, at(text, '[a](a.inkml)', 1), 'x')).toBe('See [a](a.inkml), then [a](a.inkml) $x$ then.');
  });
  it('puts a display equation after a whole block, and refuses a block that changed', () => {
    const text = 'A\n```inkml\n<ink/>\n```\nB';
    expect(insertFormula(text, blockAnchor('n.md', text, 1, 3, text), 'x')).toBe('A\n```inkml\n<ink/>\n```\n\n$$\nx\n$$\n\nB');
    expect(() => blockAnchor('n.md', text, 1, 3, 'A\n```inkml\n<ink></ink>\n```\nB')).toThrow('The note changed');
  });
  it('inserts only into the text the occurrence was located in', () => {
    const text = '![[a.inkml]]', anchor = at(text, text);
    expect(() => insertFormula(`x${text}`, anchor, 'x')).toThrow('The note changed.');
    expect(() => linkAnchor('n.md', text, 1, 5, text)).toThrow('Cannot locate');
  });
  it('accepts escaped dollar signs only', () => {
    expect(latexProblem('\\$5')).toBeNull();
    expect(latexProblem('\\\\$')).not.toBeNull();
    expect(latexProblem('a$')).not.toBeNull();
  });
});

describe('notes in Obsidian', () => {
  const obsidian = () => import('obsidian') as unknown as Promise<{ MarkdownView: new () => any; TFile: new (path: string) => any }>;
  /** A vault with one note, open in an editor or not. */
  async function vault(initial: string, open: boolean) {
    const { MarkdownView, TFile } = await obsidian();
    const file = new TFile('notes/note.md');
    const handlers: Record<string, (...args: any[]) => void> = {};
    const on = (name: string, callback: (...args: any[]) => void) => { handlers[name] = callback; return {}; };
    const history: string[] = [];
    const editor = {
      text: initial,
      getValue: () => editor.text,
      offsetToPos: (offset: number) => { const before = editor.text.slice(0, offset).split('\n'); return { line: before.length - 1, ch: before.at(-1)!.length }; },
      replaceRange: vi.fn((text: string, from: { line: number; ch: number }) => {
        const offset = editor.text.split('\n').slice(0, from.line).reduce((sum, line) => sum + line.length + 1, 0) + from.ch;
        history.push(editor.text); editor.text = editor.text.slice(0, offset) + text + editor.text.slice(offset);
        handlers['editor-change'](editor, { file });
      }),
      undo: () => { editor.text = history.pop()!; handlers['editor-change'](editor, { file }); },
    };
    const element = document.createElement('div');
    const other = Object.assign(new MarkdownView(), { file, editor: { getValue: () => 'stale copy' }, containerEl: document.createElement('div') });
    const view = Object.assign(new MarkdownView(), { file, editor, containerEl: document.createElement('div') });
    view.containerEl.append(element);
    const disk = { text: initial };
    const app = {
      workspace: { on, getLeavesOfType: () => open ? [{ view: other }, { view }] : [] },
      vault: {
        on, getAbstractFileByPath: (path: string) => path === file.path ? file : null, read: vi.fn(async () => disk.text),
        process: vi.fn(async (_file: unknown, change: (text: string) => string) => { disk.text = change(disk.text); return disk.text; }),
      },
    };
    const notes = new ObsidianFormulaNotes(app as never);
    expect(notes.events()).toHaveLength(4);
    return { notes, editor, disk, app, handlers, file, element };
  }

  it('insert through the editor that shows the sketch, as one change that Undo reverts', async () => {
    const v = await vault(NOTE, true);
    expect(await v.notes.read('notes/note.md', v.element)).toBe(NOTE);
    const anchor = linkAnchor('notes/note.md', NOTE, NOTE.lastIndexOf(LINK), NOTE.lastIndexOf(LINK) + LINK.length, LINK);
    const before = v.notes.revision('notes/note.md');
    const { at, text } = formulaInsertion(NOTE, anchor, 'x');
    expect(await v.notes.insert('notes/note.md', NOTE, at, text, v.element)).toBe('inserted');
    expect(v.editor.replaceRange).toHaveBeenCalledOnce();
    expect(v.editor.text).toBe(insertFormula(NOTE, anchor, 'x'));
    expect(v.app.vault.process).not.toHaveBeenCalled();
    expect(v.notes.revision('notes/note.md')).toBe(before + 1);
    v.editor.undo();
    expect(v.editor.text).toBe(NOTE);
    // Undo is a change too: a hand-off made before it is stale.
    expect(v.notes.revision('notes/note.md')).toBe(before + 2);
    // The editor's own save is not a change; the editor already counted it.
    v.handlers.modify(v.file);
    expect(v.notes.revision('notes/note.md')).toBe(before + 2);
    // A changed editor is never written.
    expect(await v.notes.insert('notes/note.md', 'other text', 0, 'x', v.element)).toBe('conflict');
    expect(v.editor.text).toBe(NOTE);
  });

  it('rewrite a closed note only if it still holds the expected text', async () => {
    const v = await vault(NOTE, false);
    const listener = vi.fn();
    const unwatch = v.notes.watch('notes/note.md', listener);
    expect(await v.notes.read('notes/note.md')).toBe(NOTE);
    expect(await v.notes.insert('notes/note.md', NOTE, 5, '!')).toBe('inserted');
    expect(v.disk.text).toBe(`Intro!${NOTE.slice(5)}`);
    expect(await v.notes.insert('notes/note.md', NOTE, 5, '!')).toBe('conflict');
    expect(v.disk.text).toBe(`Intro!${NOTE.slice(5)}`);
    v.handlers.modify(v.file); v.handlers.rename({ path: 'notes/moved.md' }, 'notes/note.md'); v.handlers.delete({ path: 'notes/note.md' });
    expect(v.notes.revision('notes/note.md')).toBe(3);
    expect(listener).toHaveBeenCalledTimes(3);
    unwatch();
    // A failed write may have happened: it is reported as unknown, never as a conflict.
    v.app.vault.process.mockRejectedValueOnce(new Error('Disk full.'));
    await expect(v.notes.insert('notes/note.md', v.disk.text, 0, 'x')).rejects.toThrow('Disk full.');
    expect(await v.notes.insert('notes/gone.md', '', 0, 'x')).toBe('conflict');
  });
});

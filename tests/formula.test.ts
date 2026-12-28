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
  return { Modal };
});

const { FormulaReading } = await import('../src/formula/reading');
const { FormulaDownloadModal, FormulaModal } = await import('../src/formula/modal');
const { mathJaxRenderer } = await import('../src/formula/render');
const { Modal } = await import('obsidian') as unknown as { Modal: { document: Document; open: { close(): void; contentEl: HTMLElement; ready?: Promise<unknown> }[] } };

beforeAll(() => {
  const proto = HTMLElement.prototype as any;
  proto.createDiv = function(cls?: string) { const el = this.ownerDocument.createElement('div'); if (cls) el.className = cls; this.appendChild(el); return el; };
  proto.createEl = function(tag: string, options: any = {}) { const el = this.ownerDocument.createElement(tag); if (options.text) el.textContent = options.text; if (options.cls) el.className = options.cls; if (options.href) el.setAttribute('href', options.href); this.appendChild(el); return el; };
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
      if (unknown.some(command => latex.includes(command))) el.append(document.createElement('mjx-merror'));
      return el;
    }),
    finishRenderMath: vi.fn(async () => {
      let style = document.getElementById('MJX-CHTML-styles');
      if (!style) { style = document.createElement('style'); style.id = 'MJX-CHTML-styles'; document.head.append(style); }
      style.textContent = 'mjx-container { display: inline-block }';
    }),
  };
}

function setup(options: { strokes?: number; confirm?: boolean; files?: Map<string, Uint8Array>; mathJax?: ReturnType<typeof fakeMathJax> } = {}) {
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
  let reading!: InstanceType<typeof FormulaReading>;
  reading = new FormulaReading({
    io, folder: '.obsidian/plugins/inkcommons', vaultId: () => 'vault', noteExists: path => path === 'notes/note.md',
    renderFormula: mathJaxRenderer(mathJax),
    confirmDownload: confirm, progress: () => {}, notice: text => notices.push(text),
    show: session => { sessions.push(session); new FormulaModal({} as never, session, reading.model).open(); },
    model, runtime,
  });
  const occurrence = (path = 'ink/formula.inkml') => reading.occurrence('notes/note.md', async () => ({ id: path, path, content: contents.get(path)! }));
  return { reading, io, files, contents, download, recognize, runtime, notices, confirm, mathJax, sessions, occurrence };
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
  for (const open of [...Modal.open]) open.close();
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

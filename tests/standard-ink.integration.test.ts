// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('obsidian', async () => {
  const { StateField } = await import('@codemirror/state');
  const editorInfoField = StateField.define<any>({ create: () => null, update: value => value });
  const editorLivePreviewField = StateField.define<boolean>({ create: () => false, update: value => value });
  class TFile {
    name: string; basename: string; stat = { mtime: 1 };
    constructor(public path: string, public extension: string) { this.name = path.split('/').pop()!; this.basename = this.name.slice(0, -extension.length - 1); }
  }
  class Plugin {
    app: any; processors: Record<string, any> = {}; postprocessor: any;
    saved: unknown[] = []; tab: unknown;
    constructor(app: any) { this.app = app; }
    loadData() { return Promise.resolve({}); }
    async saveData(value: unknown) { this.saved.push(structuredClone(value)); }
    addSettingTab(tab: unknown) { this.tab = tab; } addCommand() {} addRibbonIcon() {} registerEditorExtension() {} registerEvent() {}
    registerMarkdownCodeBlockProcessor(name: string, cb: any) { this.processors[name] = cb; }
    registerMarkdownPostProcessor(cb: any) { this.postprocessor = cb; }
  }
  class PluginSettingTab {
    containerEl = document.createElement('div');
    toggles = new Map<string, { value: boolean; change: (value: boolean) => Promise<void> }>();
    refreshed = 0;
    constructor() { (this.containerEl as any).toggles = this.toggles; }
    refreshDomState() { this.refreshed++; }
  }
  class Setting {
    name = '';
    constructor(private container: any) {}
    setName(name: string) { this.name = name; return this; }
    setHeading() { return this; }
    setDesc() { return this; }
    addToggle(setup: (toggle: unknown) => void) {
      const toggle = {
        value: false,
        setValue(value: boolean) { this.value = value; return this; },
        onChange: (change: unknown) => this.container.toggles.set(this.name, { value: toggle.value, change }),
      };
      setup(toggle);
      return this;
    }
    addDropdown() {} addSlider() {} addText() {}
  }
  class MarkdownRenderChild { constructor(public containerEl: HTMLElement) {} }
  class Component { load() {} unload() {} addChild() {} }
  class Modal {
    titleEl = document.createElement('h2'); contentEl = document.createElement('div');
    constructor(public app: any) {}
    open() { document.body.append(this.titleEl, this.contentEl); (this as any).onOpen(); }
    close() { (this as any).onClose(); this.titleEl.remove(); this.contentEl.remove(); }
  }
  class Menu {
    static last: Menu; items: any[] = [];
    addItem(callback: (item: any) => void) {
      const item: any = { title: '', callback: null, setTitle(value: string) { this.title = value; return this; }, setIcon() { return this; }, onClick(value: any) { this.callback = value; return this; } };
      callback(item); this.items.push(item); return this;
    }
    showAtPosition() { Menu.last = this; } showAtMouseEvent() { Menu.last = this; }
  }
  class Notice { static messages: string[] = []; constructor(message: string) { Notice.messages.push(message); } }
  const getLanguage = vi.fn(() => 'en');
  return { Plugin, Component, editorInfoField, editorLivePreviewField, TFile, TFolder: class {}, MarkdownRenderChild, MarkdownView: class {}, Modal, Notice, PluginSettingTab, Setting, Menu, setIcon: () => {}, getLanguage, requestUrl: vi.fn(), loadMathJax: vi.fn(), renderMath: vi.fn(), finishRenderMath: vi.fn() };
});
vi.mock('../src/extended-editor', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/extended-editor')>(),
  openExtendedEditor: vi.fn(),
}));

beforeAll(() => {
  const proto = HTMLElement.prototype as any;
  proto.createDiv = function(cls: string) { const el = document.createElement('div'); el.className = cls; this.appendChild(el); return el; };
  proto.createEl = function(tag: string, options: any = {}) { const el = document.createElement(tag); if (options.text) el.textContent = options.text; if (options.cls) el.className = options.cls; if (options.attr) for (const [k,v] of Object.entries(options.attr)) el.setAttribute(k, String(v)); this.appendChild(el); return el; };
  proto.empty = function() { this.replaceChildren(); };
  proto.setText = function(text: string) { this.textContent = text; };
  (globalThis as any).createDiv = () => document.createElement('div');
});

it('migrates old cursive settings and saves independent content choices from the tab', async () => {
  const { default: Plugin } = await import('../src/main');
  const plugin = new Plugin({} as any, {} as any) as any;
  const old = { enabled: true, hand: 'ronde', links: true, speed: 2 };
  plugin.loadData = async () => ({ typing: old });
  await plugin.onload();
  const tab = plugin.tab;
  for (const key of ['paragraphs', 'lists', 'tasks', 'quotes', 'headings', 'tables', 'callouts', 'footnotes'])
    expect(tab.getControlValue('typing.elements.' + key)).toBe(true);
  expect(tab.getControlValue('typing.links')).toBe(true);
  await tab.setControlValue('typing.elements.headings', false);
  await tab.setControlValue('typing.elements.tables', false);
  const saved = plugin.saved.at(-1);
  expect(saved.typing).toMatchObject({
    ...old,
    elements: {
      paragraphs: true, lists: true, tasks: true, quotes: true,
      headings: false, tables: false, callouts: true, footnotes: true,
    },
  });
  plugin.onunload();
  const reopened = new Plugin({} as any, {} as any) as any;
  reopened.loadData = async () => saved;
  await reopened.onload();
  expect(reopened.settings.typing).toEqual(saved.typing);
  reopened.onunload();
});

it('exposes every setting to the declarative settings API and validates changes', async () => {
  const { default: Plugin } = await import('../src/main');
  const plugin = new Plugin({} as any, {} as any) as any;
  await plugin.onload();
  const tab = plugin.tab;
  const keys: string[] = [];
  const visit = (items: any[]) => { for (const item of items) { if (item.control) keys.push(item.control.key); if (item.items) visit(item.items); } };
  visit(tab.getSettingDefinitions());
  expect(keys).toContain('typing.elements.headings');
  for (const key of keys) expect(tab.getControlValue(key), key).not.toBeUndefined();
  await tab.setControlValue('typing.elements.headings', false);
  await tab.setControlValue('typing.speed', 2);
  await tab.setControlValue('cropPadding', 500);
  await tab.setControlValue('folderMode', 'fixed');
  await tab.setControlValue('flattenMode', 'nonsense');
  const saved = plugin.saved.at(-1);
  expect(saved.typing.elements.headings).toBe(false);
  expect(saved.typing.speed).toBe(2);
  expect(saved.cropPadding).toBe(20);
  expect(saved.folderMode).toBe('fixed');
  expect(saved.flattenMode).toBe('ask');
  expect(tab.refreshed).toBe(1);
  plugin.onunload();
});

it('offers searchable recognition settings and saves only valid choices', async () => {
  const { default: Plugin } = await import('../src/main');
  const obsidian = await import('obsidian');
  vi.mocked(obsidian.getLanguage).mockReturnValueOnce('fr');
  const plugin = new Plugin({} as any, {} as any) as any;
  await plugin.onload();
  const tab = plugin.tab;
  const group = tab.getSettingDefinitions().find((item: any) => item.heading === 'Handwriting recognition');
  expect(group.items.map((item: any) => item.name)).toEqual(['Recognition language', 'Recognised output', 'Delayed marks', 'Recognition debug view', 'Formula reading (experimental)']);
  expect(Object.values(group.items[1].control.options)).toEqual(['Automatic', 'Text', 'Number', 'Alphanumeric', 'Inline maths']);
  expect(tab.getControlValue('recognitionLanguage')).toBe('fr');
  expect(tab.getControlValue('recognitionOutput')).toBe('auto');
  expect(tab.getControlValue('recognitionMarkOrder')).toBe('strokes');
  expect(tab.getControlValue('recognitionDebug')).toBe(false);
  await tab.setControlValue('recognitionLanguage', 'en');
  await tab.setControlValue('recognitionOutput', 'number');
  await tab.setControlValue('recognitionMarkOrder', 'sideways');
  await tab.setControlValue('recognitionDebug', 'on');
  expect(plugin.saved.at(-1)).toMatchObject({ recognitionLanguage: 'en', recognitionOutput: 'number', recognitionMarkOrder: 'strokes', recognitionDebug: false });
  await tab.setControlValue('recognitionDebug', true);
  expect(plugin.saved.at(-1).recognitionDebug).toBe(true);
  plugin.onunload();
});

describe('standard InkML references', () => {
  it('stores editor preferences and remembered signatures in plugin data', async () => {
    const { default: Plugin } = await import('../src/main');
    const plugin = new Plugin({} as any, {} as any) as any; await plugin.onload();
    plugin.editorStorage.setItem('pwo.draw.pressure', '0');
    plugin.editorStorage.setItem('pwo.pdf.signature', 'sample-signature');
    await plugin.persistSettings();
    expect(plugin.saved.at(-1).editorData).toEqual({ 'pwo.draw.pressure': '0', 'pwo.pdf.signature': 'sample-signature' });
    expect(plugin.editorStorage.getItem('pwo.draw.pressure')).toBe('0');
    plugin.editorStorage.removeItem('pwo.pdf.signature'); await plugin.persistSettings();
    expect(plugin.saved.at(-1).editorData).toEqual({ 'pwo.draw.pressure': '0' });
  });
  it('offers link and file removal for an empty sketch', async () => {
    const { default: Plugin } = await import('../src/main');
    const { Menu } = await import('obsidian');
    const { emptyDrawing } = await import('@inkcommons/core');
    const { serialize } = await import('../src/sketch');
    const xml = serialize(emptyDrawing());
    const plugin = new Plugin({} as any, {} as any) as any;
    const box = document.createElement('div'), remove = vi.fn(async () => {});
    await plugin.renderStandardInk(box, { addChild: () => {} }, xml, vi.fn(), remove);
    expect(box.textContent).toContain('empty');
    box.querySelector<HTMLButtonElement>('button[aria-label="More drawing actions"]')!.click();
    const menu = (Menu as any).last;
    menu.items.find((item: any) => item.title === 'Remove from note and delete file').callback();
    expect(remove).toHaveBeenCalledWith(true, xml);
  });
  it('removes the selected link among identical links in reading view and keeps the file', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile, Menu } = await import('obsidian');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const note = new (TFile as any)('notes/note.md', 'md'), file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const raw = '[[pressure-demo.inkml]]'; let text = `First ${raw}\nSecond ${raw}`;
    const first = text.indexOf(raw), second = text.lastIndexOf(raw);
    const references = [first, second].map((offset, line) => ({ link: file.name, original: raw, position: { start: { offset, line }, end: { offset: offset + raw.length, line } } }));
    const trash = vi.fn();
    const app = {
      vault: { getAbstractFileByPath: (path: string) => path === note.path ? note : file, read: vi.fn(async (value: any) => value === note ? text : xml), process: vi.fn(async (_file: any, fn: (s: string) => string) => { text = fn(text); }) },
      metadataCache: { getFileCache: () => ({ links: references }), getFirstLinkpathDest: () => file }, fileManager: { trashFile: trash },
    };
    const plugin = new Plugin(app as any, {} as any) as any; await plugin.onload();
    const ctx = { sourcePath: note.path, addChild: () => {}, getSectionInfo: () => ({ lineStart: 0, lineEnd: 1 }) };
    const section = document.createElement('div');
    section.innerHTML = `<p>First <a class="internal-link" data-href="${file.name}">${file.name}</a></p><p>Second <a class="internal-link" data-href="${file.name}">${file.name}</a></p>`;
    await plugin.postprocessor(section, ctx);
    const menuButtons = section.querySelectorAll<HTMLButtonElement>('.inkcommons-preview button[aria-label="More drawing actions"]');
    expect(menuButtons).toHaveLength(2); menuButtons[1].click();
    expect((Menu as any).last.items.map((item: any) => item.title)).not.toContain('Debug recognition');
    // The debug view setting adds the item, which reads the sketch's ink.
    plugin.settings.recognitionDebug = true;
    const debug = vi.spyOn(plugin, 'debugRecognition').mockResolvedValue(undefined);
    menuButtons[1].click();
    const menu = (Menu as any).last;
    expect(menu.items.map((item: any) => item.title)).toEqual(expect.arrayContaining(['Copy recognised text', 'Debug recognition', 'Remove from note and delete file']));
    menu.items.find((item: any) => item.title === 'Debug recognition').callback();
    expect(debug).toHaveBeenCalledWith({ xml });
    menu.items.find((item: any) => item.title === 'Remove from note').callback();
    await vi.waitFor(() => expect(text).toBe(`First ${raw}\nSecond `));
    expect(trash).not.toHaveBeenCalled();
  });
  it('offers Read formula only when turned on, with one token per identical link', async () => {
    const { default: Plugin } = await import('../src/main');
    const { FormulaReading } = await import('../src/formula/reading');
    const { TFile, Menu } = await import('obsidian');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const note = new (TFile as any)('notes/note.md', 'md'), file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const raw = '[[pressure-demo.inkml]]', text = `First ${raw}\nSecond ${raw}`;
    const app = {
      vault: { getAbstractFileByPath: (path: string) => path === note.path ? note : file, read: vi.fn(async (value: any) => value === note ? text : xml), getName: () => 'vault', adapter: {}, configDir: '.obsidian' },
      metadataCache: { getFileCache: () => ({ links: [0, 1].map(line => { const offset = line ? text.lastIndexOf(raw) : text.indexOf(raw); return { link: file.name, original: raw, position: { start: { offset, line }, end: { offset: offset + raw.length, line } } }; }) }), getFirstLinkpathDest: () => file },
      workspace: { getLeavesOfType: () => [] },
    };
    const plugin = new Plugin(app as any, {} as any) as any; await plugin.onload();
    plugin.manifest = { id: 'inkcommons', dir: '.obsidian/plugins/inkcommons' };
    const ctx = { sourcePath: note.path, addChild: () => {}, getSectionInfo: () => ({ lineStart: 0, lineEnd: 1 }) };
    const section = document.createElement('div');
    section.innerHTML = `<p>First <a class="internal-link" data-href="${file.name}">${file.name}</a></p><p>Second <a class="internal-link" data-href="${file.name}">${file.name}</a></p>`;
    await plugin.postprocessor(section, ctx);
    const menuButtons = section.querySelectorAll<HTMLButtonElement>('.inkcommons-preview button[aria-label="More drawing actions"]');
    const titles = () => (Menu as any).last.items.map((item: any) => item.title);
    menuButtons[0].click();
    expect(titles()).not.toContain('Read formula');
    expect(plugin.settings.formulaReading).toBe(false);
    plugin.settings.formulaReading = true;
    const read = vi.spyOn(FormulaReading.prototype, 'read').mockResolvedValue({ status: 'cancelled' });
    const choose = (button: HTMLButtonElement) => { button.click(); (Menu as any).last.items.find((item: any) => item.title === 'Read formula').callback(); };
    choose(menuButtons[0]); choose(menuButtons[1]); choose(menuButtons[1]);
    const [first, second, again] = read.mock.calls.map(call => call[0]);
    expect(first).not.toBe(second);
    expect(again).toBe(second);
    expect(first.notePath).toBe(note.path);
    expect(await second.read()).toEqual({ id: file.path, path: file.path, content: xml });
    // Each token knows where its link stands in the note, to insert an accepted equation after it.
    expect(await first.locate!()).toMatchObject({ notePath: note.path, from: text.indexOf(raw), to: text.indexOf(raw) + raw.length, layout: 'inline', snapshot: text });
    expect(await second.locate!()).toMatchObject({ from: text.lastIndexOf(raw), layout: 'inline' });
    expect(first.element).not.toBe(second.element);
    expect(section.contains(second.element!)).toBe(true);
    read.mockRestore();
    plugin.onunload();
  });
  it('confirms file deletion and leaves it untouched when cancelled or changed', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile, Notice } = await import('obsidian');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const read = vi.fn(async () => 'original'), trash = vi.fn(async () => true), remove = vi.fn(async () => {});
    const app = { vault: { read, getAbstractFileByPath: () => file }, fileManager: { trashFile: trash } };
    const plugin = new Plugin(app as any, {} as any) as any;
    const cancel = plugin.removeAttachment(file, 'original', true, async () => remove);
    await vi.waitFor(() => expect(document.body.textContent).toContain('Other notes may also refer'));
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Cancel')!.click(); await cancel;
    expect(remove).not.toHaveBeenCalled(); expect(trash).not.toHaveBeenCalled();
    const renamed = plugin.removeAttachment(file, 'original', true, async () => remove);
    await vi.waitFor(() => expect(document.body.textContent).toContain('Remove and delete'));
    file.path = 'notes/renamed.inkml';
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Remove and delete')!.click(); await renamed;
    expect(remove).not.toHaveBeenCalled(); expect(trash).not.toHaveBeenCalled();
    file.path = 'notes/pressure-demo.inkml';
    const confirmed = plugin.removeAttachment(file, 'original', true, async () => remove);
    await vi.waitFor(() => expect(document.body.textContent).toContain('Remove and delete'));
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Remove and delete')!.click(); await confirmed;
    expect(remove).toHaveBeenCalledOnce(); expect(trash).toHaveBeenCalledWith(file);
    read.mockResolvedValueOnce('original').mockResolvedValueOnce('changed'); trash.mockClear(); remove.mockClear();
    const changed = plugin.removeAttachment(file, 'original', true, async () => remove);
    await vi.waitFor(() => expect(document.body.textContent).toContain('Remove and delete'));
    [...document.querySelectorAll('button')].find(button => button.textContent === 'Remove and delete')!.click(); await changed;
    expect(remove).toHaveBeenCalledOnce(); expect(trash).not.toHaveBeenCalled();
    expect((Notice as any).messages.at(-1)).toContain('link was removed, but the file changed');
  });
  it('updates the live editor without touching another identical link, and rejects stale notes', async () => {
    const { default: Plugin } = await import('../src/main');
    const { EditorState } = await import('@codemirror/state');
    const { TFile, editorInfoField } = await import('obsidian');
    const note = new (TFile as any)('notes/note.md', 'md');
    const link = '[[pressure-demo.inkml]]', text = `First ${link}\nSecond ${link}`;
    const from = text.lastIndexOf(link), to = from + link.length;
    const view = { state: EditorState.create({ doc: text, extensions: [editorInfoField.init(() => ({ file: note } as any))] }), dispatch(change: any) { this.state = this.state.update(change).state; } };
    const plugin = new Plugin({} as any, {} as any) as any;
    const reference = { view, from, to, original: link };
    const remove = await plugin.prepareLiveRemoval(reference, note.path); await remove();
    expect(view.state.doc.toString()).toBe(`First ${link}\nSecond `);
    view.state = EditorState.create({ doc: text, extensions: [editorInfoField.init(() => ({ file: note } as any))] });
    const stale = await plugin.prepareLiveRemoval(reference, note.path);
    view.dispatch({ changes: { from: 0, insert: 'changed ' } });
    await expect(stale()).rejects.toThrow('note changed');
  });
  it('creates live-preview widgets only for unchanged standalone links away from the cursor', async () => {
    const { EditorState } = await import('@codemirror/state');
    const { TFile, editorInfoField, editorLivePreviewField } = await import('obsidian');
    const { createInkLivePreview } = await import('../src/live-preview');
    const note = new (TFile as any)('notes/note.md', 'md');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const original = '[[pressure-demo.inkml]]';
    const doc = `Intro\n${original}\nAfter`;
    const start = doc.indexOf(original), end = start + original.length;
    const ref = { link: 'pressure-demo.inkml', original, position: { start: { offset: start }, end: { offset: end } } };
    const app = { metadataCache: { getFileCache: () => ({ links: [ref] }), getFirstLinkpathDest: () => file } };
    let showFilename = false;
    const live = createInkLivePreview(app as any, () => () => {}, () => showFilename);
    const field = (live.extension as any[])[0] as import('@codemirror/state').StateField<import('@codemirror/view').DecorationSet>;
    const makeState = (isLive: boolean, selection = 0, text = doc) => EditorState.create({ doc: text, selection: { anchor: selection }, extensions: [editorInfoField.init(() => ({ file: note } as any)), editorLivePreviewField.init(() => isLive), live.extension] });
    const hidden = makeState(true); const range = hidden.field(field).iter();
    expect(range.value).not.toBeNull(); expect([range.from, range.to]).toEqual([start, end]);
    const selected = hidden.update({ selection: { anchor: start + 2 } }).state.field(field).iter();
    expect(selected.value).toBeNull();
    expect(makeState(false).field(field).iter().value).toBeNull();
    expect(makeState(true, 0, doc.replace('pressure-demo', 'different---')).field(field).iter().value).toBeNull();
    showFilename = true;
    const visible = makeState(true).field(field).iter();
    expect(visible.value).not.toBeNull(); expect([visible.from, visible.to]).toEqual([end, end]);
  });
  it('hides a standalone filename only after loading, and restores it when requested or unloaded', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile } = await import('obsidian');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    let resolveRead!: (value: string) => void;
    const read = vi.fn(() => new Promise<string>(resolve => { resolveRead = resolve; }));
    const app = { vault: { read }, metadataCache: { getFirstLinkpathDest: () => file } };
    const plugin = new Plugin(app as any, {} as any) as any; await plugin.onload();
    const children: any[] = [];
    const ctx = { sourcePath: 'notes/note.md', addChild: (child: any) => children.push(child) };
    const section = document.createElement('div');
    section.innerHTML = '<p><a class="internal-link" data-href="pressure-demo.inkml">pressure-demo.inkml</a></p>';
    const rendering = plugin.postprocessor(section, ctx);
    expect(section.querySelector('[role="status"]')?.textContent).toBe('Loading sketch…');
    expect(section.querySelector('p')?.classList.contains('inkcommons-hidden-filename')).toBe(false);
    resolveRead(xml); await rendering;
    const paragraph = section.querySelector('p')!;
    expect(paragraph.classList.contains('inkcommons-hidden-filename')).toBe(true);
    expect(paragraph.querySelector('a')?.textContent).toBe('pressure-demo.inkml');
    plugin.setShowFilename(true); expect(paragraph.classList.contains('inkcommons-hidden-filename')).toBe(false);
    plugin.setShowFilename(false); expect(paragraph.classList.contains('inkcommons-hidden-filename')).toBe(true);
    children[0].onunload(); expect(paragraph.classList.contains('inkcommons-hidden-filename')).toBe(false);
  });
  it('keeps links with custom labels or surrounding text visible', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile } = await import('obsidian');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const app = { vault: { read: async () => xml }, metadataCache: { getFirstLinkpathDest: () => file } };
    const plugin = new Plugin(app as any, {} as any) as any; await plugin.onload();
    const ctx = { sourcePath: 'notes/note.md', addChild: () => {} };
    for (const html of ['<p>Text <a class="internal-link" data-href="pressure-demo.inkml">pressure-demo.inkml</a></p>', '<p><a class="internal-link" data-href="pressure-demo.inkml">My sketch</a></p>']) {
      const section = document.createElement('div'); section.innerHTML = html; await plugin.postprocessor(section, ctx);
      expect(section.querySelector('p')?.classList.contains('inkcommons-hidden-filename')).toBe(false);
      expect(section.querySelector('.inkcommons-preview svg')).not.toBeNull();
    }
  });
  it('does not hide a link if its file cannot be loaded or its preview is closed', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile } = await import('obsidian');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    let rejectRead!: (error: Error) => void;
    const app = { vault: { read: () => new Promise<string>((_, reject) => { rejectRead = reject; }) }, metadataCache: { getFirstLinkpathDest: () => file } };
    const plugin = new Plugin(app as any, {} as any) as any; await plugin.onload();
    const children: any[] = [], ctx = { sourcePath: 'notes/note.md', addChild: (child: any) => children.push(child) };
    const section = document.createElement('div');
    section.innerHTML = '<p><a class="internal-link" data-href="pressure-demo.inkml">pressure-demo.inkml</a></p>';
    const rendering = plugin.postprocessor(section, ctx);
    children[0].onunload(); rejectRead(new Error('Read failed')); await rendering;
    expect(section.querySelector('p')?.classList.contains('inkcommons-hidden-filename')).toBe(false);
    expect(section.querySelector('.inkcommons-preview')).toBeNull();
  });
  it('creates a standard link using Obsidian preferences and the source note', async () => {
    const { default: Plugin } = await import('../src/main');
    const { openExtendedEditor } = await import('../src/extended-editor');
    const { TFile } = await import('obsidian');
    const note = new (TFile as any)('notes/Test.md', 'md');
    const file = new (TFile as any)('🕵️ private/✉️ attachments/Drawing.inkml', 'inkml');
    const editor = { replaceSelection: vi.fn() };
    const view = { file: note, editor };
    const app = {
      workspace: { getActiveViewOfType: () => view },
      fileManager: { getAvailablePathForAttachment: vi.fn(async () => file.path), generateMarkdownLink: vi.fn(() => '[[🕵️ private/✉️ attachments/Drawing.inkml]]') },
      vault: { create: vi.fn(async () => file) },
    };
    vi.mocked(openExtendedEditor).mockResolvedValueOnce({ status: 'unchanged' });
    const plugin = new Plugin(app as any, {} as any) as any;
    await plugin.onload();
    await plugin.createSketch(editor, view);
    expect(app.fileManager.generateMarkdownLink).toHaveBeenCalledWith(file, note.path);
    expect(editor.replaceSelection).toHaveBeenCalledWith('\n[[🕵️ private/✉️ attachments/Drawing.inkml]]\n');
  });
  it('renders inline InkML and a relative Markdown link, leaving the link intact', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile } = await import('obsidian');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const note = new (TFile as any)('notes/note.md', 'md');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const app = { vault: { getAbstractFileByPath: () => note, read: vi.fn(async () => xml) }, metadataCache: { getFirstLinkpathDest: vi.fn(() => file) } };
    const plugin = new Plugin(app as any, {} as any) as any;
    await plugin.onload();
    const ctx = { sourcePath: note.path, addChild: vi.fn(), getSectionInfo: () => ({lineStart: 0, lineEnd: 2}) };
    const inline = document.createElement('div');
    await plugin.processors.inkml(xml, inline, ctx);
    expect(inline.querySelector('svg[aria-label="Handwritten sketch"]')).not.toBeNull();
    expect(inline.querySelector('button[aria-label="Edit drawing"]')).not.toBeNull();
    const section = document.createElement('div');
    section.innerHTML = '<p>Sketch: <a class="internal-link" data-href="pressure-demo.inkml" href="pressure-demo.inkml">Drawing</a></p>';
    await plugin.postprocessor(section, ctx);
    expect(app.metadataCache.getFirstLinkpathDest).toHaveBeenCalledWith('pressure-demo.inkml', 'notes/note.md');
    expect(section.querySelector('a')?.textContent).toBe('Drawing');
    expect(section.querySelector('.inkcommons-preview svg')).not.toBeNull();
    expect(section.querySelector('.inkcommons-preview button[aria-label="Edit drawing"]')).not.toBeNull();
    await plugin.postprocessor(section, ctx);
    expect(section.querySelectorAll('.inkcommons-preview')).toHaveLength(1);
    app.metadataCache.getFirstLinkpathDest.mockImplementationOnce(() => null as any).mockImplementationOnce(() => file);
    const encoded = document.createElement('div');
    encoded.innerHTML = '<p><a class="internal-link" data-href="%F0%9F%95%B5%EF%B8%8F%20private/Drawing%20one.inkml">Drawing</a></p>';
    await plugin.postprocessor(encoded, ctx);
    expect(app.metadataCache.getFirstLinkpathDest).toHaveBeenLastCalledWith('🕵️ private/Drawing one.inkml', 'notes/note.md');
    expect(encoded.querySelector('.inkcommons-preview svg')).not.toBeNull();
    const foreign = xml.replace('<ink xmlns=', '<ink xmlns:extra="urn:example" xmlns=').replace('</ink>', '<extra:unknown/></ink>');
    const foreignBlock = document.createElement('div');
    await plugin.processors.inkml(foreign, foreignBlock, ctx);
    expect(foreignBlock.textContent).toContain('Preview only');
    expect(foreignBlock.querySelector('button[aria-label="Edit drawing"]')).toBeNull();
  });
  it('gives note previews the drawing theme, Light by default, and follows the setting and Obsidian live', async () => {
    const { default: Plugin } = await import('../src/main');
    const { TFile } = await import('obsidian');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const note = new (TFile as any)('notes/note.md', 'md');
    const file = new (TFile as any)('notes/pressure-demo.inkml', 'inkml');
    const events: Record<string, () => void> = {};
    const app = {
      workspace: { on: (name: string, callback: () => void) => { events[name] = callback; return {}; } },
      vault: { getAbstractFileByPath: () => note, read: vi.fn(async () => xml) }, metadataCache: { getFirstLinkpathDest: vi.fn(() => file) },
    };
    const plugin = new Plugin(app as any, {} as any) as any;
    plugin.loadData = async () => ({ paper: 'ruled' });
    await plugin.onload();
    expect(plugin.settings.drawingTheme).toBe('light');
    const ctx = { sourcePath: note.path, addChild: vi.fn(), getSectionInfo: () => ({ lineStart: 0, lineEnd: 2 }) };
    const inline = document.createElement('div');
    await plugin.processors.inkml(xml, inline, ctx);
    const section = document.createElement('div');
    section.innerHTML = '<p><a class="internal-link" data-href="pressure-demo.inkml">Drawing</a></p>';
    await plugin.postprocessor(section, ctx);
    const previews = [inline.querySelector('.inkcommons-preview')!, section.querySelector('.inkcommons-preview')!];
    document.body.classList.add('theme-dark');
    for (const preview of previews) {
      expect(preview.querySelector('.inkcommons-picture svg')).not.toBeNull();
      expect(preview.classList.contains('inkcommons-theme-light')).toBe(true);
    }
    const tab = plugin.tab;
    const group = tab.getSettingDefinitions().find((item: any) => item.heading === 'Drawings');
    expect(group.items.find((item: any) => item.control.key === 'drawingTheme').control.options).toEqual({ light: 'Light', dark: 'Dark', auto: 'Auto (follow Obsidian)' });
    await tab.setControlValue('drawingTheme', 'auto');
    expect(plugin.saved.at(-1).drawingTheme).toBe('auto');
    for (const preview of previews) expect(preview.classList.contains('inkcommons-theme-dark')).toBe(true);
    document.body.classList.remove('theme-dark'); events['css-change']!();
    for (const preview of previews) expect(preview.classList.contains('inkcommons-theme-light')).toBe(true);
    await tab.setControlValue('drawingTheme', 'dark');
    for (const preview of previews) expect(preview.classList.contains('inkcommons-theme-dark')).toBe(true);
    await tab.setControlValue('drawingTheme', 'sepia');
    expect(tab.getControlValue('drawingTheme')).toBe('dark');
    plugin.onunload();
  });
  it('previews InkCommons SVG links without turning unrelated SVG links into drawings', async () => {
    const { default: Plugin } = await import('../src/main');
    const { emptyDrawing, toSvg } = await import('@inkcommons/core/editor');
    const { TFile } = await import('obsidian');
    const file = new (TFile as any)('notes/composite.svg', 'svg');
    const drawing = emptyDrawing();
    drawing.shapes.push({ id: 'r', kind: 'rect', x: 1, y: 2, w: 30, h: 40 });
    const content = toSvg(drawing);
    const read = vi.fn(async () => content);
    const app = { vault: { read }, metadataCache: { getFirstLinkpathDest: () => file } };
    const plugin = new Plugin(app as any, {} as any) as any;
    await plugin.onload();
    const ctx = { sourcePath: 'notes/note.md', addChild: vi.fn() };
    URL.createObjectURL = vi.fn(() => 'blob:test'); URL.revokeObjectURL = vi.fn();
    const section = document.createElement('div');
    section.innerHTML = '<p><a class="internal-link" data-href="composite.svg">Drawing</a></p>';
    await plugin.postprocessor(section, ctx);
    expect(section.querySelector('.inkcommons-preview img')).not.toBeNull();
    expect(section.querySelector('.inkcommons-preview button[aria-label="Edit drawing"]')).not.toBeNull();
    read.mockResolvedValueOnce('<svg xmlns="http://www.w3.org/2000/svg"/>');
    const foreign = document.createElement('div');
    foreign.innerHTML = '<p><a class="internal-link" data-href="unrelated.svg">Other</a></p>';
    await plugin.postprocessor(foreign, ctx);
    expect(foreign.querySelector('.inkcommons-preview')).toBeNull();
  });
  it('keeps new composite artwork as an SVG when editing linked ink', async () => {
    const { default: Plugin } = await import('../src/main');
    const { openExtendedEditor } = await import('../src/extended-editor');
    const { emptyDrawing, toSvg } = await import('@inkcommons/core/editor');
    const xml = readFileSync('tests/fixtures/pressure-demo.inkml', 'utf8');
    const drawing = emptyDrawing(); drawing.shapes.push({ id: 'r', kind: 'rect', x: 1, y: 2, w: 30, h: 40 });
    const svg = toSvg(drawing);
    const app = { fileManager: { getAvailablePathForAttachment: vi.fn(async () => 'notes/copy.svg') }, vault: { create: vi.fn(async (path: string) => ({ path })) } };
    const plugin = new Plugin(app as any, {} as any) as any;
    await plugin.onload();
    const ctx = { sourcePath: 'notes/note.md', addChild: vi.fn() };
    const box = document.createElement('div'), save = vi.fn();
    vi.mocked(openExtendedEditor).mockResolvedValueOnce({ status: 'saved', text: svg });
    await plugin.renderStandardInk(box, ctx, xml, save);
    (box.querySelector('button[aria-label="Edit drawing"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(app.vault.create).toHaveBeenCalledWith('notes/copy.svg', svg));
    expect(save).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

vi.mock('obsidian', () => {
  class TFile { constructor(public path: string, public extension: string) {} }
  class Plugin {
    app: any; processors: Record<string, any> = {}; postprocessor: any;
    constructor(app: any) { this.app = app; }
    loadData() { return Promise.resolve({}); }
    addSettingTab() {} addCommand() {} addRibbonIcon() {}
    registerMarkdownCodeBlockProcessor(name: string, cb: any) { this.processors[name] = cb; }
    registerMarkdownPostProcessor(cb: any) { this.postprocessor = cb; }
  }
  class MarkdownRenderChild { constructor(public containerEl: HTMLElement) {} }
  return { Plugin, TFile, TFolder: class {}, MarkdownRenderChild, MarkdownView: class {}, Modal: class {}, Notice: class {}, PluginSettingTab: class {}, Setting: class {}, Menu: class {}, setIcon: () => {} };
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
});

describe('standard InkML references', () => {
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
    const xml = readFileSync('docs/example-vault/pressure-demo.inkml', 'utf8');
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
    const xml = readFileSync('docs/example-vault/pressure-demo.inkml', 'utf8');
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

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

beforeAll(() => {
  const proto = HTMLElement.prototype as any;
  proto.createDiv = function(cls: string) { const el = document.createElement('div'); el.className = cls; this.appendChild(el); return el; };
  proto.createEl = function(tag: string, options: any = {}) { const el = document.createElement(tag); if (options.text) el.textContent = options.text; if (options.cls) el.className = options.cls; if (options.attr) for (const [k,v] of Object.entries(options.attr)) el.setAttribute(k, String(v)); this.appendChild(el); return el; };
  proto.empty = function() { this.replaceChildren(); };
  proto.setText = function(text: string) { this.textContent = text; };
});

describe('standard InkML references', () => {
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
    const foreign = xml.replace('<ink xmlns=', '<ink xmlns:extra="urn:example" xmlns=').replace('</ink>', '<extra:unknown/></ink>');
    const foreignBlock = document.createElement('div');
    await plugin.processors.inkml(foreign, foreignBlock, ctx);
    expect(foreignBlock.textContent).toContain('Preview only');
    expect(foreignBlock.querySelector('button[aria-label="Edit drawing"]')).toBeNull();
  });
});

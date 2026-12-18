// @vitest-environment jsdom
import { beforeAll, expect, it, vi } from 'vitest';
import { emptyDrawing, toInkml } from '@inkcommons/core/editor/host';

vi.mock('@inkcommons/core/editor/host', async (importOriginal) => ({
  ...await importOriginal<typeof import('@inkcommons/core/editor/host')>(),
  editDrawing: vi.fn(async () => null),
}));

beforeAll(() => {
  HTMLElement.prototype.createDiv = function(this: HTMLElement, cls?: string) {
    const el = document.createElement('div'); if (cls) el.className = cls; this.append(el); return el;
  } as typeof HTMLElement.prototype.createDiv;
  (globalThis as { activeDocument?: Document }).activeDocument = document;
});

it('passes the optional Mermaid capability through to the shared editor', async () => {
  const { openExtendedEditor } = await import('../src/extended-editor');
  const { editDrawing } = await import('@inkcommons/core/editor/host');
  const renderer = vi.fn(async () => ({ status: 'unavailable' } as const));
  const source = toInkml(emptyDrawing(1200, 800));
  expect(await openExtendedEditor(source, undefined, undefined, undefined, { renderMermaid: renderer })).toEqual({ status: 'cancelled' });
  expect(vi.mocked(editDrawing).mock.calls.at(-1)?.[2]?.renderMermaid).toBe(renderer);
  expect(document.querySelector('.inkcommons-editor-host')).toBeNull();
});

it('passes the paper, its choices and the host callback to the shared editor', async () => {
  const { openExtendedEditor } = await import('../src/extended-editor');
  const { editDrawing } = await import('@inkcommons/core/editor/host');
  const onPaperChange = vi.fn();
  const paper = { kind: 'seyes' as const, spacing: 30.236 }, papers = [{ kind: 'blank' as const }, paper];
  await openExtendedEditor(toInkml(emptyDrawing(1200, 800)), undefined, { gridSpacing: 18.9, paper, papers, onPaperChange });
  const options = vi.mocked(editDrawing).mock.calls.at(-1)?.[2];
  expect(options).toMatchObject({ gridSpacing: 18.9, paper, papers, onPaperChange });
  expect(options).not.toHaveProperty('gridVisible');
});

it('themes the editor while it is open and re-themes it live', async () => {
  const { openExtendedEditor } = await import('../src/extended-editor');
  const { editDrawing } = await import('@inkcommons/core/editor/host');
  const { DrawingThemes } = await import('../src/drawing-theme');
  let setting: 'light' | 'dark' = 'light';
  const themes = new DrawingThemes(() => setting);
  let host: HTMLElement | null = null, light = false, dark = false;
  vi.mocked(editDrawing).mockImplementationOnce(async (el: HTMLElement) => {
    host = el.parentElement;
    light = !!host?.classList.contains('inkcommons-theme-light');
    setting = 'dark'; themes.refresh();
    dark = !!host?.classList.contains('inkcommons-theme-dark');
    return null;
  });
  await openExtendedEditor(toInkml(emptyDrawing(1200, 800)), undefined, undefined, undefined, undefined, themes);
  expect(host).not.toBeNull();
  expect(light).toBe(true);
  expect(dark).toBe(true);
  expect(themes.size).toBe(0);
});

it('keeps the editor state classes in step while the editor is open', async () => {
  const { openExtendedEditor } = await import('../src/extended-editor');
  const { editDrawing } = await import('@inkcommons/core/editor/host');
  let shown: boolean | undefined;
  vi.mocked(editDrawing).mockImplementationOnce(async (host: HTMLElement) => {
    host.innerHTML = '<div class="draw-body"><aside class="draw-library"></aside></div>';
    await new Promise(resolve => setTimeout(resolve));
    shown = host.querySelector('.draw-body')!.classList.contains('inkcommons-library-shown');
    return null;
  });
  await openExtendedEditor(toInkml(emptyDrawing(1200, 800)));
  expect(shown).toBe(true);
});

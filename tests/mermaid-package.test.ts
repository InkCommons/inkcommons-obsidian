// @vitest-environment jsdom
import { createHash, webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { createMermaidRenderer } from '../vendor/mermaid/render-mermaid.mjs';
import rendererHtml from '../vendor/mermaid/renderer.html?raw';

afterEach(() => vi.unstubAllGlobals());

it('embeds the exact vetted renderer page', () => {
  expect(createHash('sha256').update(rendererHtml, 'utf8').digest('hex')).toBe('36bc1c4d6e81cf2b975567b33f3fcb82ce806739941745b76ffdee510d49d200');
});

it('rejects a modified page before creating a frame', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const create = vi.spyOn(document, 'createElement');
  const render = createMermaidRenderer({ rendererHtml: `${rendererHtml} ` });
  expect(await render('flowchart LR\nA-->B')).toEqual({ status: 'unavailable' });
  expect(create).not.toHaveBeenCalled();
  create.mockRestore();
});

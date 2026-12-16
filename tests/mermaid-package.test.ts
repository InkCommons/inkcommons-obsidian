// @vitest-environment jsdom
import { createHash, webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { createMermaidRenderer } from '../vendor/mermaid/render-mermaid.mjs';
import rendererHtml from '../vendor/mermaid/renderer.html?raw';

afterEach(() => vi.unstubAllGlobals());

it('embeds the exact vetted renderer page', () => {
  expect(createHash('sha256').update(rendererHtml, 'utf8').digest('hex')).toBe('7c515efb466139ed35a2653a0e632d306c14ab3f25a0dedddf747ce2238945ea');
});

it('rejects a modified page before creating a frame', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const create = vi.spyOn(document, 'createElement');
  const render = createMermaidRenderer({ rendererHtml: `${rendererHtml} ` });
  expect(await render('flowchart LR\nA-->B')).toEqual({ status: 'unavailable' });
  expect(create).not.toHaveBeenCalled();
  create.mockRestore();
});

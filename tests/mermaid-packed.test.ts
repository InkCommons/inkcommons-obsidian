// @vitest-environment node
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createPackedMermaidRenderer, inflateText } from '../src/mermaid-renderer';

const packed = readFileSync('vendor/mermaid/renderer.html.gz.b64', 'utf8');

it('inflates the shipped page to the exact vetted bytes', async () => {
  expect(createHash('sha256').update(await inflateText(packed), 'utf8').digest('hex')).toBe('7c515efb466139ed35a2653a0e632d306c14ab3f25a0dedddf747ce2238945ea');
});

it('reports a corrupt package as unavailable', async () => {
  const render = createPackedMermaidRenderer('bm90IGd6aXA=');
  expect(await render('flowchart LR\nA-->B')).toEqual({ status: 'unavailable' });
});

it('keeps the compressed page well below the sync size limit', () => {
  expect(packed.length).toBeLessThan(3_000_000);
});

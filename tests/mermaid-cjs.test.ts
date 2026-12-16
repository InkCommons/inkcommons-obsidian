import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { expect, it } from 'vitest';

it('preserves the pinned HTML bytes in the CommonJS build', async () => {
  const result = await build({ stdin: { contents: `import html from './vendor/mermaid/renderer.html?raw'; module.exports = html;`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', loader: { '.html': 'text' } });
  const context = { module: { exports: '' } };
  runInNewContext(result.outputFiles[0].text, context);
  expect(createHash('sha256').update(context.module.exports, 'utf8').digest('hex')).toBe('7c515efb466139ed35a2653a0e632d306c14ab3f25a0dedddf747ce2238945ea');
});

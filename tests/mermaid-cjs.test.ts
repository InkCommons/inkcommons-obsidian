import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import { build } from 'esbuild';
import { expect, it } from 'vitest';

it('preserves the pinned HTML bytes in the CommonJS build', async () => {
  const result = await build({ stdin: { contents: `import html from './vendor/mermaid/renderer.html?raw'; module.exports = html;`, resolveDir: process.cwd() }, bundle: true, write: false, format: 'cjs', loader: { '.html': 'text' } });
  const context = { module: { exports: '' } };
  runInNewContext(result.outputFiles[0].text, context);
  expect(createHash('sha256').update(context.module.exports, 'utf8').digest('hex')).toBe('36bc1c4d6e81cf2b975567b33f3fcb82ce806739941745b76ffdee510d49d200');
});

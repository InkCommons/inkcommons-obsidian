// Rebuild the editor from the locked public Core checkout plus the preview source changes.
// Only the host entry point is used here. It delegates storage to Obsidian.
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'esbuild';

const core = 'node_modules/@inkcommons/core';
const patch = ['apply', '--whitespace=nowarn', '--directory=' + core, 'vendor/core.patch'];
if (spawnSync('git', [...patch, '--check']).status === 0) {
  execFileSync('git', patch);
} else {
  // Reject partial application or a different upstream source tree.
  execFileSync('git', [...patch, '--reverse', '--check']);
}
await build({
  entryPoints: [core + '/src/editor/index.ts'],
  outfile: core + '/dist/editor-host.js',
  bundle: true, minify: true, format: 'esm', platform: 'browser', target: 'es2022',
  define: { INKCOMMONS_HOST_STORAGE_ONLY: 'true' },
  loader: { '.b64': 'text', '.css': 'text' },
});
execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '--project', core + '/tsconfig.json'], { stdio: 'inherit' });

// Assemble the separate PWO renderer exactly as tested, without fetching runtime assets.
const scripts = ['node_modules/mermaid/dist/mermaid.min.js', 'vendor/mermaid/frame.js'].map(file =>
  readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/\r\n?/g, '\n'));
const digest = text => createHash('sha256').update(text);
const hashes = scripts.map(script => "'sha256-" + digest(script).digest('base64') + "'").join(' ');
const policy = `default-src 'none'; script-src ${hashes}; style-src 'unsafe-inline'; connect-src 'none'; img-src 'none'; font-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'`;
const body = scripts.map(script => '<script>' + script + '</script>').join('');
const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><title>Diagram renderer</title><body>${body}</body>`;
if (digest(page).digest('hex') !== '7c515efb466139ed35a2653a0e632d306c14ab3f25a0dedddf747ce2238945ea')
  throw new Error('Unexpected renderer bytes. Check the Mermaid lock and the frame source.');
writeFileSync('vendor/mermaid/renderer.html', page);

// Ship the page compressed: the plugin inflates it on first use and still checks the digest above.
writeFileSync('vendor/mermaid/renderer.html.gz.b64', gzipSync(page, { level: 9 }).toString('base64'));

// Ship the vendored recogniser compressed as well. vendor/recognition/rebuild.sh records the
// revision and digests in build.txt; the plugin inflates and compiles the module on first use.
const recognizer = readFileSync('vendor/recognition/recognizer.wasm');
if (createHash('sha256').update(recognizer).digest('hex') !== '2315d9bfb3546cf7a84652d3f5f920298338b0b9b7de79e3a278f700a5d6b6d0')
  throw new Error('Unexpected recogniser bytes. Rebuild them with vendor/recognition/rebuild.sh and update the digest.');
writeFileSync('vendor/recognition/recognizer.wasm.gz.b64', gzipSync(recognizer, { level: 9 }).toString('base64'));

// The recogniser runs in a worker started from a blob URL, so bundle the worker as text.
await build({
  entryPoints: ['src/recognition/worker.ts'], outfile: 'vendor/recognition/worker.js.txt',
  bundle: true, minify: true, format: 'iife', platform: 'browser', target: 'es2022', loader: { '.ts': 'ts' },
});

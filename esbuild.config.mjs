import { build } from 'esbuild';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import postcss from 'postcss';
const notices = readdirSync('THIRD-PARTY-LICENSES').sort().map(name => readFileSync(`THIRD-PARTY-LICENSES/${name}`, 'utf8').replaceAll('*/', '* /')).join('\n\n');
await build({ entryPoints: ['src/main.ts'], bundle: true, external: ['obsidian', 'electron', '@codemirror/state', '@codemirror/view'], format: 'cjs', target: 'es2022', loader: { '.b64': 'text', '.css': 'text', '.html': 'text' }, banner: { js: `/*!\n${notices}\n*/` }, outfile: 'main.js', minify: true, logLevel: 'info' });

const scope = '.inkcommons-editor-host';
const css = postcss.parse(readFileSync('node_modules/@inkcommons/core/dist/styles.css', 'utf8') + '\n' + readFileSync('node_modules/@inkcommons/core/dist/timeline.css', 'utf8'));
css.walkRules(rule => {
  for (let parent = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return;
  }
  rule.selectors = rule.selectors.filter(selector => !/(^|[\s>+~,(])(?::root|html|body)(?=$|[\s>+~.#:[,(])/.test(selector)).map(selector => `${scope} ${selector}`);
  if (!rule.selectors.length) rule.remove();
});
// Adapt the editor styles to Obsidian. `ui-monospace` is Safari-only, so use the theme's code font.
// Drop the `vh` fallback before an equal `dvh` value (supported since Chromium 108 and Safari 15.4).
css.walkDecls(decl => {
  if (/^font(-family)?$/i.test(decl.prop)) decl.value = decl.value.replace(/\bui-monospace\b/g, 'var(--font-monospace)');
  const next = decl.next();
  if (next?.type === 'decl' && next.prop === decl.prop && /\dvh\b/.test(decl.value) && decl.value.replace(/(\d)vh\b/g, '$1dvh') === next.value) decl.remove();
});
const variables = `${scope} { --bg:#f4f6f9; --surface:#fff; --text:#1c2430; --muted:#5a6577; --border:#d6dce5; --accent:#1f5fbf; --accent-contrast:#fff; --danger:#b3261e; --focus:#ffb400; --sel:rgba(31,95,191,.15); --radius:8px; color-scheme:light; }`;
writeFileSync('styles.css', readFileSync('styles.base.css', 'utf8') + '\n' + readFileSync('src/cursive/typing.css', 'utf8') + '\n' + variables + '\n' + css.toString().trimEnd() + '\n');

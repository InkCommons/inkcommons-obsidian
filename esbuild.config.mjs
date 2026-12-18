import { build } from 'esbuild';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import postcss from 'postcss';
const notices = readdirSync('THIRD-PARTY-LICENSES').sort().map(name => readFileSync(`THIRD-PARTY-LICENSES/${name}`, 'utf8').replaceAll('*/', '* /')).join('\n\n');
await build({ entryPoints: ['src/main.ts'], bundle: true, external: ['obsidian', 'electron', '@codemirror/state', '@codemirror/view'], format: 'cjs', target: 'es2022', loader: { '.b64': 'text', '.css': 'text', '.html': 'text', '.txt': 'text' }, banner: { js: `/*!\n${notices}\n*/` }, outfile: 'main.js', minify: true, logLevel: 'info' });

const scope = '.inkcommons-editor-host';
// The core stylesheet covers the whole editor suite; Obsidian only bundles the drawing editor.
// Keep a selector only if each class it requires appears in main.js, or starts with a
// literal prefix such as `draw-` used to build class names. Classes inside :not(), :is()
// and :where() never make a selector required, so those selectors are left alone.
const tokens = new Set(readFileSync('main.js', 'utf8').match(/[A-Za-z_][\w-]*/g));
const prefixes = [...tokens].filter(token => token.endsWith('-') && token.length > 2);
const known = name => tokens.has(name) || prefixes.some(prefix => name.startsWith(prefix));
const stripOptional = selector => {
  let out = '', depth = 0;
  for (let i = 0; i < selector.length; i++) {
    const rest = selector.slice(i);
    const open = depth === 0 && /^:(?:not|is|where)\(/.exec(rest);
    if (open) { depth = 1; i += open[0].length - 1; continue; }
    if (depth) { if (selector[i] === '(') depth++; else if (selector[i] === ')') depth--; continue; }
    out += selector[i];
  }
  return out;
};
const used = selector => [...stripOptional(selector).matchAll(/\.(-?[A-Za-z_][\w-]*)/g)].every(([, name]) => known(name));
// The Obsidian review rejects :has, which invalidates selectors broadly. src/editor-state.ts
// sets these classes on the ancestor instead, with the same conditions.
const withoutHas = new Map([
  ['.draw-sheet:has(> .draw-stage:focus-visible)', '.draw-sheet.inkcommons-stage-focus-visible'],
  ['.draw-full .draw-body:has(> .draw-library:not([hidden])) .draw-scroll', '.draw-full .draw-body.inkcommons-library-shown .draw-scroll'],
  ['.draw-full .draw-body:has(> .draw-side:not([hidden])) .draw-scroll', '.draw-full .draw-body.inkcommons-side-shown .draw-scroll'],
]);
// Kept only because "diff" appears in translation keys: the drawing editor never creates a
// `.diff` element (the version comparison is not part of it).
const unused = new Set(['.diff del', '.diff ins']);
const css = postcss.parse(readFileSync('node_modules/@inkcommons/core/dist/styles.css', 'utf8') + '\n' + readFileSync('node_modules/@inkcommons/core/dist/timeline.css', 'utf8'));
css.walkRules(rule => {
  for (let parent = rule.parent; parent; parent = parent.parent) {
    if (parent.type === 'atrule' && /keyframes$/i.test(parent.name)) return;
  }
  const selectors = rule.selectors.filter(used).filter(selector => !unused.has(selector)).filter(selector => !/(^|[\s>+~,(])(?::root|html|body)(?=$|[\s>+~.#:[,(])/.test(selector))
    .map(selector => withoutHas.get(selector) ?? selector);
  const has = selectors.find(selector => selector.includes(':has('));
  if (has) throw new Error(`styles.css: replace :has in "${has}" with a class set by the plugin (see withoutHas).`);
  if (selectors.length) rule.selectors = selectors.map(selector => `${scope} ${selector}`);
  else rule.remove();
});
// Adapt the editor styles to Obsidian. `ui-monospace` is Safari-only, so use the theme's code font.
// Drop the `vh` fallback before an equal `dvh` value (supported since Chromium 108 and Safari 15.4).
css.walkDecls(decl => {
  if (/^font(-family)?$/i.test(decl.prop)) decl.value = decl.value.replace(/\bui-monospace\b/g, 'var(--font-monospace)');
  const next = decl.next();
  if (next?.type === 'decl' && next.prop === decl.prop && /\dvh\b/.test(decl.value) && decl.value.replace(/(\d)vh\b/g, '$1dvh') === next.value) decl.remove();
  // Keep only the `content` with alternative text (Chromium 77, Safari 17.4) over its plain fallback.
  else if (next?.type === 'decl' && decl.prop === 'content' && next.prop === 'content' && next.value.startsWith(decl.value + ' /')) decl.remove();
});
// The editor opens in an Obsidian modal and is never printed.
css.walkAtRules('media', atRule => { if (/^print$/i.test(atRule.params.trim())) atRule.remove(); });
// These selectors already outrank every competing rule in the Obsidian build. Report any new
// !important so it is reviewed rather than shipped.
const outranking = new Set([`${scope} .draw-palette`, `${scope} .read-only .toolbar`]);
css.walkDecls(decl => {
  if (!decl.important || decl.parent?.type !== 'rule') return;
  if (outranking.has(decl.parent.selector)) decl.important = false;
  else console.warn(`styles.css: review !important in "${decl.parent.selector}" { ${decl.prop} }`);
});
css.walkAtRules(atRule => { if (!atRule.nodes?.length && atRule.nodes !== undefined) atRule.remove(); });
const variables = `${scope} { --bg:#f4f6f9; --surface:#fff; --text:#1c2430; --muted:#5a6577; --border:#d6dce5; --accent:#1f5fbf; --accent-contrast:#fff; --danger:#b3261e; --focus:#ffb400; --sel:rgba(31,95,191,.15); --radius:8px; color-scheme:light; }`;
writeFileSync('styles.css', readFileSync('styles.base.css', 'utf8') + '\n' + readFileSync('src/cursive/typing.css', 'utf8') + '\n' + variables + '\n' + css.toString().trimEnd() + '\n');

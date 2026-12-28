// Runs the Obsidian community plugin review checks locally. Usage, from the repository root:
//   npm run review
// Source: eslint-plugin-obsidianmd (recommended config) with the public Core typings, as the
// review installs the public Core package. Stylesheets: stylelint with the rules behind the
// review's CSS findings. Any finding fails, except the accepted
// stylesheet findings listed in accepted.json, each with its reason.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { obsidian } from './stylelint.config.mjs';

const tools = dirname(fileURLToPath(import.meta.url));
const root = join(tools, '..', '..');
process.chdir(root);
const bin = name => join(tools, 'node_modules', '.bin', name);
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { stdio: 'inherit', ...options }).status ?? 1;

if (!existsSync(bin('eslint'))) execFileSync('npm', ['ci', '--prefix', tools, '--no-audit', '--no-fund'], { stdio: 'inherit' });

let failed = false;

// 1. Source, against the public Core typings.
console.log('\n▶ ESLint (eslint-plugin-obsidianmd)');
if (run(bin('eslint'), ['-c', join(tools, 'eslint.config.mjs'), '--max-warnings', '0', '.'], { env: { ...process.env, NODE_PATH: join(tools, 'node_modules') } })) failed = true;

// 2. Stylesheets shipped or vendored by the plugin.
console.log('\n▶ Stylelint');
const files = ['styles.css', 'src/cursive/typing.css'];
const report = spawnSync(bin('stylelint'), ['-c', join(tools, 'stylelint.config.mjs'), '--formatter', 'json', ...files], { encoding: 'utf8' });
const results = JSON.parse(report.stderr || report.stdout || '[]');
const accepted = JSON.parse(readFileSync(join(tools, 'accepted.json'), 'utf8'));
const used = new Set();
for (const result of results) {
  const file = relative(root, result.source);
  const lines = readFileSync(result.source, 'utf8').split('\n');
  for (const warning of result.warnings) {
    const line = lines[warning.line - 1]?.trim() ?? '';
    const match = accepted.findIndex(entry => entry.file === file && entry.rule === warning.rule && line.includes(entry.contains));
    if (match >= 0) { used.add(match); continue; }
    failed = true;
    // The review names the Obsidian release instead of its Chromium version.
    const text = warning.text.replace(`Chrome ${obsidian.chrome}`, obsidian.label);
    console.log(`${file}:${warning.line}:${warning.column}  ${text}`);
  }
}
accepted.forEach((entry, i) => {
  if (!used.has(i)) { failed = true; console.log(`accepted.json: no longer needed, remove: ${entry.file} ${entry.rule} "${entry.contains}"`); }
});
console.log(failed ? '\n✖ Review checks failed.' : `\n✔ Review checks passed (${used.size} accepted stylesheet findings).`);
process.exit(failed ? 1 : 0);

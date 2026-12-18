// Fails when the build changed a tracked generated file, so stale output is never committed,
// or when main.js reaches the 5 MB Obsidian Sync Standard limit (see AGENTS.md).
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
const files = ['styles.css'];
if (spawnSync('git', ['diff', '--quiet', '--', ...files]).status !== 0) {
  console.error(`✖ ${files.join(', ')} changed during the build. Review and stage the regenerated file.`);
  process.exit(1);
}
const limit = 5_000_000, size = statSync('main.js').size;
if (size >= limit) {
  console.error(`✖ main.js is ${size} bytes, over the ${limit} byte limit.`);
  process.exit(1);
}
console.log(`✔ main.js is ${size} bytes (limit ${limit}).`);

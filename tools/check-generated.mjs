// Fails when the build changed a tracked generated file, so stale output is never committed.
import { spawnSync } from 'node:child_process';
const files = ['styles.css'];
if (spawnSync('git', ['diff', '--quiet', '--', ...files]).status !== 0) {
  console.error(`✖ ${files.join(', ')} changed during the build. Review and stage the regenerated file.`);
  process.exit(1);
}

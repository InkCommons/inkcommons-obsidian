// Runs on `npm install`: enable the repository's git hooks (.githooks) in this clone.
import { spawnSync } from 'node:child_process';
if (spawnSync('git', ['rev-parse', '--git-dir']).status === 0) spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { stdio: 'inherit' });

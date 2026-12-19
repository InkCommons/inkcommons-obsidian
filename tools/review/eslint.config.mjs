// The Obsidian review's source checks. Run from the repository root: `npm run review`.
// eslint-plugin-obsidianmd 0.5.1: the review flags `globalThis` in src/recognition/worker.ts, which
// 0.6.0 exempts as worker code (obsidianmd/eslint-plugin#267). Upgrade when the review does.
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  // Build output, build scripts, generated JavaScript and tests are not plugin source. The vendored
  // typing.d.ts is: the review lints declaration files too.
  globalIgnores(['node_modules', 'tools', 'main.js', '*.mjs', 'vendor', 'tests', 'vitest.config.ts', 'src/cursive/typing.js']),
  ...obsidianmd.configs.recommended,
  { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: process.cwd() } } },
]);

// The Obsidian review's source checks. Run from the repository root: `npm run review`.
import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

export default defineConfig([
  // Build output, build scripts, vendored generated code and tests are not plugin source.
  globalIgnores(['node_modules', 'tools', 'main.js', '*.mjs', 'vendor', 'tests', 'vitest.config.ts', 'src/cursive/typing.js', 'src/cursive/typing.d.ts']),
  ...obsidianmd.configs.recommended,
  { languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: process.cwd() } } },
]);

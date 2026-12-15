import { build } from 'esbuild';
await build({ entryPoints: ['src/main.ts'], bundle: true, external: ['obsidian', 'electron'], format: 'cjs', target: 'es2021', outfile: 'main.js', minify: true, logLevel: 'info' });

import { build } from 'esbuild';
import { readdirSync, readFileSync } from 'node:fs';
const notices = readdirSync('THIRD-PARTY-LICENSES').sort().map(name => readFileSync(`THIRD-PARTY-LICENSES/${name}`, 'utf8').replaceAll('*/', '* /')).join('\n\n');
await build({ entryPoints: ['src/main.ts'], bundle: true, external: ['obsidian', 'electron'], format: 'cjs', target: 'es2022', loader: { '.b64': 'text', '.css': 'text' }, banner: { js: `/*!\n${notices}\n*/` }, outfile: 'main.js', minify: true, logLevel: 'info' });

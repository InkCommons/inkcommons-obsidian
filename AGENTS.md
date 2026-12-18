# Working on InkCommons for Obsidian

This guide applies to every contributor, human or AI agent. Read it before changing anything.

## Checks before every commit and push

Run the full check locally:

```sh
npm ci            # also enables the git hooks in .githooks
npm run check     # build, tests, Obsidian review checks, generated files up to date
```

`npm run check` runs:

1. `npm run build`: type check, `main.js` and the generated `styles.css`.
2. `npm test`: the Vitest suite.
3. `npm run review`: a local copy of the Obsidian community plugin review (`tools/review/`).
   - ESLint with `eslint-plugin-obsidianmd` (recommended config), with no errors and no warnings allowed.
   - Stylelint on `styles.css` and `src/cursive/typing.css`: browser support, duplicate properties, `!important`, `:has`.
4. `tools/check-generated.mjs`: fails if the build changed `styles.css`. Stage the regenerated file.

The `pre-commit` and `pre-push` hooks run `npm run check` and block the commit or push on failure. CI runs the same checks.

Rules:

- Never commit or push when `npm run check` fails. Never bypass the hooks with `--no-verify` or by changing `core.hooksPath`.
- Do not silence a finding with `eslint-disable` or `stylelint-disable` comments. Fix the code.
- `tools/review/accepted.json` lists the only stylesheet findings we accept, each with its reason. Add an entry only with the maintainer's agreement. The check fails when an entry is no longer needed, so remove it.
- The review installs the public `@inkcommons/core` package, without `vendor/core.patch`. `npm run review` lints against those public typings. Do not import types that only exist through the patch: declare them locally, as `src/extended-editor.ts` does for `MermaidRenderer`.
- After a release, compare the review findings on the release page with `npm run review`. If the review reports something the local checks missed, extend `tools/review/` in the same pull request as the fix.

## Obsidian guidelines

Follow the [plugin guidelines](https://docs.obsidian.md/Plugins/Releasing/Plugin+guidelines) and the [submission requirements](https://docs.obsidian.md/Plugins/Releasing/Submission+requirements+for+plugins). In particular:

- `minAppVersion` in `manifest.json` is 1.13.0. Do not use APIs newer than `minAppVersion`. Raise it only with the maintainer's agreement, and record each release in `versions.json`.
- Keep `main.js` under 5 MB (Obsidian Sync Standard limit). The release attaches `main.js`, `styles.css` and `manifest.json` only.
- Prefer Obsidian helpers: `createEl`/`createDiv`, `activeDocument`/`activeWindow` for popout windows, the declarative settings API.

## Repository map

| Path | Content |
| --- | --- |
| `src/` | Plugin source. `src/cursive/` is vendored from `inkcommons-plugin`. `src/paper.ts` is a verbatim copy of Core's `src/paper.ts` from `vendor/core.patch`, checked by `tests/paper.test.ts`, until the dependency pin includes it. |
| `vendor/core.patch` | Changes applied to `@inkcommons/core` before the build (`prepare-preview.mjs`). |
| `vendor/mermaid/` | Isolated Mermaid renderer frame; the page ships compressed in `main.js`. |
| `vendor/recognition/` | Handwriting recogniser (WebAssembly) built by `rebuild.sh` from a pinned InkCommons Recognition revision; ships compressed in `main.js`. Model files are downloaded on consent, never committed. |
| `esbuild.config.mjs` | Bundles `main.js`, generates `styles.css` from `styles.base.css`, `typing.css` and the Core editor styles. |
| `tools/review/` | Local Obsidian review checks, with their own dependencies (TypeScript 6 for `typescript-eslint`). |
| `.githooks/` | `pre-commit` and `pre-push` hooks. |

## Attribution

End every commit message with exactly this line:

```text
Assisted-by: AI
```

Do not add `Co-Authored-By` lines, model names or "Generated with" footers to commits or pull request descriptions. Pull request descriptions end with the same `Assisted-by: AI` line.

## Language

English for code, comments, documentation, commits and pull requests.

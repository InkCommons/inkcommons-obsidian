# Drawing editor build

Run `npm ci`, `npm test` and `npm run build` with Node.js 24 and Git. The three release assets are main.js, styles.css and manifest.json. The build does not depend on sibling repositories.

- The preparation step applies [the Core source changes](../vendor/core.patch) from 8f54eb2 and the highlighter compositing of Core 15cbd18 (InkCommons/inkcommons-core#18) to the locked f9da9e5 dependency and rebuilds the host editor in node_modules. It checks for a clean patch or an already patched tree. Run npm ci to reset dependencies. The regular plugin package continues to supply the shared replay and SVG checks.
- [The isolated Progressive Web Office renderer](../vendor/mermaid/) includes its adapter, declarations and frame source. Copyright 2026 Progressive Web Office contributors. See the [AGPL-3.0-or-later terms](../THIRD-PARTY-LICENSES/pwo-renderer.txt). The Obsidian adapter disables standalone URL loading. The HTML assembly in [prepare-preview.mjs](../prepare-preview.mjs) combines the frame with the [MIT-licensed Mermaid engine](../THIRD-PARTY-LICENSES/mermaid.txt) from the npm lock. The build and adapter both check the exact SHA-256 of the resulting page.
- The sandbox accepts a limited flowchart grammar with simple nodes and arrows. It blocks network resources before parsing. A restrictive host policy can make rendering unavailable. There is no network or main-document fallback. An existing diagram retains its previous preview while editing a draft.

The editor was exercised in Obsidian 1.15.1 on Linux. Use a disposable vault to test other platforms. Check keyboard input in Live Preview, both InkML files in Reading view and image and diagram editing in the field notebook.

## Mermaid 12.4.1

The renderer hash covers the complete HTML document, including the script hashes in its content security policy. Before updating the pinned digest, render a two-node flowchart in the isolated browser frame. Check that the labels and arrow survive Core validation and image decoding. Verify that an external image is refused, no external request is sent, cancellation removes the frame, and a one-byte change to the page returns `unavailable`. Keep the dependency notices with the bundle.

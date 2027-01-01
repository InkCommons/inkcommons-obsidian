# Changelog

## [Unreleased]

- Read selected strokes as a formula (experimental, with **Formula reading**): **Select formula strokes…** next to **Read formula** in the sketch menu and the context menu of InkML sketches opens the drawing. Draw a loop around the strokes, click or tap strokes, or use the arrow keys, Space and Ctrl+A; a formula stored in the drawing by another InkCommons app is dashed and selected whole. **Read formula** in the selection reads only those strokes and asks before the first download; **Cancel**, Escape or closing the window reads and downloads nothing. If the chosen strokes changed before the reading starts, nothing is read and a notice asks to select them again; the next selection starts from the previous strokes. **Read formula** in the menu still reads the whole sketch. In a reading, hovering a stroke or moving to it with the arrow keys now marks its symbol's strokes and button, and a click, a tap or Enter chooses that symbol. Obsidian's MathJax keeps no symbol attributes, so the rendered formula is not linked back to the ink, and no MathML renderer is added.
- Pin InkCommons Core `7702c68` and the shared InkCommons plugin `cf56eb1`, which adds stroke selection, ink-to-symbol highlighting and MathML for corrected readings. **Edit drawing** now saves a drawing that holds maths regions (an `inkcommons-math` annotation, written by another InkCommons app) instead of refusing it: the regions follow their strokes when strokes are added, removed or reordered, a region whose strokes changed keeps its other strokes and drops its stored reading, and a region with no stroke left is removed. A drawing with a later or malformed annotation still cannot be edited. main.js grows from 4.94 MB to 4.97 MB (4,943,658 to 4,969,712 bytes), nearly all from the shared plugin.
- Insert a formula reading in the note (experimental, with **Formula reading**): **Edit LaTeX** below the reading opens a LaTeX field filled with the selected, possibly corrected, reading, with a live preview by Obsidian's MathJax in the same window, popout windows included, and MathJax's error when it cannot render. **Insert** (or Ctrl+Enter) adds the equation after the occurrence of the sketch that was read: `$$…$$` on new lines after a sketch alone on its line or a block, ` $…$` after a sketch linked within a line. In an open note it is one change that Undo reverts. Nothing is inserted if the note, the sketch, the vault or the reading changed since the formula was read; an insertion is made at most once and never retried. Cancel, Escape, focus loss, closing the window and a change of the note insert nothing and leave the ink unchanged. Only the LaTeX is written: edited equations are not linked to strokes. No equation editor library is added: main.js grows from 4.93 MB to 4.94 MB (13 kB).
- Read a handwritten formula (experimental, off by default): turn on **Formula reading (experimental)** to add **Read formula** to the menu of InkML sketches. The M8.17b maths research preview reads the sketch locally; the reading is rendered with Obsidian's MathJax beside the strokes, in popout windows too, or shown as LaTeX when MathJax cannot render it. Choose a symbol to highlight its strokes and correct it with one of its alternatives, undo a correction, or pick another reading. Strokes that belong to no symbol are dashed. Readings stay in memory and are never written to the sketch or the note. The reader files (1.7 MB, `math.wasm` from the InkCommons website and the models from Hugging Face) are downloaded once after you agree, checked against pinned sizes and SHA-256 digests, and never bundled. main.js grows from 4.88 MB to 4.93 MB.
- Recognise handwriting with the M2.9 research preview model (Hugging Face revision `m2.9-preview`, `de5948a`). It reads strokes written late much better in synthetic tests: the bar of a 5 or a 7 added after the digit, accents, dots and cedillas added after the word, and the first character of a line; handwritten numbers improve the most. Real words are not clearly better: check the text before using it. Only the weights change (1.0 MB, new pinned SHA-256 digest); the alphabet and the French, English and maths language models already downloaded for `m2.8-preview`, `m2.7g-preview` or `m2.7b-preview` are reused without downloading them again.
- Highlighter strokes are drawn below the ink, live while drawing and after, in the editor and in every preview of a drawing, instead of covering the ink until sent to the back. A pen highlighter's width follows the pressure. The stored order of strokes is unchanged. SVG drawings saved before stay editable and are saved with the new order once edited. InkML marks highlighter traces with a `highlighter` brush property. The change comes from Core 15cbd18 through `vendor/core.patch`.
- Cursive typing: acronyms, identifiers and units such as LED, TP1, 5V and °C keep plain capitals, and capitals in numbers such as 5V match the digits' height. The vendored typing module and styles come from InkCommons plugin `130ed4b`, which runs InkCommons Cursive 4a22591.
- Pin InkCommons Core `ffc553e` and the shared InkCommons plugin `9c943e0`, which adds optional local formula reading. Core now contains every change of `vendor/core.patch`, which is removed: the build and `npm run review` use the published Core package, and `src/paper.ts` re-exports Core's paper module. The drawing editor gains the 0.5 and 1 sketch widths (a sketch still starts at 2) and records the pressure and tilt of a pen that the system reports as a mouse. Seyès paper shows clearer main lines and a stronger margin. main.js grows from 4.67 MB to 4.88 MB.
- Fix the source warnings of the Obsidian review on 0.8.1: the recognition worker uses its own `self` instead of `globalThis`, and the vendored cursive typings no longer declare `elementDefaults` only for its type. `npm run review` now uses the review's eslint-plugin-obsidianmd 0.5.1 and lints `typing.d.ts`. No change in behaviour.

## [0.8.1] - 2026-12-19

- Choose the **Drawing theme** of the drawing editor and of drawings in notes: Light (the default, also after an upgrade), Dark or Auto, which follows Obsidian's theme. It applies to the editor's sheet, paper, ink and toolbars, the simple ink editor, and previews in reading view, Live Preview, inline InkML, `inkcommons` blocks and links. Dark shows the sheet through the filter of Core's dark paper: black ink shows white, other colours keep their hue with their lightness turned round, and embedded pictures keep their colours. The stored ink and exported pictures never change. Auto follows theme changes, and changing the setting updates open editors and notes without a reload.
- Recognise handwriting with the M2.8 research preview model (Hugging Face revision `m2.8-preview`, `9bb76c0`). It reads ink with pen lifts inside words, letters written separately and mouse-like strokes much better in synthetic tests. Real handwriting is still read imperfectly: check the text before using it. Only the weights change (1.0 MB, new pinned SHA-256 digest); the alphabet and the French, English and maths language models already downloaded for `m2.7g-preview` or `m2.7b-preview` are reused without downloading them again.
- Fix the stylesheet warnings of the Obsidian review: no more `:has` and no partially supported `text-decoration`. The drawing editor's focus ring and panel spacing, and the theme sizing kept on lines with an embedded widget in cursive typing, now follow classes the plugin sets, with the same behaviour. When cursive typing paints link labels, their underline is drawn under the link in the link colour, continuous under descenders and about a pixel lower than before. `npm run review` now checks against Obsidian 1.11.4 (Chromium 142) and reports these warnings as the review does.

## [0.8.0] - 2026-12-18

- Choose the paper behind sketches: blank, squares, ruled lines, Seyès ruling with an optional margin line, or a dot grid, with spacing in millimetres. The grid setting becomes the default paper: 5 mm squares, or blank paper if the grid was hidden.
- Choose the paper of a sketch from the drawing editor's paper menu. SVG drawings store it in their metadata; the paper chosen for an InkML file is remembered in the plugin data.
- Show the paper behind sketches in reading view and Live Preview (**Show paper in notes**). It is on for new installations and off after an upgrade. The paper never changes the ink or exported pictures.
- Copy the text of a handwritten InkML sketch with **Copy recognised text**, from the sketch menu, the context menu, the clipboard button or the new command for the sketch at the cursor. Strokes are split into lines, and each line is recognised locally by the bundled InkCommons recogniser (WebAssembly, a5406ee). Low-confidence and unread lines are reported, and empty results are never copied.
- Turn on **Recognition debug view** to add **Debug recognition** to the sketch menu. It shows how each line was read: line and letter boxes over the ink, late accents, dots and bars with an arrow to their letter, the network frames, and the candidates with their score terms.
- Choose the recognition language (French or English), the output type (Automatic, Text, Number, Alphanumeric or Inline maths) and how delayed marks are read in **Settings → InkCommons → Handwriting recognition**.
- On first use, and only after you confirm, download the M2.7b research preview model (1.0 MB) and the language model of the chosen language (2.6 to 3.9 MB) from Hugging Face at a pinned revision. Every file is checked against a pinned SHA-256 digest and stored in the plugin folder. No ink leaves the device.
- Read Inline maths and Alphanumeric with a maths language model (InkCommons Recognition a5406ee, model revision `m2.7g-preview`). It is downloaded only the first time one of these output types is used, after you confirm: 2.8 MB, checked against a pinned SHA-256 digest. Number, Automatic and Text are unchanged. Model files already downloaded for `m2.7b-preview` are reused when their digests match.
- main.js grows by about 0.5 MB, to 4.6 MB, with the compressed recogniser and the debug view.

## [0.7.1] - 2026-12-17

- Require Obsidian 1.13.0 or later. Settings use Obsidian's declarative settings API.

## [0.7.0] - 2026-12-16

- Choose cursive independently for paragraphs, list items, tasks, block quotes, headings, tables, callouts and footnotes. All eight switches default to on when cursive is enabled.
- Display handwriting in Live Preview headings, rendered callouts and table cells. Focused cells use the native editor.
- Keep cursive words visibly separated in table cells, including on wrapped lines.
- Reduce main.js from 7.3 MB to 3.9 MB so Obsidian Sync Standard can sync it. The isolated Mermaid renderer ships compressed and is unpacked and verified on first use.
- List InkCommons settings in Obsidian's settings search (1.13 or later). Older versions keep the same settings page.
- Use the theme's monospace font in the drawing editor.
- Ship only the drawing editor's styles: styles.css drops from 239 KB to 40 KB, without !important rules.

## [0.6.0] - 2026-12-16

- Animate typed words in Live Preview with five handwriting styles. Cursive typing is optional and leaves Markdown unchanged.
- Choose a right-handed or left-handed pen cursor, writing speed, ornate capitals and timing for accents, dots and t bars.
- Draw numbers, decimal amounts and common symbols. Keep links clickable and optionally handwrite their labels. Recalculate word spacing when the style changes.
- Insert and annotate local PNG and JPEG images. Create and edit simple Mermaid flowcharts in a local, isolated renderer. Keep images, diagrams and ink together in editable SVG drawings.

## [0.5.7] - 2026-12-16

- Share replay, rendering, and SVG checks with the InkCommons plugin package.
- Store editor preferences and remembered signatures in Obsidian plugin data instead of browser storage. Previously stored browser preferences and signatures are not imported.
- Use Obsidian confirmation dialogs and improve support for popout windows.
- Build and attest release assets in GitHub Actions.

## [0.5.6] - 2026-12-16

- Restore actions to remove a standard sketch link, optionally moving its file to the trash after confirmation.
- Support these actions in reading view and Live Preview, while refusing stale note or attachment changes.

## [0.5.5] - 2026-12-16

- Show standalone InkML links in Live Preview, exposing the link when its line is selected.
- Hide standalone sketch filenames by default, with a setting to show them.
- Render the initial replay frame once and display a loading indicator while reading a sketch.

## [0.5.4] - 2026-12-16

- Crop InkML previews around the strokes by default, with configurable margin and an option to keep the canvas frame.
- Insert new sketches as standard Obsidian or Markdown links according to the user’s preferences.
- Preview and edit supported composite SVG drawings referenced by links.
- Keep a separate SVG copy when adding objects to a linked or inline InkML sketch.

## [0.5.3] - 2026-12-16

- Preview and replay InkML referenced by standard Markdown or Obsidian links.
- Render InkML XML in fenced `inkml` blocks, with safe editing for supported files.
- Add both formats to the example vault.

## [0.5.2] - 2026-12-16

- Add a sample vault with a pressure-sensitive handwriting example.
- Add screenshots and an animated replay to the README.

## [0.5.1] - 2026-12-16

- Load editor styles from the plugin stylesheet, scoped to the editor.
- Update a dependency to address a ZIP parsing advisory.

## [0.5.0] - 2026-12-16

- Prepare the first community release; require Obsidian 1.6.6 or later.
- Reject active or externally referenced SVG content before editing or flattening.

## [0.4.0] - 2026-12-15

### Added

- Expand the advanced drawing canvas in every direction while preserving coordinates.
- Configure a nominal grid spacing, 5 mm by default.
- Select a highlighter color and opacity from the drawing toolbar.

### Fixed

- Match preview and editor proportions and show pressure-sensitive ink consistently.

## [0.3.1] - 2026-12-15

### Changed

- Use compact icon controls and a menu for drawing actions.
- Add a ribbon icon to create a sketch in the active note.

## [0.3.0] - 2026-12-15

### Added

- Advanced drawing editor with custom colors, highlighting, shapes and text using the shared core.
- Explicit timing flattening with ask, copy or replace settings.
- Icons for replay and drawing actions.

### Changed

- Composite drawings save as editable SVG with embedded ink; the original InkML is kept when converting.

## [0.2.2] - 2026-12-15

### Fixed

- Offer note block removal and optional file deletion for every sketch, including sketches with strokes, using buttons or the context menu.

## [0.2.1] - 2026-12-15

### Changed

- Document BRAT installation and correct the plugin description.

## [0.2.0] - 2026-12-15

### Added

- Play, pause, reset and seek through a sketch using recorded timing when available.
- Save empty sketches and offer to remove their note block, with an optional file deletion.
- Choose the Obsidian attachment location, a vault folder, or a folder relative to each note.

## [0.1.0] - 2026-12-15

### Added

- Create and edit freehand InkML sketches from notes.
- Capture available pen pressure, tilt and stroke timing.
- Display previews in InkCommons code blocks and detect concurrent edits.

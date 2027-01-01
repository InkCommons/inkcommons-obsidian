# InkCommons for Obsidian

Create handwritten sketches in an Obsidian note with a pen, mouse, or touch. Requires Obsidian 1.13.0 or later. Try it in a sample vault before using it with important notes.

[InkCommons website](https://inkcommons.github.io/) · [InkCommons for Obsidian](https://inkcommons.github.io/obsidian/) · [Obsidian Community listing](https://community.obsidian.md/plugins/inkcommons)

## What’s new in 0.7.0

- Choose cursive separately for paragraphs, list items, tasks, block quotes, headings, tables, callouts and footnotes. Live Preview now handwrites headings, rendered callouts and table cells.
- Find InkCommons options in Obsidian’s settings search (Obsidian 1.13 or later).
- The plugin file is about half its previous size, so Obsidian Sync Standard can sync it.

[Watch the demo](https://inkcommons.github.io/obsidian/#demo) · [Download the demo vault](https://github.com/InkCommons/inkcommons-example-vault/releases/download/field-notebook-1/InkCommons-Field-Notebook.zip) · [Report an issue](https://github.com/InkCommons/inkcommons-obsidian/issues)

Open the demo vault as a separate vault and [install InkCommons](#install). Try typing in a new note, then open **03 LED indicator** in Reading view and click the pencil. Expand **More tools**, use Select to pick the diagram, then click **Mermaid**. Use **Insert image** to add a local bitmap.

The six greetings in the film are prerecorded InkML strokes. Live typing supports Latin handwriting. Unsupported characters keep the regular font. Mermaid runs locally in an isolated frame and supports simple flowcharts. Composite SVG drawings have static previews.

## See it in action

Draw with pressure-sensitive strokes, then replay how they were made:

![Animated replay of a handwritten ink sketch with varying stroke width](docs/images/pressure-replay.gif)

The animation uses the plugin's replay renderer; the playback bar is illustrative. The example uses simulated pressure values, not a recording from a physical pen.

![Drawing editor showing a pressure-sensitive sketch on a grid](docs/images/drawing-editor.png)

The editor shown above is running in a browser. Download the [example vault](https://github.com/InkCommons/inkcommons-example-vault) to try the same sketch in Obsidian. Download or clone that repository, open it as a vault, and install and enable InkCommons in **Settings → Community plugins**.

To add the sketch to an existing vault, copy [pressure-demo.inkml](https://github.com/InkCommons/inkcommons-example-vault/blob/main/pressure-demo.inkml) to your vault and insert a link to it:

```markdown
[Pressure demo](pressure-demo.inkml)
```

## Install

Open [InkCommons in the community directory](https://community.obsidian.md/plugins/inkcommons) or search for **InkCommons** in **Settings → Community plugins**. Install and enable it. If you pinned a test version in BRAT, remove the pin before switching to stable updates.

### Manual installation

Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/InkCommons/inkcommons-obsidian/releases/latest) into your vault’s `.obsidian/plugins/inkcommons/` directory, then enable **InkCommons** in **Settings → Community plugins**. Restart Obsidian if the plugin does not appear.

### Optional updates with BRAT

1. In Obsidian, enable community plugins, install **BRAT** (version 1.1.0 or later), and enable it.
2. Open the command palette and run **BRAT: Add a beta plugin for testing**.
3. Enter `InkCommons/inkcommons-obsidian` and choose **Latest version** to track future releases.
4. Enable **InkCommons** in **Settings → Community plugins**. Use BRAT to check for updates.


## Create and edit

1. Open a Markdown note in editing mode and place the cursor where the sketch should appear.
2. Click the pencil icon in the left ribbon, or run **InkCommons: Create handwritten sketch** from the command palette.
3. Draw, choose a color and width if needed, and press **Done**. Canceling discards unsaved work.
4. Open reading view or live preview to see the sketch and its compact controls. The pencil opens the drawing editor; the menu offers the simple ink editor and other actions. Use the play, pause, reset icons and slider to replay or seek through an InkML sketch. The drawing editor offers colors, highlighting, shapes and text. If a sketch gains non-ink objects, it is saved as an editable SVG with embedded ink, and the original InkML is kept.

Sketches are stored as InkML attachments. In **Settings → InkCommons**, choose the Obsidian attachment location (the default), a specific vault folder, or a folder relative to each note. Leave the folder field empty to use the vault root or the note’s folder, respectively. Missing folders are created when saving. Changing this setting does not move existing files. The plugin inserts a normal Obsidian or Markdown link, following your Obsidian link settings. Existing `inkcommons` blocks remain supported. Obsidian can update ordinary links when attachments are moved or renamed. The files remain in the vault and are not sent to a service.

The full InkML serializer records stroke-local timing and, when supplied by a pen, pressure and tilt. Playback preserves recorded pauses within a recording session. Separate sessions and strokes without a shared clock play one after another; if usable timing is missing, playback uses approximate timing. The InkML preview uses the same stroke renderer as the drawing editor, including available pressure data. Composite SVG drawings display in full; their replay is not yet available. Sketches created by this plugin are editable; arbitrary InkML and external modifications are rejected to avoid silently discarding unsupported information. Full Ardoisix interoperability is not yet verified. An empty sketch can be saved and displays a warning. Sketches using an `inkcommons` block offer a menu and a context menu to remove the block, optionally deleting the attachment after confirmation. Other notes may also refer to the file. If an attachment changes while being edited, saving is refused. If the note changes after the attachment is created, the plugin reports the unlinked file rather than deleting it.

## Other InkML references

An ordinary Markdown link such as `[Sketch](pressure-demo.inkml)` or an Obsidian link such as `[[pressure-demo.inkml]]` shows a preview and replay controls in reading view. Links to supported InkCommons composite SVG drawings show a static preview and editor. The link remains in the note, and Obsidian resolves it relative to the note. Standalone InkML links also show a preview in Live Preview; select the link line to edit its Markdown. A standalone filename is hidden by default when its preview loads. Turn on **Show sketch filenames** in **Settings → InkCommons** to show it. Links with custom labels or surrounding text remain visible. An `inkml` fenced code block can also contain the InkML XML directly; it is rendered without a separate attachment. Open the example vault for both forms.

InkCommons can edit drawings in these forms when their contents can be rewritten safely. Other valid InkML is shown as a read-only preview because editing could discard unsupported data. When shapes or text are added while editing an InkML link or inline block, the composite drawing is saved as a separate SVG attachment; add its link to the note. The original ink is kept. For linked sketches, use the actions menu or context menu to remove the link, optionally moving the attachment to the trash after confirmation. Other notes may still refer to that file. Timing flattening and automatic SVG conversion remain available for `inkcommons` attachment blocks.

## Copy recognised text

Use **Copy recognised text** to copy what the InkCommons recogniser reads in an InkML sketch. It is in the sketch menu and the context menu, and the clipboard button next to the pencil does the same. The **Copy recognised text of the sketch at the cursor** command works with the cursor in an `inkcommons` block, in an `inkml` block or on a link to a sketch.

The plugin splits the strokes into lines, recognises each line and copies the lines top to bottom, one per line. Strokes are on the same line when their heights overlap by at least half of the shorter stroke, directly or through other strokes. Dots, accents and short bars join the line of the nearest stroke. A notice shows the start of the copied text. It also names any line read with low confidence: below 50% of the probability shared by the best four readings. Lines where nothing was recognised are left out and named. When nothing is recognised, or recognition fails, the clipboard is not changed. SVG drawings contain no pen strokes and cannot be recognised.

In **Settings → InkCommons → Handwriting recognition**, choose:

- the **Recognition language**, French or English. It follows Obsidian's language until you choose one;
- the **Recognised output**: Automatic (the default), Text, Number, Alphanumeric or Inline maths. Number, Alphanumeric and Inline maths read characters without the dictionary or language model;
- how to read **Delayed marks**, the dots, accents and bars written after a word. By default they are moved after their letter, as on the InkCommons website.

Turn on **Recognition debug view** (off by default) to add **Debug recognition** to the sketch menu and the context menu of InkML sketches. It reads the sketch with the same settings and shows how each line was read, without copying anything: a dashed box per line and a coloured box per letter over the ink, accents, dots and bars written late with an arrow to the letter they were read with, the network frames of each line, and the best readings with their score terms (optical, language model, word and letter bonuses). Point at a letter or a frame, or use the frame slider, to highlight its ink. The view is meant for troubleshooting and for understanding the recogniser.

The recogniser is a research preview: check the text before using it.

### Network use

Recognition needs model files that the plugin does not bundle. The first time you copy recognised text in a language, InkCommons asks before downloading them from the [InkCommons/inkcommons-recognition-preview](https://huggingface.co/InkCommons/inkcommons-recognition-preview) repository on Hugging Face, at revision `m2.9-preview` (`de5948a`):

- the model and its alphabet, 1.0 MB;
- the 4-gram language model of the chosen language: 3.9 MB for French, 2.6 MB for English;
- only when the output type is Inline maths or Alphanumeric, the maths language model, 2.8 MB, shared by both languages. InkCommons asks again before downloading it, and lists it with its size.

Files already downloaded for an earlier revision (`m2.8-preview`, `m2.7g-preview` or `m2.7b-preview`) are reused when they are identical: InkCommons checks their digests and moves them to the new folder instead of downloading them again. Only the model weights changed in `m2.9-preview`, so the alphabet and the language models are not downloaded again.

Apart from the formula reader below, this is the only network access of the plugin. Nothing is downloaded if you cancel. Each file is checked against a SHA-256 digest pinned in the plugin, and a file that does not match is not saved. The files are stored in `.obsidian/plugins/inkcommons/recognition/` in your vault and reused afterwards; delete that folder to remove them. Recognition then runs locally in a worker with the bundled WebAssembly recogniser. Your ink and the recognised text never leave the device. The model files are released under the MIT licence and credit the PluColl dataset (L. Schomaker et al., NICI/HP 1994, CC BY 4.0); see the model page for details.

## Read a handwritten formula (experimental)

Turn on **Formula reading (experimental)** in **Settings → InkCommons → Handwriting recognition** (off by default). **Read formula** then appears in the sketch menu and the context menu of InkML sketches. It reads all the strokes of the sketch as one formula with the [M8.17b maths research preview](https://github.com/InkCommons/inkcommons-recognition/blob/main/docs/models/m8.17b-math-preview.md) and opens the reading beside the handwriting:

- the strokes stay visible above the reading, rendered with Obsidian's MathJax in the window that shows the sketch, popout windows included. When MathJax cannot render it, the LaTeX is shown as text;
- each symbol is a button: choose one to highlight its strokes and see the reader's alternatives for it, then pick an alternative to correct the symbol. The rendering follows; **Undo correction** steps back. Strokes that belong to no symbol are dashed. When the reader found several readings, choose another one from the list;
- the ink leads to its symbols too: hover a stroke, or move between strokes with the arrow keys once the drawing has the focus, to mark the strokes and the button of its symbol; click or tap the stroke, or press Enter, to choose that symbol. Obsidian's MathJax keeps no link between the rendered formula and the ink, so the rendering itself is not marked;
- the buttons and the list work with the keyboard and with touch; touch screens get larger buttons.

The reading stays in memory: nothing is written to the sketch, nothing is written to the note unless you insert it, and closing the window drops it. Reopening reads the sketch again. The model reads the 118 symbols of the `inkcommons-math/1` vocabulary only; a reading in another vocabulary is reported as unsupported. This is a research preview: check the reading.

### Read selected strokes

When a sketch holds more than one formula, or text around it, choose **Select formula strokes…** next to **Read formula**. The drawing opens on its own: draw a loop around the strokes of the formula (a stroke is taken when at least half of it is inside), click or tap strokes to add or remove them, or give the drawing the focus and use the arrow keys, Space to select a stroke and Ctrl+A (⌘+A on macOS) to select all. Hold Shift while drawing a loop to add to the selection. A formula stored in the drawing by another InkCommons app is dashed and can only be selected whole. **Read formula**, or Enter, reads only the selected strokes, as **Read formula** in the menu reads the whole sketch: the first time, InkCommons asks before downloading the reader. **Cancel**, Escape or closing the window reads and downloads nothing.

If the selected strokes change before the reading starts, for instance from another window or a sync, nothing is read and a notice asks you to select them again. The next selection of the same sketch starts from the strokes you chose last. **Read formula** in the menu still reads every stroke of the sketch.

### Edit and insert the equation

Choose **Edit LaTeX** below the reading. A LaTeX field opens, filled with the selected reading and your corrections, with a live MathJax preview in the same window. When MathJax cannot render the LaTeX, the preview says why and shows the LaTeX; you can still insert it as typed. Press **Insert**, or Ctrl+Enter (⌘+Enter on macOS), to insert the equation in the note:

- after a sketch that stands on its own line (a link alone on its line, an `inkml` block or an `inkcommons` block), as a display equation on new lines, separated by blank lines:

  ```markdown
  ![[formula.inkml]]

  $$
  \frac { a } { b }
  $$
  ```

- after a sketch linked within a line of text, as an inline equation: `see [formula](formula.inkml) $\frac { a } { b }$ here`. Line breaks become spaces.

Inside a block quote or a callout, the equation keeps the `>` prefix. InkCommons adds the `$$` or `$` delimiters: LaTeX with an unescaped `$` sign is refused. The equation goes after the occurrence of the sketch that you read, even when the note shows the same sketch more than once. In an open note it is a single change that **Undo** reverts.

The equation is inserted at most once, and only if nothing changed since the formula was read: the note (any edit, even one undone since), the sketch, the vault and the reading itself (a correction or Undo correction while you edit ends the edit). Otherwise nothing is inserted and a notice says why; read the formula again. If a write fails midway, InkCommons says the equation may have been inserted and never tries again: check the note. **Cancel**, Escape, moving the focus to another control, the window losing focus, closing the window or a change of the note end the edit: nothing is inserted and the ink stays as it is. Only the LaTeX is written to the note. The sketch is never changed and no link between symbols and strokes is stored.

The first time, InkCommons asks before downloading the reader, 1.7 MB, and lists each file: the maths WebAssembly module `math.wasm` (776 kB) from the InkCommons website (inkcommons.github.io), and the pair and context models, their alphabets and the LaTeX prior from the [InkCommons/inkcommons-recognition-preview](https://huggingface.co/InkCommons/inkcommons-recognition-preview) repository on Hugging Face, at revision `5680451`. None of them ships in the plugin. Each file is checked against the size and SHA-256 digest pinned in the shared InkCommons plugin, and a file that does not match is not saved. The files are stored in `.obsidian/plugins/inkcommons/formula/m8.17b-math-preview/` and reused offline; delete that folder to remove them. Reading runs locally on the device: your ink never leaves it.

## Development

Node.js 22 or later is required. Run `npm ci`, `npm test`, and `npm run build`. The build creates `main.js` in the project directory. Install `main.js`, `manifest.json`, and `styles.css` as above. InkCommons code is covered by [LICENSE](LICENSE). The bundled PWO diagram renderer includes AGPL-3.0-or-later components. Mermaid uses the MIT license. See [build notes](docs/mermaid-development.md) for the separate diagram renderer, its license and the source build. The handwriting recogniser in `vendor/recognition/` is built from a pinned InkCommons Recognition revision with `vendor/recognition/rebuild.sh` (MIT, Rust dependency notices in `THIRD-PARTY-LICENSES/`). The build checks its SHA-256 digest and ships it compressed in `main.js`; it is unpacked on first use.

## Flatten timing

Use **Flatten timing** in the sketch menu to remove recorded timing. In **Settings → InkCommons**, choose to ask each time, create a copy, or replace the original. Copy mode inserts a second block and keeps the original; if the note changes, the copy is kept as an unlinked file and its location is reported.

## Canvas

In **Settings → InkCommons**, enable **Crop ink previews** to fit an InkML preview around its strokes and set the **Preview margin**. Cropping affects only the preview: drawing coordinates and files stay unchanged. Disable it to display the original canvas. Composite SVG drawings retain their existing frame.


The drawing editor grows the canvas when you draw near an edge or pan beyond it with the hand tool. Ink coordinates are preserved in all directions, within a practical limit of ±100,000 drawing units. Empty space outside the ink is recomputed when an InkML sketch is reopened.

Select the highlighter in the drawing toolbar, choose a color, and adjust its opacity with the slider.

## Paper

Sketches can be drawn on blank paper, squares (5 mm by default), ruled lines, Seyès ruling (French "grands carreaux": 8 mm squares crossed by three thin lines every 2 mm, with a margin line) or a dot grid.

- In **Settings → InkCommons → Paper**, choose the default paper. Set the spacing of squares and dots, ruled lines and Seyès squares in millimetres, and whether ruled and Seyès paper have a margin line. Millimetres use the CSS reference of 96 pixels per inch; they are not calibrated physical measurements on every screen. The squares spacing is also the snap step.
- In the drawing editor, use the paper menu of the toolbar to choose the paper of the current sketch. Press G to show or hide the paper. The paper of an SVG drawing is saved in the drawing's metadata. InkML files keep only the ink: InkCommons remembers the paper chosen for an InkML file in its plugin data, follows renames and forgets deleted files. Choosing the default paper again makes the sketch follow the default.
- Turn on **Show paper in notes** to display the paper behind sketches in reading view and Live Preview. The paper is a separate layer under the ink and is never saved into the ink or the exported pictures. Previews use the drawing theme, as the editor does.

Upgrading from 0.7 keeps your grid as the 5 mm squares default (or blank paper if you had hidden the grid). **Show paper in notes** starts off after an upgrade, so notes look as before, and on for new installations.

## Drawing theme

In **Settings → InkCommons → Drawings → Drawing theme**, choose **Light** (the default), **Dark** or **Auto (follow Obsidian)**. The theme applies to the drawing editor (sheet, paper, ink and toolbars), the simple ink editor and the drawings in notes: reading view, Live Preview, inline `inkml` blocks, `inkcommons` blocks and links to drawings. With Light, the sheet stays white even in a dark Obsidian theme. Auto changes with Obsidian's theme, and changing the setting updates open editors and notes without reloading.

Dark is a display filter, the one the InkCommons Core editor uses for dark paper: white paper turns black, black and very dark ink turn white or very light, and other colours keep their hue with their lightness turned round (dark red shows light red). The stored ink, the files and the pictures exported from the editor never change, and the colour palette shows each colour as it will be drawn. Pictures placed in a drawing keep their own colours.

## Cursive typing

Enable **Settings → InkCommons → Cursive typing → Show cursive in Live Preview**, or use the **Toggle cursive typing in Live Preview** command. The feature starts off. Source mode and reading view keep their usual presentation.

![Live Preview with ornate sentence initials and plain capitals inside ChatGPT](docs/ornate-capitals.png)

- Choose cursive separately for paragraphs, list items, tasks, block quotes, headings, tables, callouts and footnotes. All eight switches start on, including when you upgrade. Existing handwriting and link preferences are preserved. The task switch works independently of the list switch.
- Headings follow your theme’s size and line height. Rendered table text wraps within each cell. Focus a cell to edit it in the regular font. Rendered callout titles and text use the callout switch.
- Pick Everyday, Connected, Anglaise, Ronde or Manuscript.
- Set **Ornate capitals** to **Sentence starts** (default), **Word starts**, **Always** or **Never**. In “ChatGPT répond à Alice. André écrit.”, the C and the A of André are ornate by default. Each editor line starts a new sentence. Automatic wrapping keeps the current context.
- Turn on **Cursive links** to handwrite visible labels. They use the regular font by default. The editor handles clicks in both modes.
- Toggle **Animate new letters** and set writing speed from 0.25× to 4×. System reduced motion takes precedence.
- Choose when to add accents, dots, and lowercase t bars independently. Each can follow the letter, wait for the next lift or wait until the end of the word.
- Turn on **Pen cursor** to follow the current stroke. **Left-handed writing** changes the pen profile and mirrors the cursor. The cursor also works with static cursive.

Your note remains ordinary Markdown. InkCommons paints supported words locally while you edit. Code, raw URLs, properties, math, tags and comments keep native text. Long or wrapped words and unsupported characters may use native text. Text selection and caret positions follow the underlying editor, so their alignment inside ligatures is approximate. This requires WebAssembly and CSS Custom Highlights. When unavailable the text stays visible.

This release includes the generated typing module and declarations from the local InkCommons plugin revision `130ed4bc18affc5790957552dc1eddbe8a5119fe` in `src/cursive`. Run `npm run build` in the shared plugin repository and refresh the module and base styles from `dist/typing.js`, `dist/types/typing.d.ts` and `typing.css` together. Keep the pen pivot at the tip with the barrel extending down toward the writing hand. The drawing integration keeps its existing dependency pin.

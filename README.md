# InkCommons for Obsidian

Create handwritten sketches in an Obsidian note with a pen, mouse, or touch. This is an experimental preview for testing in a sample vault.

## Install the preview with BRAT

1. In Obsidian, enable community plugins, install **BRAT** (version 1.1.0 or later), and enable it.
2. Open the command palette and run **BRAT: Add a beta plugin for testing**.
3. Enter `InkCommons/inkcommons-obsidian` and choose **Latest version** to track future previews.
4. Enable **InkCommons** in **Settings → Community plugins**. Use BRAT to check for beta updates.

To install manually, download `main.js`, `manifest.json`, and `styles.css` from the [preview releases](https://github.com/InkCommons/inkcommons-obsidian/releases) into your vault's `.obsidian/plugins/inkcommons/` directory, then enable InkCommons. Restart Obsidian if the plugin does not appear.

## Create and edit

1. Open a Markdown note in editing mode and place the cursor where the sketch should appear.
2. Open the command palette and run **InkCommons: Create handwritten sketch**.
3. Draw, choose a color and width if needed, and press **Save**. Canceling discards unsaved work.
4. Open reading view or live preview to see the sketch and its **Edit sketch** button. Changes save back to the same attachment. Use **Play**, **Pause**, **Reset**, and the slider to replay or seek through the sketch.

Sketches are stored as InkML attachments. In **Settings → InkCommons**, choose the Obsidian attachment location (the default), a specific vault folder, or a folder relative to each note. Leave the folder field empty to use the vault root or the note’s folder, respectively. Missing folders are created when saving. Changing this setting does not move existing files. The plugin inserts an `inkcommons` code block containing the attachment path. Keep that block and its attachment together; if you move or rename the attachment, update the path in the block. The files remain in the vault and are not sent to a service.

The full InkML serializer records stroke-local timing and, when supplied by a pen, pressure and tilt. Playback preserves recorded pauses within a recording session. Separate sessions and strokes without a shared clock play one after another; if usable timing is missing, playback uses approximate timing. The current preview draws constant-width strokes and does not yet show pressure. Sketches created by this plugin are editable; arbitrary InkML and external modifications are rejected to avoid silently discarding unsupported information. Full Ardoisix interoperability is not yet verified. An empty sketch can be saved and displays a warning. Every sketch offers buttons and a context menu to remove its block from the note, optionally deleting the attachment after confirmation. Other notes may also refer to the file. If an attachment changes while being edited, saving is refused. If the note changes after the attachment is created, the plugin reports the unlinked file rather than deleting it.

## Development

Node.js 22 or later is required. Run `npm ci`, `npm test`, and `npm run build`. The build creates `main.js` in the project directory. Install `main.js`, `manifest.json`, and `styles.css` as above. The MIT license is in [LICENSE](LICENSE).

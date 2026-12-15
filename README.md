# InkCommons for Obsidian

Create handwritten sketches in an Obsidian note with a pen, mouse, or touch. This is an experimental preview for testing in a sample vault.

## Install the preview

Download `main.js`, `manifest.json`, and `styles.css` from the [latest preview release](https://github.com/InkCommons/inkcommons-obsidian/releases) into your vault's `.obsidian/plugins/inkcommons/` directory. In Obsidian, enable community plugins and enable **InkCommons**. Restart Obsidian if the plugin does not appear.

## Create and edit

1. Open a Markdown note in editing mode and place the cursor where the sketch should appear.
2. Open the command palette and run **InkCommons: Create handwritten sketch**.
3. Draw, choose a color and width if needed, and press **Save**. Canceling discards unsaved work.
4. Open reading view or live preview to see the sketch and its **Edit sketch** button. Changes save back to the same attachment.

Sketches are stored as InkML attachments using the vault's attachment location. The plugin inserts an `inkcommons` code block containing the attachment path. Keep that block and its attachment together; if you move or rename the attachment, update the path in the block. The files remain in the vault and are not sent to a service.

The full InkML serializer records stroke-local timing and, when supplied by a pen, pressure and tilt. The current preview draws constant-width strokes; it does not yet show pressure or replay timing. Sketches created by this plugin are editable; arbitrary InkML and external modifications are rejected to avoid silently discarding unsupported information. Full Ardoisix interoperability is not yet verified. If an attachment changes while being edited, saving is refused. If the note changes after the attachment is created, the plugin reports the unlinked file rather than deleting it.

## Development

Node.js 22 or later is required. Run `npm ci`, `npm test`, and `npm run build`. The build creates `main.js` in the project directory. Install `main.js`, `manifest.json`, and `styles.css` as above. The MIT license is in [LICENSE](LICENSE).

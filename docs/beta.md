Test the complete experimental build in a separate vault. This is a pre-release for desktop testing. The stable channel remains on 0.5.7.

Live Preview now draws digits, decimal amounts, punctuation and supported symbols such as €, %, ×, + and =. Switching capital forms or handwriting styles recalculates spacing even when the text stays the same. Unsupported characters keep their regular font.

In **Settings → InkCommons → Cursive typing**, choose **Ornate capitals** at sentence starts (default), word starts, always or never. Try “ChatGPT répond à Alice. André écrit.” The C and the A in André have flourishes by default. The lowercase letters stay cursive.

Link labels keep their regular font unless you enable **Cursive links**. Live Preview adjusts word spacing to fit the handwriting while keeping the original Markdown and native link targets.

The pen cursor points up and left for right-handed writing, or up and right for left-handed writing. Turn on **Pen cursor** under **Settings → InkCommons**.

1. Extract the [field notebook](https://github.com/InkCommons/inkcommons-example-vault/releases/download/field-notebook-1/InkCommons-Field-Notebook.zip) and open it as a new vault.
2. Install and enable BRAT. Choose **Add beta plugin**, enter `InkCommons/inkcommons-obsidian` and select **0.6.0-beta.4** in the version picker. Enable InkCommons.
3. Create a note in Live Preview. Run **InkCommons: Toggle cursive typing in Live Preview** and type a sentence. Configure style, writing speed, accents, dots, t bars and the pen cursor in Settings → InkCommons. The text remains ordinary Markdown.
4. Open **03 LED indicator** in Reading view and click the pencil. Expand **More tools**, use Select to pick the diagram, then click **Mermaid**. Try **Insert image** with a local PNG or JPEG and annotate it.

[Watch the demo](https://inkcommons.github.io/obsidian/#demo) · [Report an issue](https://github.com/InkCommons/inkcommons-obsidian/issues)

The demo replays six prerecorded greetings. Live typing uses five Latin handwriting styles. Unsupported text stays in the editor's regular font. Mermaid supports a limited set of flowcharts and runs in an isolated local frame. Composite SVG drawings have static previews. Keep originals when testing. The build was exercised on Linux. Windows validation is pending.

The bundled PWO diagram renderer includes AGPL-3.0-or-later components. Source, license texts and build instructions are included in this tag. The upstream Mermaid library uses the MIT license.

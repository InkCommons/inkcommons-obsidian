import { PluginSettingTab, type App, type Plugin, type SettingDefinition, type SettingDefinitionItem } from 'obsidian';
import { typingOptions, type TypingOptions } from './cursive/typing.js';
import { DRAWING_THEMES, type DrawingTheme } from './drawing-theme';
import { isPaperKind, PAPER_SPACING_RANGE, RECOGNITION_LANGUAGES, RECOGNITION_MARK_ORDERS, RECOGNITION_OUTPUTS, type FlattenMode, type FolderMode, type InkSettings } from './storage';

/** The part of the plugin the settings tab reads and writes. */
export interface SettingsOwner {
  settings: InkSettings;
  setTyping(change: Partial<TypingOptions>): Promise<void>;
  setShowFilename(show: boolean): void;
  setDrawingTheme(theme: DrawingTheme): void;
  persistSettings(): Promise<void>;
}

const elements = [
  ['paragraphs', 'Cursive paragraphs'], ['lists', 'Cursive list items'],
  ['tasks', 'Cursive tasks'], ['quotes', 'Cursive block quotes'],
  ['headings', 'Cursive headings'], ['tables', 'Cursive tables'],
  ['callouts', 'Cursive callouts'], ['footnotes', 'Cursive footnotes'],
] as const;
const marks = [['accents', 'Accents and cedillas'], ['dots', 'Dots on i and j'], ['tBars', 'Lowercase t bars']] as const;
const markTiming = { letter: 'After the letter', lift: 'At the next lift', word: 'At the end of the word' };
type Element = typeof elements[number][0];
type Mark = typeof marks[number][0];

const typingFlags = ['enabled', 'links', 'animate', 'pen', 'left'] as const;
type TypingFlag = typeof typingFlags[number];
const drawingFlags = ['showFilename', 'cropPreview', 'paperMargin', 'paperInPreview'] as const;
type DrawingFlag = typeof drawingFlags[number];

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);
const inRange = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const rangeError = (min: number, max: number) => (value: number) => inRange(value, min, max) ? undefined : `Enter a number from ${min} to ${max}.`;

export class InkSettingsTab extends PluginSettingTab {
  constructor(app: App, private owner: Plugin & SettingsOwner) { super(app, owner); }

  /** Obsidian renders and indexes these for settings search. */
  getSettingDefinitions(): SettingDefinitionItem[] {
    const folderMode = () => this.owner.settings.folderMode;
    return [
      { type: 'group', heading: 'Cursive typing', items: [
        { name: 'Show cursive in Live Preview', desc: 'Display typed words as local pen strokes. The note stays editable Markdown.', control: { type: 'toggle', key: 'typing.enabled' } },
        ...elements.map(([key, name]): SettingDefinition => ({ name, control: { type: 'toggle', key: `typing.elements.${key}` } })),
        { name: 'Cursive links', desc: 'Handwrite visible link labels in Live Preview. Keep URLs and Markdown syntax in the regular font.', control: { type: 'toggle', key: 'typing.links' } },
        { name: 'Animate new letters', desc: 'Respects the system reduced motion setting.', control: { type: 'toggle', key: 'typing.animate' } },
        { name: 'Writing style', control: { type: 'dropdown', key: 'typing.hand', options: { everyday: 'Everyday', connected: 'Connected', anglaise: 'Anglaise', ronde: 'Ronde', manuscript: 'Manuscript' } } },
        { name: 'Ornate capitals', desc: 'Choose where to add flourishes. By default, the C in ChatGPT can be ornate while GPT stays plain.', control: { type: 'dropdown', key: 'typing.ornateCapitals', options: { sentence: 'Sentence starts', word: 'Word starts', always: 'Always', never: 'Never' } } },
        { name: 'Pen cursor', desc: 'Show a pen at the insertion point. It follows animated strokes and tilts toward the writing hand.', control: { type: 'toggle', key: 'typing.pen' } },
        { name: 'Left-handed writing', control: { type: 'toggle', key: 'typing.left' } },
        ...marks.map(([key, name]): SettingDefinition => ({ name, control: { type: 'dropdown', key: `typing.${key}`, options: markTiming } })),
        { name: 'Writing speed', control: { type: 'slider', key: 'typing.speed', min: 0.25, max: 4, step: 0.25 } },
      ] },
      { type: 'group', heading: 'Drawings', items: [
        { name: 'Show sketch filenames', desc: 'Display standalone filename links above their drawing. Links with custom text or surrounding text stay visible.', control: { type: 'toggle', key: 'showFilename' } },
        { name: 'Crop ink previews', desc: 'Fit handwritten ink in notes to its strokes. This does not change the stored drawing.', control: { type: 'toggle', key: 'cropPreview' } },
        { name: 'Preview margin', desc: 'Space around cropped ink, in drawing units (0–200).', control: { type: 'number', key: 'cropPadding', min: 0, max: 200, step: 1, validate: rangeError(0, 200) } },
        { name: 'Paper', desc: 'Default paper behind drawings. Choose another paper for one sketch from the paper menu of the drawing editor. The paper is never saved in the ink.', control: { type: 'dropdown', key: 'paper', options: { blank: 'Blank', squares: 'Squares', ruled: 'Ruled lines', seyes: 'Seyès (French ruling)', dots: 'Dot grid' } } },
        { name: 'Drawing theme', desc: 'Sheet and ink colours of the drawing editor and of drawings in notes. Auto follows Obsidian’s theme. Dark shows black ink as white and lightens dark colours; the stored ink never changes.', control: { type: 'dropdown', key: 'drawingTheme', options: { light: 'Light', dark: 'Dark', auto: 'Auto (follow Obsidian)' } } },
        { name: 'Show paper in notes', desc: 'Display the paper behind sketches in reading view and Live Preview, not only in the editor.', control: { type: 'toggle', key: 'paperInPreview' } },
        { name: 'Square and dot spacing (mm)', desc: 'Squares and dot grid. Default 5 mm, using 96 CSS pixels per inch. Physical screen size varies. Also the snap step.', control: { type: 'number', key: 'gridStepMm', min: 1, max: 100, step: 0.5, validate: rangeError(...PAPER_SPACING_RANGE.gridStepMm) } },
        { name: 'Ruled line spacing (mm)', desc: 'Distance between ruled lines. Default 8 mm.', control: { type: 'number', key: 'ruledStepMm', min: 2, max: 50, step: 0.5, validate: rangeError(...PAPER_SPACING_RANGE.ruledStepMm) } },
        { name: 'Seyès square size (mm)', desc: 'Main squares crossed by three thin lines. Default 8 mm, so the thin lines are 2 mm apart.', control: { type: 'number', key: 'seyesStepMm', min: 2, max: 50, step: 0.5, validate: rangeError(...PAPER_SPACING_RANGE.seyesStepMm) } },
        { name: 'Margin line', desc: 'Draw a vertical margin line on ruled and Seyès paper, four lines or squares from the left of the canvas.', control: { type: 'toggle', key: 'paperMargin' } },
        { name: 'Flatten timing', desc: 'Choose whether to ask, save an untimed copy, or replace the original sketch.', control: { type: 'dropdown', key: 'flattenMode', options: { ask: 'Ask each time', copy: 'Create a copy', overwrite: 'Replace original' } } },
        { name: 'Sketch storage', desc: 'Choose where new InkML files are saved. Existing sketches stay where they are.', control: { type: 'dropdown', key: 'folderMode', options: { obsidian: 'Obsidian attachment location', fixed: 'Specific vault folder', relative: 'Folder relative to the note' } } },
        { name: 'Vault folder', desc: 'Path from the vault root. Leave empty for the vault root.', visible: () => folderMode() === 'fixed', control: { type: 'text', key: 'fixedFolder', placeholder: 'InkCommons' } },
        { name: 'Relative folder', desc: 'Subfolder of the note’s folder. Leave empty to store beside the note.', visible: () => folderMode() === 'relative', control: { type: 'text', key: 'relativeFolder', placeholder: 'InkCommons' } },
      ] },
      { type: 'group', heading: 'Handwriting recognition', items: [
        { name: 'Recognition language', desc: 'Language model used to copy recognised text. Each language downloads its own file on first use.', control: { type: 'dropdown', key: 'recognitionLanguage', options: { fr: 'French', en: 'English' } } },
        { name: 'Recognised output', desc: 'What the recogniser may read. Automatic reads text, numbers and symbols. Number, alphanumeric and inline maths read characters without the language model.', control: { type: 'dropdown', key: 'recognitionOutput', options: { auto: 'Automatic', text: 'Text', number: 'Number', alphanumeric: 'Alphanumeric', 'inline-math': 'Inline maths' } } },
        { name: 'Delayed marks', desc: 'How to read dots, accents and bars written after the rest of the word. By default they are moved after their letter.', control: { type: 'dropdown', key: 'recognitionMarkOrder', options: { strokes: 'Move after their letter', off: 'Keep the writing order', split: 'Split connected letters (experimental)' } } },
        { name: 'Recognition debug view', desc: 'Add Debug recognition to the sketch menu. It shows how each line was read: line and letter boxes, delayed marks, candidates with their scores and the network frames. For troubleshooting; off by default.', control: { type: 'toggle', key: 'recognitionDebug' } },
        { name: 'Formula reading (experimental)', desc: 'Add Read formula and Select formula strokes… to the sketch menu of InkML sketches. It shows the formula a research preview model reads, rendered beside the handwriting, with the strokes of each symbol and its alternatives. The first use asks before downloading the reader (1.7 MB). Readings run on this device and are not saved; off by default.', control: { type: 'toggle', key: 'formulaReading' } },
      ] },
    ];
  }

  getControlValue(key: string): unknown {
    const { settings } = this.owner;
    if (key.startsWith('typing.elements.')) return settings.typing.elements[key.slice(16) as Element];
    if (key.startsWith('typing.')) return settings.typing[key.slice(7) as keyof TypingOptions];
    return settings[key as keyof InkSettings];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    await this.apply(key, value);
    if (key === 'folderMode') this.refreshDomState();
  }

  /** Validates a change and routes it to the plugin. Unknown keys and invalid values are ignored. */
  private async apply(key: string, value: unknown): Promise<void> {
    const { owner } = this, { settings } = owner;
    if (key.startsWith('typing.elements.')) {
      const element = key.slice(16);
      if (isOneOf(elements.map(([name]) => name), element) && typeof value === 'boolean')
        await owner.setTyping({ elements: { ...settings.typing.elements, [element]: value } });
      return;
    }
    if (key.startsWith('typing.')) {
      const option = key.slice(7);
      if (isOneOf<TypingFlag>(typingFlags, option) && typeof value === 'boolean') await owner.setTyping({ [option]: value });
      else if (isOneOf<Mark>(marks.map(([name]) => name), option) && isOneOf(Object.keys(markTiming), value)) await owner.setTyping({ [option]: value });
      else if (option === 'hand') await owner.setTyping({ hand: typingOptions({ hand: value }).hand });
      else if (option === 'ornateCapitals') await owner.setTyping({ ornateCapitals: typingOptions({ ornateCapitals: value }).ornateCapitals });
      else if (option === 'speed' && inRange(value, 0.25, 4)) await owner.setTyping({ speed: value });
      return;
    }
    if (key === 'showFilename' && typeof value === 'boolean') owner.setShowFilename(value);
    else if (key === 'drawingTheme' && isOneOf<DrawingTheme>(DRAWING_THEMES, value)) owner.setDrawingTheme(value);
    else if (isOneOf<DrawingFlag>(drawingFlags, key) && typeof value === 'boolean') settings[key] = value;
    else if (key === 'cropPadding' && inRange(value, 0, 200)) settings.cropPadding = value;
    else if ((key === 'gridStepMm' || key === 'ruledStepMm' || key === 'seyesStepMm') && inRange(value, PAPER_SPACING_RANGE[key][0], PAPER_SPACING_RANGE[key][1])) settings[key] = value;
    else if (key === 'paper' && isPaperKind(value)) settings.paper = value;
    else if (key === 'flattenMode' && isOneOf<FlattenMode>(['ask', 'copy', 'overwrite'], value)) settings.flattenMode = value;
    else if (key === 'folderMode' && isOneOf<FolderMode>(['obsidian', 'fixed', 'relative'], value)) settings.folderMode = value;
    else if ((key === 'fixedFolder' || key === 'relativeFolder') && typeof value === 'string') settings[key] = value;
    else if (key === 'recognitionLanguage' && isOneOf(RECOGNITION_LANGUAGES, value)) settings.recognitionLanguage = value;
    else if (key === 'recognitionOutput' && isOneOf(RECOGNITION_OUTPUTS, value)) settings.recognitionOutput = value;
    else if (key === 'recognitionMarkOrder' && isOneOf(RECOGNITION_MARK_ORDERS, value)) settings.recognitionMarkOrder = value;
    else if (key === 'recognitionDebug' && typeof value === 'boolean') settings.recognitionDebug = value;
    else if (key === 'formulaReading' && typeof value === 'boolean') settings.formulaReading = value;
    else return;
    await owner.persistSettings();
  }
}

import { PluginSettingTab, Setting, type App, type Plugin, type SettingControl, type SettingDefinition, type SettingDefinitionItem } from 'obsidian';
import { typingOptions, type TypingOptions } from './cursive/typing.js';
import type { FlattenMode, FolderMode, InkSettings } from './storage';

/** The part of the plugin the settings tab reads and writes. */
export interface SettingsOwner {
  settings: InkSettings;
  setTyping(change: Partial<TypingOptions>): Promise<void>;
  setShowFilename(show: boolean): void;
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
const drawingFlags = ['showFilename', 'cropPreview', 'gridVisible'] as const;
type DrawingFlag = typeof drawingFlags[number];

const isOneOf = <T extends string>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);
const inRange = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const rangeError = (min: number, max: number) => (value: number) => inRange(value, min, max) ? undefined : `Enter a number from ${min} to ${max}.`;

export class InkSettingsTab extends PluginSettingTab {
  constructor(app: App, private owner: Plugin & SettingsOwner) { super(app, owner); }

  /** Obsidian 1.13+ renders and indexes these for settings search. */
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
        { name: 'Show drawing grid', desc: 'Display the grid when opening the drawing editor.', control: { type: 'toggle', key: 'gridVisible' } },
        { name: 'Grid spacing (mm)', desc: 'Default 5 mm, using 96 CSS pixels per inch. Physical screen size varies.', control: { type: 'number', key: 'gridStepMm', min: 1, max: 100, step: 0.5, validate: rangeError(1, 100) } },
        { name: 'Flatten timing', desc: 'Choose whether to ask, save an untimed copy, or replace the original sketch.', control: { type: 'dropdown', key: 'flattenMode', options: { ask: 'Ask each time', copy: 'Create a copy', overwrite: 'Replace original' } } },
        { name: 'Sketch storage', desc: 'Choose where new InkML files are saved. Existing sketches stay where they are.', control: { type: 'dropdown', key: 'folderMode', options: { obsidian: 'Obsidian attachment location', fixed: 'Specific vault folder', relative: 'Folder relative to the note' } } },
        { name: 'Vault folder', desc: 'Path from the vault root. Leave empty for the vault root.', visible: () => folderMode() === 'fixed', control: { type: 'text', key: 'fixedFolder', placeholder: 'InkCommons' } },
        { name: 'Relative folder', desc: 'Subfolder of the note’s folder. Leave empty to store beside the note.', visible: () => folderMode() === 'relative', control: { type: 'text', key: 'relativeFolder', placeholder: 'InkCommons' } },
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
  async apply(key: string, value: unknown): Promise<void> {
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
    else if (isOneOf<DrawingFlag>(drawingFlags, key) && typeof value === 'boolean') settings[key] = value;
    else if (key === 'cropPadding' && inRange(value, 0, 200)) settings.cropPadding = value;
    else if (key === 'gridStepMm' && inRange(value, 1, 100)) settings.gridStepMm = value;
    else if (key === 'flattenMode' && isOneOf<FlattenMode>(['ask', 'copy', 'overwrite'], value)) settings.flattenMode = value;
    else if (key === 'folderMode' && isOneOf<FolderMode>(['obsidian', 'fixed', 'relative'], value)) settings.folderMode = value;
    else if ((key === 'fixedFolder' || key === 'relativeFolder') && typeof value === 'string') settings[key] = value;
    else return;
    await owner.persistSettings();
  }

  /** Fallback for Obsidian versions before 1.13, rendered from the same definitions. */
  display(): void {
    const { containerEl } = this;
    containerEl.empty();
    for (const item of this.getSettingDefinitions()) {
      if (!('type' in item) || item.type !== 'group') continue;
      if (item.heading) new Setting(containerEl).setName(item.heading).setHeading();
      for (const entry of item.items ?? []) {
        if (!('control' in entry) || !entry.control) continue;
        if (typeof entry.visible === 'function' ? !entry.visible() : entry.visible === false) continue;
        const setting = new Setting(containerEl).setName(entry.name);
        if (typeof entry.desc === 'string') setting.setDesc(entry.desc);
        this.renderControl(setting, entry.control);
      }
    }
  }

  private renderControl(setting: Setting, control: SettingControl): void {
    const { key } = control;
    const change = async (value: unknown) => { await this.apply(key, value); if (key === 'folderMode') this.display(); };
    const current = this.getControlValue(key);
    switch (control.type) {
      case 'toggle':
        setting.addToggle(toggle => toggle.setValue(current === true).onChange(change));
        break;
      case 'dropdown':
        setting.addDropdown(dropdown => dropdown.addOptions(control.options).setValue(String(current)).onChange(change));
        break;
      case 'slider':
        setting.addSlider(slider => slider.setLimits(control.min, control.max, control.step).setValue(Number(current)).onChange(change));
        break;
      case 'number':
        setting.addText(text => {
          text.inputEl.type = 'number';
          if (control.min !== undefined) text.inputEl.min = String(control.min);
          if (control.max !== undefined) text.inputEl.max = String(control.max);
          if (control.step !== undefined) text.inputEl.step = String(control.step);
          text.setValue(String(current)).onChange(value => change(Number(value)));
        });
        break;
      case 'text':
        setting.addText(text => text.setPlaceholder(control.placeholder ?? '').setValue(String(current)).onChange(change));
        break;
    }
  }
}

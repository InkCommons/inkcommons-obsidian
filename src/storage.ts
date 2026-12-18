import { defaults, type TypingOptions } from './cursive/typing.js';
export type FolderMode = 'obsidian' | 'fixed' | 'relative';
export type FlattenMode = 'ask' | 'copy' | 'overwrite';
export type RecognitionLanguage = 'fr' | 'en';
/** Output types of ADR 0026 in InkCommons Recognition. */
export type RecognitionOutput = 'auto' | 'text' | 'number' | 'alphanumeric' | 'inline-math';
export type RecognitionMarkOrder = 'strokes' | 'off' | 'split';
export const RECOGNITION_LANGUAGES: readonly RecognitionLanguage[] = ['fr', 'en'];
export const RECOGNITION_OUTPUTS: readonly RecognitionOutput[] = ['auto', 'text', 'number', 'alphanumeric', 'inline-math'];
export const RECOGNITION_MARK_ORDERS: readonly RecognitionMarkOrder[] = ['strokes', 'off', 'split'];
export interface InkSettings { typing: TypingOptions; folderMode: FolderMode; fixedFolder: string; relativeFolder: string; flattenMode: FlattenMode; gridVisible: boolean; gridStepMm: number; cropPreview: boolean; cropPadding: number; showFilename: boolean; recognitionLanguage: RecognitionLanguage; recognitionOutput: RecognitionOutput; recognitionMarkOrder: RecognitionMarkOrder; editorData: Record<string, string> }
export const DEFAULT_SETTINGS: InkSettings = { typing: { ...defaults }, folderMode: 'obsidian', fixedFolder: 'InkCommons', relativeFolder: 'InkCommons', flattenMode: 'ask', gridVisible: true, gridStepMm: 5, cropPreview: true, cropPadding: 20, showFilename: false, recognitionLanguage: 'en', recognitionOutput: 'auto', recognitionMarkOrder: 'strokes', editorData: {} };

const oneOf = <T extends string>(values: readonly T[], value: unknown, fallback: T): T => (values as readonly unknown[]).includes(value) ? value as T : fallback;

/** Valid recognition settings from saved data. The language follows the app language until one is chosen. */
export function recognitionSettings(saved: Partial<Record<'recognitionLanguage' | 'recognitionOutput' | 'recognitionMarkOrder', unknown>>, appLanguage: string): Pick<InkSettings, 'recognitionLanguage' | 'recognitionOutput' | 'recognitionMarkOrder'> {
  return {
    recognitionLanguage: oneOf(RECOGNITION_LANGUAGES, saved.recognitionLanguage, appLanguage.toLowerCase().startsWith('fr') ? 'fr' : 'en'),
    recognitionOutput: oneOf(RECOGNITION_OUTPUTS, saved.recognitionOutput, DEFAULT_SETTINGS.recognitionOutput),
    recognitionMarkOrder: oneOf(RECOGNITION_MARK_ORDERS, saved.recognitionMarkOrder, DEFAULT_SETTINGS.recognitionMarkOrder),
  };
}

export function resolveSketchFolder(mode: 'fixed' | 'relative', folder: string, notePath: string): string {
  const value = folder.trim();
  if (value.startsWith('/') || value.includes('\\') || value.split('/').some(part => part === '.' || part === '..' || (!part && !!value))) throw new Error('Use a vault folder path without leading slashes, empty segments, backslashes, or dot segments.');
  const slash = notePath.lastIndexOf('/');
  const parent = mode === 'relative' && slash >= 0 ? notePath.slice(0, slash) : '';
  return [parent, value].filter(Boolean).join('/');
}

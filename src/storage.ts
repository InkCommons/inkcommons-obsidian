import { defaults, type TypingOptions } from './cursive/typing.js';
import { DEFAULT_DRAWING_THEME, type DrawingTheme } from './drawing-theme';
import { PAPER_KINDS, standardPaper, type Paper, type PaperKind } from './paper';
export type FolderMode = 'obsidian' | 'fixed' | 'relative';
export type FlattenMode = 'ask' | 'copy' | 'overwrite';
export type RecognitionLanguage = 'fr' | 'en';
/** Output types of ADR 0026 in InkCommons Recognition. */
export type RecognitionOutput = 'auto' | 'text' | 'number' | 'alphanumeric' | 'inline-math';
export type RecognitionMarkOrder = 'strokes' | 'off' | 'split';
export const RECOGNITION_LANGUAGES: readonly RecognitionLanguage[] = ['fr', 'en'];
export const RECOGNITION_OUTPUTS: readonly RecognitionOutput[] = ['auto', 'text', 'number', 'alphanumeric', 'inline-math'];
export const RECOGNITION_MARK_ORDERS: readonly RecognitionMarkOrder[] = ['strokes', 'off', 'split'];
export interface InkSettings {
  typing: TypingOptions; folderMode: FolderMode; fixedFolder: string; relativeFolder: string; flattenMode: FlattenMode;
  /** Default paper behind drawings. */
  paper: PaperKind;
  /** Squares and dot grid spacing. */
  gridStepMm: number;
  ruledStepMm: number;
  seyesStepMm: number;
  /** Margin line on ruled and Seyès paper. */
  paperMargin: boolean;
  /** Show the paper behind sketches in reading view and Live Preview. */
  paperInPreview: boolean;
  /** Theme of the drawing editor and of drawing previews: Auto follows Obsidian. Display only. */
  drawingTheme: DrawingTheme;
  /** Paper chosen in the editor for an InkML file, by vault path; InkML cannot hold it. */
  paperByFile: Record<string, PaperKind>;
  cropPreview: boolean; cropPadding: number; showFilename: boolean;
  recognitionLanguage: RecognitionLanguage; recognitionOutput: RecognitionOutput; recognitionMarkOrder: RecognitionMarkOrder;
  /** Offer **Debug recognition** in the sketch menu. */
  recognitionDebug: boolean;
  /** Offer **Read formula** in the sketch menu. Experimental: off by default. */
  formulaReading: boolean;
  editorData: Record<string, string>;
}
export const DEFAULT_SETTINGS: InkSettings = { typing: { ...defaults }, folderMode: 'obsidian', fixedFolder: 'InkCommons', relativeFolder: 'InkCommons', flattenMode: 'ask', paper: 'squares', gridStepMm: 5, ruledStepMm: 8, seyesStepMm: 8, paperMargin: true, paperInPreview: true, drawingTheme: DEFAULT_DRAWING_THEME, paperByFile: {}, cropPreview: true, cropPadding: 20, showFilename: false, recognitionLanguage: 'en', recognitionOutput: 'auto', recognitionMarkOrder: 'strokes', recognitionDebug: false, formulaReading: false, editorData: {} };
export const PAPER_SPACING_RANGE = { gridStepMm: [1, 100], ruledStepMm: [2, 50], seyesStepMm: [2, 50] } as const;

export const isPaperKind = (value: unknown): value is PaperKind => typeof value === 'string' && (PAPER_KINDS as readonly string[]).includes(value);
const inRange = (value: unknown, [min, max]: readonly [number, number]): value is number => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;

/**
 * Paper settings from saved plugin data. Version 0.7 had a grid switch
 * (`gridVisible`, on by default) and `gridStepMm`: the grid becomes squares
 * paper, a hidden grid blank paper. Existing installations keep notes as they
 * looked, without paper in reading view, until the user turns it on.
 */
export function migratePaperSettings(saved: Record<string, unknown>): Pick<InkSettings, 'paper' | 'gridStepMm' | 'ruledStepMm' | 'seyesStepMm' | 'paperMargin' | 'paperInPreview' | 'paperByFile'> {
  const existing = Object.keys(saved).length > 0;
  const stored = saved.paperByFile && typeof saved.paperByFile === 'object' && !Array.isArray(saved.paperByFile) ? saved.paperByFile as Record<string, unknown> : {};
  const paperByFile: Record<string, PaperKind> = {};
  for (const [path, kind] of Object.entries(stored)) if (path && path !== '__proto__' && isPaperKind(kind)) paperByFile[path] = kind;
  const step = (key: keyof typeof PAPER_SPACING_RANGE): number => inRange(saved[key], PAPER_SPACING_RANGE[key]) ? saved[key] : DEFAULT_SETTINGS[key];
  return {
    paper: isPaperKind(saved.paper) ? saved.paper : saved.gridVisible === false ? 'blank' : 'squares',
    gridStepMm: step('gridStepMm'), ruledStepMm: step('ruledStepMm'), seyesStepMm: step('seyesStepMm'),
    paperMargin: typeof saved.paperMargin === 'boolean' ? saved.paperMargin : DEFAULT_SETTINGS.paperMargin,
    paperInPreview: typeof saved.paperInPreview === 'boolean' ? saved.paperInPreview : !existing,
    paperByFile,
  };
}

type PaperSettings = Pick<InkSettings, 'gridStepMm' | 'ruledStepMm' | 'seyesStepMm' | 'paperMargin'>;
/** A paper kind with the spacing and margin of the settings. */
export function settingsPaper(settings: PaperSettings, kind: PaperKind): Paper {
  const spacingMm = kind === 'ruled' ? settings.ruledStepMm : kind === 'seyes' ? settings.seyesStepMm : settings.gridStepMm;
  return standardPaper(kind, { spacingMm, margin: settings.paperMargin });
}
/** The papers of the editor's paper menu. */
export function settingsPapers(settings: PaperSettings): Paper[] {
  return PAPER_KINDS.map(kind => settingsPaper(settings, kind));
}
/** The paper of an InkML file: the one chosen for it in the editor, else the default. */
export function filePaperKind(settings: Pick<InkSettings, 'paper' | 'paperByFile'>, path: string | null | undefined): PaperKind {
  const chosen = path && Object.hasOwn(settings.paperByFile, path) ? settings.paperByFile[path] : undefined;
  return chosen ?? settings.paper;
}
/** Remembers the paper chosen for a file; choosing the default paper forgets it, so the file follows the default again. */
export function choosePaper(byFile: Record<string, PaperKind>, path: string, kind: PaperKind, defaultKind: PaperKind): Record<string, PaperKind> {
  const next = { ...byFile };
  if (kind === defaultKind) delete next[path];
  else next[path] = kind;
  return next;
}
/** Follows a renamed file or folder; null when nothing changed. */
export function renamePaperPaths(byFile: Record<string, PaperKind>, oldPath: string, newPath: string): Record<string, PaperKind> | null {
  let changed = false;
  const next: Record<string, PaperKind> = {};
  for (const [path, kind] of Object.entries(byFile)) {
    const moved = path === oldPath ? newPath : path.startsWith(`${oldPath}/`) ? newPath + path.slice(oldPath.length) : path;
    changed ||= moved !== path;
    next[moved] = kind;
  }
  return changed ? next : null;
}
/** Forgets a deleted file or folder; null when nothing changed. */
export function deletePaperPaths(byFile: Record<string, PaperKind>, deleted: string): Record<string, PaperKind> | null {
  const next = Object.fromEntries(Object.entries(byFile).filter(([path]) => path !== deleted && !path.startsWith(`${deleted}/`)));
  return Object.keys(next).length === Object.keys(byFile).length ? null : next;
}

const oneOf = <T extends string>(values: readonly T[], value: unknown, fallback: T): T => (values as readonly unknown[]).includes(value) ? value as T : fallback;

/** Valid recognition settings from saved data. The language follows the app language until one is chosen. */
export function recognitionSettings(saved: Partial<Record<'recognitionLanguage' | 'recognitionOutput' | 'recognitionMarkOrder' | 'recognitionDebug' | 'formulaReading', unknown>>, appLanguage: string): Pick<InkSettings, 'recognitionLanguage' | 'recognitionOutput' | 'recognitionMarkOrder' | 'recognitionDebug' | 'formulaReading'> {
  return {
    recognitionLanguage: oneOf(RECOGNITION_LANGUAGES, saved.recognitionLanguage, appLanguage.toLowerCase().startsWith('fr') ? 'fr' : 'en'),
    recognitionOutput: oneOf(RECOGNITION_OUTPUTS, saved.recognitionOutput, DEFAULT_SETTINGS.recognitionOutput),
    recognitionMarkOrder: oneOf(RECOGNITION_MARK_ORDERS, saved.recognitionMarkOrder, DEFAULT_SETTINGS.recognitionMarkOrder),
    recognitionDebug: saved.recognitionDebug === true,
    formulaReading: saved.formulaReading === true,
  };
}

export function resolveSketchFolder(mode: 'fixed' | 'relative', folder: string, notePath: string): string {
  const value = folder.trim();
  if (value.startsWith('/') || value.includes('\\') || value.split('/').some(part => part === '.' || part === '..' || (!part && !!value))) throw new Error('Use a vault folder path without leading slashes, empty segments, backslashes, or dot segments.');
  const slash = notePath.lastIndexOf('/');
  const parent = mode === 'relative' && slash >= 0 ? notePath.slice(0, slash) : '';
  return [parent, value].filter(Boolean).join('/');
}

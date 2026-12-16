import { defaults, type TypingOptions } from './cursive/typing.js';
export type FolderMode = 'obsidian' | 'fixed' | 'relative';
export type FlattenMode = 'ask' | 'copy' | 'overwrite';
export interface InkSettings { typing: TypingOptions; folderMode: FolderMode; fixedFolder: string; relativeFolder: string; flattenMode: FlattenMode; gridVisible: boolean; gridStepMm: number; cropPreview: boolean; cropPadding: number; showFilename: boolean; editorData: Record<string, string> }
export const DEFAULT_SETTINGS: InkSettings = { typing: { ...defaults }, folderMode: 'obsidian', fixedFolder: 'InkCommons', relativeFolder: 'InkCommons', flattenMode: 'ask', gridVisible: true, gridStepMm: 5, cropPreview: true, cropPadding: 20, showFilename: false, editorData: {} };
export function resolveSketchFolder(mode: 'fixed' | 'relative', folder: string, notePath: string): string {
  const value = folder.trim();
  if (value.startsWith('/') || value.includes('\\') || value.split('/').some(part => part === '.' || part === '..' || (!part && !!value))) throw new Error('Use a vault folder path without leading slashes, empty segments, backslashes, or dot segments.');
  const slash = notePath.lastIndexOf('/');
  const parent = mode === 'relative' && slash >= 0 ? notePath.slice(0, slash) : '';
  return [parent, value].filter(Boolean).join('/');
}

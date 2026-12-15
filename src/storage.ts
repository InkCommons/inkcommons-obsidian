export type FolderMode = 'obsidian' | 'fixed' | 'relative';
export interface InkSettings { folderMode: FolderMode; fixedFolder: string; relativeFolder: string }
export const DEFAULT_SETTINGS: InkSettings = { folderMode: 'obsidian', fixedFolder: 'InkCommons', relativeFolder: 'InkCommons' };
export function resolveSketchFolder(mode: 'fixed' | 'relative', folder: string, notePath: string): string {
  const value = folder.trim();
  if (value.startsWith('/') || value.includes('\\') || value.split('/').some(part => part === '.' || part === '..' || (!part && !!value))) throw new Error('Use a vault folder path without leading slashes, empty segments, backslashes, or dot segments.');
  const slash = notePath.lastIndexOf('/');
  const parent = mode === 'relative' && slash >= 0 ? notePath.slice(0, slash) : '';
  return [parent, value].filter(Boolean).join('/');
}

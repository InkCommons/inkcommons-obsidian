/**
 * Theme of the drawing editor and of drawing previews in notes.
 *
 * The theme is display only: the stored ink, the files and the exported
 * pictures never change. A dark sheet is the light sheet seen through
 * {@link DARK_SHEET_FILTER}, the filter Core uses for its dark paper
 * (UI-023): white paper turns black, black ink turns white, and every other
 * colour keeps its hue with its lightness turned round. Pictures placed in a
 * drawing are turned back, so photographs keep their colours.
 */
export type DrawingTheme = 'auto' | 'light' | 'dark';
export type ResolvedDrawingTheme = 'light' | 'dark';
export const DRAWING_THEMES: readonly DrawingTheme[] = ['auto', 'light', 'dark'];
export const DEFAULT_DRAWING_THEME: DrawingTheme = 'light';

/** The CSS filter of a dark sheet. `styles.base.css` uses the same value. */
export const DARK_SHEET_FILTER = 'invert(1) hue-rotate(180deg)';
export const THEME_CLASSES: Record<ResolvedDrawingTheme, string> = { light: 'inkcommons-theme-light', dark: 'inkcommons-theme-dark' };

/** The saved theme setting, Light when missing or invalid. */
export function drawingThemeSetting(saved: unknown): DrawingTheme {
  return (DRAWING_THEMES as readonly unknown[]).includes(saved) ? saved as DrawingTheme : DEFAULT_DRAWING_THEME;
}

/** Auto follows Obsidian; Light and Dark ignore it. */
export function resolveDrawingTheme(setting: DrawingTheme, obsidianDark: boolean): ResolvedDrawingTheme {
  return setting === 'auto' ? (obsidianDark ? 'dark' : 'light') : setting;
}

/** Whether Obsidian shows a dark theme in the window of a document. */
export function obsidianIsDark(doc: Document): boolean {
  return doc.body?.classList.contains('theme-dark') ?? false;
}

const channel = (value: number): number => Math.round(Math.min(1, Math.max(0, value)) * 255);
const hex = (value: number): string => channel(value).toString(16).padStart(2, '0');

/**
 * The colour a stored colour is shown in on a dark sheet: the sRGB model of
 * {@link DARK_SHEET_FILTER} (CSS Filter Effects, `invert` then the
 * `hue-rotate` matrix at 180°). Black and very dark ink become white or very
 * light; red stays red, lighter. Returns null for a colour it cannot read.
 */
export function darkDisplayColor(color: string): string | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return null;
  const digits = match[1].length === 3 ? match[1].replace(/./g, digit => digit + digit) : match[1];
  const [r, g, b] = [0, 2, 4].map(i => 1 - parseInt(digits.slice(i, i + 2), 16) / 255);
  // hue-rotate(180deg): cos = -1, sin = 0.
  return `#${hex(-0.574 * r + 1.43 * g + 0.144 * b)}${hex(0.426 * r + 0.43 * g + 0.144 * b)}${hex(0.426 * r + 1.43 * g - 0.856 * b)}`;
}

/**
 * The display copy of a composite drawing's picture, shown in an `<img>`:
 * on a dark sheet its embedded pictures are turned back, as in the editor.
 * The stored SVG is never changed.
 */
export function themedPicture(svg: string, theme: ResolvedDrawingTheme): string {
  if (theme === 'light') return svg;
  return svg.replace(/<svg\b[^>]*>/, open => `${open}<style>image { filter: ${DARK_SHEET_FILTER}; }</style>`);
}

/** Gives an element the class of a theme. */
export function applyDrawingTheme(el: HTMLElement, theme: ResolvedDrawingTheme): void {
  el.classList.toggle(THEME_CLASSES.dark, theme === 'dark');
  el.classList.toggle(THEME_CLASSES.light, theme === 'light');
}

/** Places that show a sheet: the editor, the simple ink editor and previews. */
export interface DrawingThemeTarget {
  /** Themes an element now and on every change, until the returned function is called. */
  track(el: HTMLElement, onChange?: (theme: ResolvedDrawingTheme) => void): () => void;
  /** The theme of an element's window. */
  resolve(doc: Document): ResolvedDrawingTheme;
}

/**
 * Keeps the open editors and previews in the chosen theme. Call
 * {@link refresh} when the setting or Obsidian's theme changes.
 */
export class DrawingThemes implements DrawingThemeTarget {
  private tracked = new Map<HTMLElement, { theme: ResolvedDrawingTheme; onChange?: (theme: ResolvedDrawingTheme) => void }>();
  constructor(private setting: () => DrawingTheme) {}
  resolve(doc: Document): ResolvedDrawingTheme { return resolveDrawingTheme(this.setting(), obsidianIsDark(doc)); }
  track(el: HTMLElement, onChange?: (theme: ResolvedDrawingTheme) => void): () => void {
    const theme = this.resolve(el.ownerDocument);
    applyDrawingTheme(el, theme);
    this.tracked.set(el, { theme, onChange });
    return () => { this.tracked.delete(el); };
  }
  refresh(): void {
    for (const [el, entry] of this.tracked) {
      const theme = this.resolve(el.ownerDocument);
      applyDrawingTheme(el, theme);
      if (theme === entry.theme) continue;
      entry.theme = theme;
      entry.onChange?.(theme);
    }
  }
  /** Forgets every element, on unload. */
  clear(): void { this.tracked.clear(); }
  get size(): number { return this.tracked.size; }
}

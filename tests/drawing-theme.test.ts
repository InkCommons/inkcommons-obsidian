// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { DARK_SHEET_FILTER, DrawingThemes, darkDisplayColor, drawingThemeSetting, resolveDrawingTheme, themedPicture, type DrawingTheme } from '../src/drawing-theme';
import { DEFAULT_SETTINGS } from '../src/storage';

describe('drawing theme setting', () => {
  it('defaults to Light, also for existing installations and invalid values', () => {
    expect(DEFAULT_SETTINGS.drawingTheme).toBe('light');
    expect(drawingThemeSetting(undefined)).toBe('light');
    expect(drawingThemeSetting('sepia')).toBe('light');
    expect(drawingThemeSetting(true)).toBe('light');
    for (const theme of ['auto', 'light', 'dark']) expect(drawingThemeSetting(theme)).toBe(theme);
  });
  it('follows Obsidian only in Auto', () => {
    expect(resolveDrawingTheme('auto', true)).toBe('dark');
    expect(resolveDrawingTheme('auto', false)).toBe('light');
    expect(resolveDrawingTheme('light', true)).toBe('light');
    expect(resolveDrawingTheme('dark', false)).toBe('dark');
  });
});

describe('dark colour mapping', () => {
  it('shows black and very dark ink light, and white paper black', () => {
    expect(darkDisplayColor('#000000')).toBe('#ffffff');
    expect(darkDisplayColor('#000')).toBe('#ffffff');
    expect(darkDisplayColor('#ffffff')).toBe('#000000');
    const nearBlack = darkDisplayColor('#111111')!;
    expect(parseInt(nearBlack.slice(1, 3), 16)).toBeGreaterThan(230);
  });
  it('keeps the hue of coloured ink and turns its lightness round', () => {
    const red = darkDisplayColor('#cc0000')!; // dark red → light red
    const [r, g, b] = [1, 3, 5].map(i => parseInt(red.slice(i, i + 2), 16));
    expect(r).toBeGreaterThan(g); expect(r).toBeGreaterThan(b); expect(r + g + b).toBeGreaterThan(0xcc);
    const blue = darkDisplayColor('#1f5fbf')!;
    const [br, bg, bb] = [1, 3, 5].map(i => parseInt(blue.slice(i, i + 2), 16));
    expect(bb).toBeGreaterThan(br); expect(bb).toBeGreaterThan(bg);
  });
  it('does not guess unreadable colours', () => {
    expect(darkDisplayColor('currentColor')).toBeNull();
    expect(darkDisplayColor('rgb(0, 0, 0)')).toBeNull();
  });
  it('models the filter of the stylesheet', () => {
    const css = readFileSync('styles.base.css', 'utf8');
    const filters = [...css.matchAll(/filter:\s*([^;}]+)/g)].map(([, value]) => value.trim());
    expect(filters.length).toBeGreaterThan(0);
    for (const filter of filters) expect(filter).toBe(DARK_SHEET_FILTER);
  });
  it('turns embedded pictures back only in the dark display copy of a composite', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><image href="data:image/png;base64,AA=="/></svg>';
    expect(themedPicture(svg, 'light')).toBe(svg);
    const dark = themedPicture(svg, 'dark');
    expect(dark).toContain(`<style>image { filter: ${DARK_SHEET_FILTER}; }</style><image`);
    expect(dark.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">')).toBe(true);
  });
});

describe('open editors and previews', () => {
  it('re-themes tracked elements when the setting or Obsidian changes, and forgets closed ones', () => {
    let setting: DrawingTheme = 'light';
    const themes = new DrawingThemes(() => setting);
    const preview = document.createElement('div'), closed = document.createElement('div');
    const changed = vi.fn();
    themes.track(preview, changed);
    const untrack = themes.track(closed);
    expect(preview.classList.contains('inkcommons-theme-light')).toBe(true);
    untrack();
    setting = 'dark'; themes.refresh();
    expect(preview.classList.contains('inkcommons-theme-dark')).toBe(true);
    expect(preview.classList.contains('inkcommons-theme-light')).toBe(false);
    expect(closed.classList.contains('inkcommons-theme-light')).toBe(true);
    expect(changed).toHaveBeenCalledWith('dark');
    setting = 'auto'; themes.refresh();
    expect(preview.classList.contains('inkcommons-theme-light')).toBe(true);
    document.body.classList.add('theme-dark'); themes.refresh();
    expect(preview.classList.contains('inkcommons-theme-dark')).toBe(true);
    themes.refresh();
    expect(changed).toHaveBeenCalledTimes(3);
    document.body.classList.remove('theme-dark');
  });
});

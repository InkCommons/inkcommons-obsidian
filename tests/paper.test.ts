// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { emptyDrawing, toSvg } from '@inkcommons/core/editor/host';
import { mmToDrawingUnits } from '@inkcommons/core';
import { addPaperLayer, storedPaper } from '../src/paper-layer';
import { compositePaper } from '../src/extended-editor';
import { standardPaper } from '../src/paper';
import { choosePaper, DEFAULT_SETTINGS, deletePaperPaths, filePaperKind, migratePaperSettings, renamePaperPaths, settingsPaper, settingsPapers } from '../src/storage';

describe('vendored paper module', () => {
  it('stays identical to the patched Core source', () => {
    const local = readFileSync(resolve(process.cwd(), 'src/paper.ts'), 'utf8');
    const core = readFileSync(resolve(process.cwd(), 'node_modules/@inkcommons/core/src/paper.ts'), 'utf8');
    expect(local.slice(local.indexOf('\n') + 1)).toBe(core);
  });
});

describe('paper settings', () => {
  it('keeps 5 mm squares for existing users and maps a hidden grid to blank paper', () => {
    expect(migratePaperSettings({ gridVisible: true, gridStepMm: 5, cropPreview: true })).toMatchObject({ paper: 'squares', gridStepMm: 5, paperInPreview: false });
    expect(migratePaperSettings({ gridVisible: false, gridStepMm: 7 })).toMatchObject({ paper: 'blank', gridStepMm: 7, paperInPreview: false });
    expect(migratePaperSettings({ showFilename: true })).toMatchObject({ paper: 'squares', paperInPreview: false });
  });
  it('shows the paper in notes for new installations', () => {
    expect(migratePaperSettings({})).toEqual({ paper: 'squares', gridStepMm: 5, ruledStepMm: 8, seyesStepMm: 8, paperMargin: true, paperInPreview: true, paperByFile: {} });
  });
  it('keeps valid paper settings and drops invalid ones', () => {
    const saved = { paper: 'seyes', paperInPreview: true, paperMargin: false, ruledStepMm: 9, seyesStepMm: 1000, gridStepMm: -1,
      paperByFile: { 'a.inkml': 'ruled', 'b.inkml': 'lined', '': 'dots', __proto__: 'dots' } };
    expect(migratePaperSettings(saved)).toEqual({ paper: 'seyes', gridStepMm: 5, ruledStepMm: 9, seyesStepMm: 8, paperMargin: false, paperInPreview: true, paperByFile: { 'a.inkml': 'ruled' } });
    expect(migratePaperSettings({ paperByFile: ['x'] }).paperByFile).toEqual({});
  });
  it('builds papers from the settings spacing in millimetres', () => {
    const settings = { ...DEFAULT_SETTINGS, gridStepMm: 4, ruledStepMm: 7, seyesStepMm: 8, paperMargin: true };
    expect(settingsPaper(settings, 'squares').spacing).toBeCloseTo(mmToDrawingUnits(4), 2);
    expect(settingsPaper(settings, 'dots').spacing).toBeCloseTo(mmToDrawingUnits(4), 2);
    expect(settingsPaper(settings, 'ruled')).toEqual(standardPaper('ruled', { spacingMm: 7, margin: true }));
    expect(settingsPaper(settings, 'seyes').margin).toBeCloseTo(4 * mmToDrawingUnits(8), 2);
    expect(settingsPaper({ ...settings, paperMargin: false }, 'seyes').margin).toBeUndefined();
    expect(settingsPapers(settings).map(p => p.kind)).toEqual(['blank', 'squares', 'ruled', 'seyes', 'dots']);
  });
  it('remembers papers chosen for InkML files by path and follows renames and deletions', () => {
    const settings = { paper: 'squares' as const, paperByFile: {} };
    expect(filePaperKind(settings, 'a.inkml')).toBe('squares');
    settings.paperByFile = choosePaper({}, 'Ink/a.inkml', 'seyes', 'squares');
    expect(filePaperKind(settings, 'Ink/a.inkml')).toBe('seyes');
    expect(filePaperKind(settings, null)).toBe('squares');
    expect(filePaperKind(settings, 'toString')).toBe('squares');
    expect(choosePaper(settings.paperByFile, 'Ink/a.inkml', 'squares', 'squares')).toEqual({});
    expect(renamePaperPaths({ 'Ink/a.inkml': 'seyes' }, 'Ink/a.inkml', 'Ink/b.inkml')).toEqual({ 'Ink/b.inkml': 'seyes' });
    expect(renamePaperPaths({ 'Ink/a.inkml': 'seyes', 'Inkwell/c.inkml': 'dots' }, 'Ink', 'Drawings')).toEqual({ 'Drawings/a.inkml': 'seyes', 'Inkwell/c.inkml': 'dots' });
    expect(renamePaperPaths({ 'a.inkml': 'seyes' }, 'b.inkml', 'c.inkml')).toBeNull();
    expect(deletePaperPaths({ 'Ink/a.inkml': 'seyes', 'b.inkml': 'dots' }, 'Ink')).toEqual({ 'b.inkml': 'dots' });
    expect(deletePaperPaths({ 'b.inkml': 'dots' }, 'c.inkml')).toBeNull();
  });
});

describe('paper in previews', () => {
  const box = { x: -24, y: 6, width: 128, height: 48 };
  const picture = (): SVGSVGElement => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '-24 6 128 48');
    svg.innerHTML = '<path d="M0 10L50 20" fill="#000"/>';
    return svg;
  };
  it('puts a separate paper layer under the unchanged picture', () => {
    const frame = document.createElement('div'), ink = picture(), before = ink.outerHTML;
    expect(addPaperLayer(frame, ink, standardPaper('seyes', { margin: true }), box)).toBe(true);
    expect(frame.classList.contains('inkcommons-papered')).toBe(true);
    const [layer, top] = Array.from(frame.children);
    expect(top).toBe(ink); expect(ink.outerHTML).toBe(before);
    expect(layer!.classList.contains('inkcommons-paper')).toBe(true);
    expect(layer!.getAttribute('viewBox')).toBe('-24 6 128 48');
    expect(layer!.getAttribute('aria-hidden')).toBe('true');
    expect(layer!.querySelector('g.ic-paper')?.getAttribute('data-paper')).toBe('seyes');
    expect(layer!.querySelector('pattern')?.namespaceURI).toBe('http://www.w3.org/2000/svg');
  });
  it('gives each layer its own pattern', () => {
    const a = document.createElement('div'), b = document.createElement('div');
    addPaperLayer(a, picture(), standardPaper('ruled'), box); addPaperLayer(b, picture(), standardPaper('ruled'), box);
    expect(a.querySelector('pattern')?.id).not.toBe(b.querySelector('pattern')?.id);
  });
  it('adds nothing for blank or hidden paper', () => {
    for (const paper of [{ kind: 'blank' as const }, undefined]) {
      const frame = document.createElement('div'), ink = picture();
      expect(addPaperLayer(frame, ink, paper, box)).toBe(false);
      expect(Array.from(frame.children)).toEqual([ink]);
      expect(frame.classList.contains('inkcommons-papered')).toBe(false);
    }
  });
  it('reads the paper and the frame of a composite SVG drawing', () => {
    const drawing = { ...emptyDrawing(600, 400), originX: -100, paper: standardPaper('dots') };
    expect(compositePaper(toSvg(drawing))).toEqual({ paper: standardPaper('dots'), box: { x: -100, y: 0, width: 600, height: 400 } });
    expect(compositePaper(toSvg(emptyDrawing(600, 400))).paper).toBeUndefined();
    expect(storedPaper({ paper: { kind: 'evil' } })).toBeUndefined();
  });
});

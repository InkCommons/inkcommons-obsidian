// Copied verbatim from @inkcommons/core src/paper.ts (vendor/core.patch). tests/paper.test.ts checks that both stay identical.
/**
 * Writing paper behind a drawing: blank, squares, ruled lines, Seyès ruling
 * (French "grands carreaux") or a dot grid.
 *
 * The paper is presentation only. It is never part of the ink, of the picture
 * of a drawing (`pictureSvg`), of its digest or of its exports. Lengths are in
 * drawing units (CSS pixels, see `mmToDrawingUnits`) and the ruling is
 * anchored at the drawing origin (0, 0), so it stays in place when the canvas
 * grows or a preview is cropped.
 *
 * This module has no imports so that hosts can render the same paper in their
 * own previews.
 */
export type PaperKind = 'blank' | 'squares' | 'ruled' | 'seyes' | 'dots';

export const PAPER_KINDS: readonly PaperKind[] = ['blank', 'squares', 'ruled', 'seyes', 'dots'];

export interface Paper {
  kind: PaperKind;
  /**
   * Squares and dots: the step of the grid. Ruled: the line height. Seyès: the
   * main square, crossed by three thin horizontal lines. Drawing units.
   */
  spacing?: number;
  /** X of a vertical margin line, in drawing units. None when absent; ignored on blank paper. */
  margin?: number;
}

/** Nominal spacing of each ruled paper, in millimetres. */
export const PAPER_SPACING_MM: Readonly<Record<Exclude<PaperKind, 'blank'>, number>> = { squares: 5, ruled: 8, seyes: 8, dots: 5 };

/** Margin line of a standard paper, in main squares or lines from the origin. */
export const PAPER_MARGIN_STEPS = 4;

const UNITS_PER_MM = 96 / 25.4;
const MIN_SPACING = 2;
const MAX_SPACING = 1000;
const MAX_COORDINATE = 100_000;

/** A paper with the usual spacing; `margin` adds a margin line to ruled and Seyès paper. */
export function standardPaper(kind: PaperKind, options: { spacingMm?: number; margin?: boolean } = {}): Paper {
  if (kind === 'blank') return { kind };
  const mm = Number.isFinite(options.spacingMm) && options.spacingMm! > 0 ? options.spacingMm! : PAPER_SPACING_MM[kind];
  const spacing = Math.round(mm * UNITS_PER_MM * 1000) / 1000;
  const margin = options.margin && (kind === 'ruled' || kind === 'seyes') ? Math.round(PAPER_MARGIN_STEPS * spacing * 1000) / 1000 : undefined;
  return margin === undefined ? { kind, spacing } : { kind, spacing, margin };
}

/** The usual choice of papers, as an editor offers it when the host gives none. */
export function standardPapers(options: { margin?: boolean } = {}): Paper[] {
  return PAPER_KINDS.map((kind) => standardPaper(kind, { margin: options.margin ?? true }));
}

/**
 * A valid copy of a paper read from a file or a host, with only the known
 * fields; undefined when it is not a paper. An invalid spacing falls back to
 * the usual one and an invalid margin is dropped.
 */
export function normalizePaper(value: unknown): Paper | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const { kind, spacing, margin } = value as Record<string, unknown>;
  if (typeof kind !== 'string' || !(PAPER_KINDS as readonly string[]).includes(kind)) return undefined;
  const paper: Paper = { kind: kind as PaperKind };
  if (kind === 'blank') return paper;
  paper.spacing = typeof spacing === 'number' && Number.isFinite(spacing) && spacing >= MIN_SPACING && spacing <= MAX_SPACING
    ? spacing
    : standardPaper(paper.kind).spacing!;
  if (typeof margin === 'number' && Number.isFinite(margin) && Math.abs(margin) <= MAX_COORDINATE) paper.margin = margin;
  return paper;
}

/** Whether two papers look the same. */
export function samePaper(a: Paper | undefined, b: Paper | undefined): boolean {
  const x = normalizePaper(a), y = normalizePaper(b);
  if (!x || !y) return !x && !y;
  return x.kind === y.kind && x.spacing === y.spacing && x.margin === y.margin;
}

/** The nominal spacing of a paper in millimetres, rounded to a tenth; undefined for blank paper. */
export function paperSpacingMm(paper: Paper): number | undefined {
  const p = normalizePaper(paper);
  return p?.spacing === undefined ? undefined : Math.round((p.spacing / UNITS_PER_MM) * 10) / 10;
}

/** Light paper colours, as in a school notebook. Hosts may restyle the classes below. */
export const PAPER_COLOURS = {
  squares: '#c8d0da',
  ruled: '#a9bedb',
  seyesMinor: '#c5d2ec',
  seyesMajor: '#8f9bd3',
  dot: '#98a4b3',
  margin: '#e0848c',
} as const;

const n = (v: number): string => String(Math.round(v * 1000) / 1000);

export interface PaperBox { x: number; y: number; width: number; height: number }

/**
 * SVG markup of a paper over a box of the drawing, to put inside an `svg`
 * element whose user space is the drawing's: a group (class `ic-paper`) with
 * a pattern, a rectangle filled with it and the margin line. It draws lines
 * only, no background. The lines have the classes `ic-paper-line`,
 * `ic-paper-major`, `ic-paper-dot` and `ic-paper-margin`. Empty for blank or
 * invalid paper. `id` names the pattern; give each paper of a document its own.
 */
export function paperSvg(paper: Paper | undefined, box: PaperBox, options: { id?: string } = {}): string {
  const p = normalizePaper(paper);
  if (!p || p.kind === 'blank' || ![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) return '';
  const id = options.id && /^[A-Za-z][\w-]*$/.test(options.id) ? options.id : 'ic-paper';
  const s = p.spacing!;
  const line = (d: string, colour: string, width: number, cls: string): string =>
    `<path class="${cls}" d="${d}" fill="none" stroke="${colour}" stroke-width="${n(width)}"/>`;
  let tile: string;
  switch (p.kind) {
    case 'squares':
      // The editor's original grid, unchanged.
      tile = line(`M${n(s)} 0H0V${n(s)}`, PAPER_COLOURS.squares, 0.5, 'ic-paper-line');
      break;
    case 'ruled':
      // A line at both edges of the tile, so that the stroke is not halved by the tile.
      tile = line(`M0 0H${n(s)}M0 ${n(s)}H${n(s)}`, PAPER_COLOURS.ruled, 0.6, 'ic-paper-line');
      break;
    case 'seyes': {
      const q = s / 4;
      tile = line(`M0 ${n(q)}H${n(s)}M0 ${n(2 * q)}H${n(s)}M0 ${n(3 * q)}H${n(s)}`, PAPER_COLOURS.seyesMinor, 0.4, 'ic-paper-line') +
        line(`M0 0H${n(s)}M0 ${n(s)}H${n(s)}M0 0V${n(s)}M${n(s)} 0V${n(s)}`, PAPER_COLOURS.seyesMajor, 0.6, 'ic-paper-major');
      break;
    }
    case 'dots': {
      const r = n(Math.min(1.2, Math.max(0.6, s / 20)));
      const corners: [number, number][] = [[0, 0], [s, 0], [0, s], [s, s]];
      tile = corners.map(([x, y]) => `<circle class="ic-paper-dot" cx="${n(x)}" cy="${n(y)}" r="${r}" fill="${PAPER_COLOURS.dot}"/>`).join('');
      break;
    }
  }
  const { x, y, width, height } = box;
  const margin = p.margin !== undefined && p.margin >= x && p.margin <= x + width
    ? line(`M${n(p.margin)} ${n(y)}V${n(y + height)}`, PAPER_COLOURS.margin, 0.8, 'ic-paper-margin')
    : '';
  return `<g class="ic-paper" data-paper="${p.kind}" pointer-events="none">` +
    `<defs><pattern id="${id}" x="0" y="0" width="${n(s)}" height="${n(s)}" patternUnits="userSpaceOnUse">${tile}</pattern></defs>` +
    `<rect x="${n(x)}" y="${n(y)}" width="${n(width)}" height="${n(height)}" fill="url(#${id})"/>${margin}</g>`;
}

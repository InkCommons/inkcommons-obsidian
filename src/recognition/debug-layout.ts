import type { InkStroke } from './lines';
import type { LineDebug } from './recognise';

/** A rectangle in sketch coordinates. */
export interface Box { left: number; top: number; right: number; bottom: number }

/** A piece of a stroke of the sketch, points [start, end). */
export interface InkPiece { stroke: number; start: number; end: number }

/** A letter of the best reading. `box` is null for spaces and letters without ink. */
export interface DebugLetter { char: string; box: Box | null; frames: { start: number; end: number } }

/** A stroke written late and read with another letter, `letter` (−1 when none). */
export interface DebugMark { stroke: number; box: Box; letter: number }

/** One frame of the network output: blank probability, best characters and the ink behind it. */
export interface DebugFrame { blank: number; top: { char: string; probability: number }[]; letter: number; ink: InkPiece | null }

export interface DebugLineLayout {
  /** One-based line number, top to bottom. */
  number: number;
  box: Box | null;
  text: string;
  letters: DebugLetter[];
  marks: DebugMark[];
  frames: DebugFrame[];
}

/** Bounding box of pieces of strokes, or null when they hold no point. */
export function inkBox(strokes: readonly InkStroke[], pieces: readonly InkPiece[]): Box | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const { stroke, start, end } of pieces) {
    const points = strokes[stroke] ?? [];
    for (let i = Math.max(0, start); i < Math.min(end, points.length); i++) {
      const { x, y } = points[i];
      left = Math.min(left, x); right = Math.max(right, x);
      top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  return left <= right ? { left, top, right, bottom } : null;
}

/** Smallest box containing the given boxes, or null. */
export function unionBox(boxes: readonly (Box | null)[]): Box | null {
  const present = boxes.filter((box): box is Box => !!box);
  if (!present.length) return null;
  return {
    left: Math.min(...present.map(box => box.left)), top: Math.min(...present.map(box => box.top)),
    right: Math.max(...present.map(box => box.right)), bottom: Math.max(...present.map(box => box.bottom)),
  };
}

const whole = (strokes: readonly InkStroke[], stroke: number): InkPiece => ({ stroke, start: 0, end: strokes[stroke]?.length ?? 0 });

/**
 * Places one line's debug output on the sketch. The recogniser numbers the strokes of the line
 * from zero; `line.strokes` maps them back to the sketch. Letter boxes come from each letter's
 * dense extent without delayed marks, which get their own box linked to the letter they joined.
 */
export function layoutLine(line: LineDebug, strokes: readonly InkStroke[], number: number): DebugLineLayout {
  const global = (stroke: number): number => line.strokes[stroke] ?? -1;
  const piece = ({ stroke, start, end }: InkPiece): InkPiece => ({ stroke: global(stroke), start, end });
  const box = unionBox(line.strokes.map(stroke => inkBox(strokes, [whole(strokes, stroke)])));
  const debug = line.debug;
  if (!debug) return { number, box, text: line.candidates[0]?.text ?? '', letters: [], marks: [], frames: [] };

  const moved = new Set(debug.marks.moved);
  const owner = new Map<number, number>();
  const letters = (debug.alignment?.chars ?? []).map((char, i): DebugLetter => {
    for (const range of char.extent) if (moved.has(range.stroke)) owner.set(range.stroke, i);
    const body = char.extent.filter(range => !moved.has(range.stroke)).map(piece);
    return { char: char.char, frames: char.frames, box: /\s/.test(char.char) ? null : inkBox(strokes, body) };
  });
  const marks = debug.marks.moved.flatMap((stroke): DebugMark[] => {
    const markBox = inkBox(strokes, [whole(strokes, global(stroke))]);
    return markBox ? [{ stroke: global(stroke), box: markBox, letter: owner.get(stroke) ?? -1 }] : [];
  });

  const letterOf = new Array<number>(debug.frames.count).fill(-1);
  letters.forEach(({ frames }, i) => { for (let f = frames.start; f < Math.min(frames.end, letterOf.length); f++) letterOf[f] = i; });
  const { topK, classes, probs, blank, samples } = debug.frames;
  const frames = letterOf.map((letter, f): DebugFrame => {
    const top: DebugFrame['top'] = [];
    for (let k = 0; k < topK; k++) {
      const column = classes[f * topK + k];
      const char = debug.model.alphabet[column];
      if (char != null) top.push({ char, probability: probs[f * topK + k] });
    }
    const sample = samples[f] as [number, number, number] | undefined;
    return { blank: blank[f] ?? 0, top, letter, ink: sample ? piece({ stroke: sample[0], start: sample[1], end: sample[2] }) : null };
  });
  return { number, box, text: debug.alignment?.text ?? line.candidates[0]?.text ?? '', letters, marks, frames };
}

/** Score terms of a candidate for the table: optical, language model, bonuses and the rest. */
export function scoreTerms(candidate: NonNullable<LineDebug['debug']>['candidates'][number]): { total: number; optical: number; lm: number; wordBonus: number; charBonus: number; other: number } {
  const { lm, numeric, wordBonus, charBonus, lexicon } = candidate.language;
  return { total: candidate.total, optical: candidate.optical, lm, wordBonus, charBonus, other: numeric + lexicon };
}

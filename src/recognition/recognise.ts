import type { BatchReader, RecognitionDebug, RecognitionInk, Recognizer } from '../../vendor/recognition/recognizer.mjs';
import type { RecognitionLanguage, RecognitionMarkOrder, RecognitionOutput } from '../storage';
import { groupLines, type InkStroke } from './lines';

export interface RecognitionSettings { language: RecognitionLanguage; outputType: RecognitionOutput; markOrder: RecognitionMarkOrder }

/**
 * A line is uncertain when its best reading has less than this share of the probability of the
 * candidates the recogniser returns. Scores are normalised over those candidates, so a single
 * candidate always scores 1: CANDIDATES must stay above 1 for the score to mean anything.
 */
export const LOW_CONFIDENCE = 0.5;
export const CANDIDATES = 4;

export interface LineReading { text: string; score: number }
/** `uncertain` and `unread` hold one-based line numbers, top to bottom. */
export interface Reading { text: string; lines: LineReading[]; uncertain: number[]; unread: number[] }

/**
 * Recognises each line separately, top to bottom, and joins the lines with "\n".
 * Lines read as empty are left out of the text and listed in `unread`.
 */
export async function readLines(reader: BatchReader, strokes: readonly InkStroke[], settings: RecognitionSettings): Promise<Reading> {
  const lines: LineReading[] = [];
  for (const line of groupLines(strokes)) {
    const ink: RecognitionInk = line.map(i => strokes[i]);
    // Decoder settings stay at the recogniser's defaults: with the language model they are those of
    // the website demo, and the types that read without it reject language model settings.
    const result = await reader.recognize(ink, { languages: [settings.language], maxCandidates: CANDIDATES, outputType: settings.outputType, markOrder: settings.markOrder });
    const best = result.candidates[0];
    lines.push({ text: best?.text.trim() ?? '', score: best?.score ?? 0 });
  }
  const numbers = (keep: (line: LineReading) => boolean): number[] => lines.flatMap((line, i) => keep(line) ? [i + 1] : []);
  return {
    text: lines.map(line => line.text).filter(Boolean).join('\n'),
    lines,
    uncertain: numbers(line => !!line.text && line.score < LOW_CONFIDENCE),
    unread: numbers(line => !line.text),
  };
}

/**
 * What the recogniser saw and decided for one line (ADR 0029 in InkCommons Recognition).
 * `strokes` maps the line's stroke indices, which `debug` uses, to the sketch's strokes.
 */
export interface LineDebug { strokes: number[]; candidates: LineReading[]; debug: RecognitionDebug | null }

/**
 * Reads each line as `readLines` does, with the recogniser's debug output. The settings and the
 * candidates are the same, so the debug view explains the text that would be copied.
 */
export async function debugLines(reader: Pick<Recognizer, 'recognize'>, strokes: readonly InkStroke[], settings: RecognitionSettings): Promise<LineDebug[]> {
  const lines: LineDebug[] = [];
  for (const line of groupLines(strokes)) {
    const ink: RecognitionInk = line.map(i => strokes[i]);
    const result = await reader.recognize(ink, { languages: [settings.language], maxCandidates: CANDIDATES, outputType: settings.outputType, markOrder: settings.markOrder, debug: true });
    // `debug` is not enumerable: copy it so the worker can post it.
    lines.push({ strokes: line, candidates: result.candidates.map(({ text, score }) => ({ text, score })), debug: result.debug });
  }
  return lines;
}

/** Shortens text for a notice, on one line. */
export function truncate(text: string, max = 120): string {
  const flat = text.replace(/\s*\n\s*/g, ' ⏎ ');
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/** Describes uncertain line numbers, such as "line 2" or "lines 1 and 3". */
export function describeLines(numbers: readonly number[]): string {
  if (numbers.length === 1) return `line ${numbers[0]}`;
  return `lines ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
}

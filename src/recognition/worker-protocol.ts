import type { InkStroke } from './lines';
import type { LineDebug, Reading, RecognitionSettings } from './recognise';

/** Model files for `createRecognizer`. `mathLm` is the optional maths LM of `inline-math` and `alphanumeric`. */
export type ModelBytes = { weights: Uint8Array; alphabet: Uint8Array; lm: Uint8Array; mathLm?: Uint8Array };

export type WorkerRequest =
  | { id: number; type: 'load'; wasm: Uint8Array; files: ModelBytes }
  | { id: number; type: 'read' | 'debug'; strokes: InkStroke[]; settings: RecognitionSettings };

export type WorkerReply =
  | { id: number; type: 'loaded' }
  | { id: number; type: 'reading'; reading: Reading }
  | { id: number; type: 'debug'; lines: LineDebug[] }
  | { id: number; type: 'error'; message: string };

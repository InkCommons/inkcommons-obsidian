import packedWasm from '../../vendor/recognition/recognizer.wasm.gz.b64?raw';
import workerSource from '../../vendor/recognition/worker.js.txt?raw';
import type { InkStroke } from './lines';
import { sha256Hex } from './model';
import type { LineDebug, Reading, RecognitionSettings } from './recognise';
import type { ModelBytes, WorkerReply, WorkerRequest } from './worker-protocol';

/** Digest of vendor/recognition/recognizer.wasm, as recorded in vendor/recognition/build.txt. */
export const WASM_SHA256 = 'cb127192a43a5f623c96db281dc6de3b9863571151d1f7953ee0936777cad611';

/** Inflates base64-encoded gzip bytes. */
export async function inflateBytes(packed: string): Promise<Uint8Array> {
  const binary = atob(packed);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Inflates the bundled recogniser and checks it against its recorded digest. */
export async function recognizerWasm(packed = packedWasm): Promise<Uint8Array> {
  const wasm = await inflateBytes(packed);
  if (await sha256Hex(wasm) !== WASM_SHA256) throw new Error('The bundled recogniser is damaged. Reinstall the plugin.');
  return wasm;
}

type Pending = { resolve: (reply: WorkerReply) => void; reject: (error: Error) => void };
type Request = { type: 'load'; wasm: Uint8Array; files: ModelBytes } | { type: 'read' | 'debug'; strokes: InkStroke[]; settings: RecognitionSettings };

/**
 * A recogniser running in a worker. Nothing is inflated, compiled or started before `load`.
 * One model is loaded at a time; loading another language replaces it.
 */
export class RecognitionWorker {
  private worker: Worker | null = null;
  private url: string | null = null;
  private next = 1;
  private pending = new Map<number, Pending>();
  private loaded: string | null = null;

  constructor(private readonly createWorker: (url: string) => Worker = url => new Worker(url)) {}

  /** The key of the loaded model, or null. */
  get model(): string | null { return this.loaded; }

  async load(key: string, files: ModelBytes): Promise<void> {
    this.loaded = null;
    const wasm = await recognizerWasm();
    const buffers: Transferable[] = [wasm.buffer, files.weights.buffer, files.alphabet.buffer, files.lm.buffer];
    if (files.mathLm) buffers.push(files.mathLm.buffer);
    await this.send({ type: 'load', wasm, files }, buffers);
    this.loaded = key;
  }

  async read(strokes: InkStroke[], settings: RecognitionSettings): Promise<Reading> {
    const reply = await this.send({ type: 'read', strokes, settings });
    if (reply.type !== 'reading') throw new Error('Unexpected reply from the recogniser.');
    return reply.reading;
  }

  /** Reads each line with the recogniser's debug output. */
  async debug(strokes: InkStroke[], settings: RecognitionSettings): Promise<LineDebug[]> {
    const reply = await this.send({ type: 'debug', strokes, settings });
    if (reply.type !== 'debug') throw new Error('Unexpected reply from the recogniser.');
    return reply.lines;
  }

  dispose(): void {
    this.worker?.terminate(); this.worker = null; this.loaded = null;
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    for (const { reject } of this.pending.values()) reject(new Error('Recognition stopped.'));
    this.pending.clear();
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    this.url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
    const worker = this.createWorker(this.url);
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      const pending = this.pending.get(data.id);
      if (!pending) return;
      this.pending.delete(data.id);
      if (data.type === 'error') pending.reject(new Error(data.message));
      else pending.resolve(data);
    };
    worker.onerror = event => { event.preventDefault(); this.dispose(); };
    this.worker = worker;
    return worker;
  }

  private send(request: Request, transfer: Transferable[] = []): Promise<WorkerReply> {
    const worker = this.start(), id = this.next++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ ...request, id } satisfies WorkerRequest, transfer);
    });
  }
}

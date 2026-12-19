// Recognition worker. prepare-preview.mjs bundles this file to vendor/recognition/worker.js.txt;
// the plugin starts it from a blob URL. Chromium refuses to instantiate a large WebAssembly module
// on the main thread, and recognition would otherwise block the editor.
import { createRecognizer, type Recognizer } from '../../vendor/recognition/recognizer.mjs';
import { debugLines, readLines } from './recognise';
import type { WorkerReply, WorkerRequest } from './worker-protocol';

// The worker's global scope: the members of DedicatedWorkerGlobalScope used here. The plugin compiles
// with the DOM library, where `self` is the window, so declare the worker's `self` for this module.
interface WorkerScope { onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null; postMessage(message: WorkerReply): void }
declare const self: WorkerScope;
const scope = self;
let reader: Promise<Recognizer> | null = null;

async function handle(request: WorkerRequest): Promise<WorkerReply> {
  if (request.type === 'load') {
    reader = createRecognizer(request.wasm, request.files);
    await reader;
    return { id: request.id, type: 'loaded' };
  }
  if (!reader) throw new Error('The recogniser is not loaded.');
  if (request.type === 'debug') return { id: request.id, type: 'debug', lines: await debugLines(await reader, request.strokes, request.settings) };
  const reading = await readLines(await reader, request.strokes, request.settings);
  return { id: request.id, type: 'reading', reading };
}

scope.onmessage = ({ data }) => {
  handle(data).then(reply => scope.postMessage(reply), (error: unknown) => {
    if (data.type === 'load') reader = null;
    scope.postMessage({ id: data.id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  });
};

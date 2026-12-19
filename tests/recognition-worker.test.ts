import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import type { WorkerReply } from '../src/recognition/worker-protocol';

// The bundled worker, as the plugin starts it from a blob URL, talks through the worker's `self`.
it('answers requests through the worker global scope', async () => {
  const code = readFileSync('vendor/recognition/worker.js.txt', 'utf8');
  const self = { onmessage: null as ((event: { data: unknown }) => void) | null, postMessage: vi.fn<(reply: WorkerReply) => void>() };
  new Function('self', code)(self);
  expect(self.onmessage).toBeTypeOf('function');
  self.onmessage!({ data: { id: 7, type: 'read', strokes: [], settings: {} } });
  await vi.waitFor(() => expect(self.postMessage).toHaveBeenCalledWith({ id: 7, type: 'error', message: 'The recogniser is not loaded.' }));
});

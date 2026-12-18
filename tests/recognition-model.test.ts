import { describe, expect, it, vi } from 'vitest';
import { formatBytes, loadModelFiles, missingModelFiles, MODEL_FILES, MODEL_REVISION, modelFiles, modelFolder, modelUrl, sha256Hex, ModelIntegrityError, type ModelFile, type ModelIo } from '../src/recognition/model';

const bytes = (text: string): ArrayBuffer => new TextEncoder().encode(text).buffer as ArrayBuffer;

/** An in-memory plugin folder and a mocked Hugging Face. */
function fakeIo(remote: Record<string, ArrayBuffer>, local: Record<string, ArrayBuffer> = {}) {
  const files = new Map(Object.entries(local)), folders = new Set<string>();
  const io: ModelIo = {
    exists: vi.fn(async (path: string) => files.has(path) || folders.has(path)),
    read: vi.fn(async (path: string) => files.get(path)!.slice(0)),
    write: vi.fn(async (path: string, data: ArrayBuffer) => { files.set(path, data.slice(0)); }),
    mkdir: vi.fn(async (path: string) => { folders.add(path); }),
    remove: vi.fn(async (path: string) => { files.delete(path); }),
    download: vi.fn(async (url: string) => {
      const data = remote[url];
      if (!data) throw new Error(`404 ${url}`);
      return data.slice(0);
    }),
  };
  return { io, files };
}

/** Pins made-up contents in place of the real files, so the test does not need the real model. */
async function pinned(language: 'fr' | 'en', contents: Record<string, string>) {
  const restore = new Map<ModelFile, string>();
  for (const file of modelFiles(language)) {
    restore.set(file, file.sha256);
    (file as { sha256: string }).sha256 = await sha256Hex(bytes(contents[file.path]!));
  }
  return () => { for (const [file, sha] of restore) (file as { sha256: string }).sha256 = sha; };
}

const contents = { 'model.safetensors': 'weights', 'model.alphabet.txt': 'abc', 'lm/fr-4.lm': 'french lm', 'lm/en-4.lm': 'english lm' };
const remote = Object.fromEntries(Object.entries(contents).map(([path, text]) => [modelUrl({ path, sha256: '', bytes: 0 }), bytes(text)]));
const folder = modelFolder('.obsidian/plugins/inkcommons');

describe('recognition model files', () => {
  it('pins every file to a revision, a SHA-256 digest and a size', () => {
    expect(MODEL_REVISION).toMatch(/^[0-9a-f]{40}$/);
    for (const file of Object.values(MODEL_FILES)) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(file.bytes).toBeGreaterThan(0);
      expect(modelUrl(file)).toBe(`https://huggingface.co/InkCommons/inkcommons-recognition-preview/resolve/${MODEL_REVISION}/${file.path}`);
    }
    expect(modelFiles('fr').map(file => file.path)).toEqual(['model.safetensors', 'model.alphabet.txt', 'lm/fr-4.lm']);
    expect(folder).toBe(`.obsidian/plugins/inkcommons/recognition/${MODEL_REVISION}`);
  });

  it('downloads only the selected language, verifies and stores each file, then reuses them', async () => {
    const restore = await pinned('fr', contents);
    try {
      const { io, files } = fakeIo(remote);
      expect((await missingModelFiles(io, folder, 'fr')).map(file => file.path)).toEqual(['model.safetensors', 'model.alphabet.txt', 'lm/fr-4.lm']);
      await expect(loadModelFiles(io, folder, 'fr', false)).rejects.toThrow(/Missing/);
      expect(io.download).not.toHaveBeenCalled();

      const loaded = await loadModelFiles(io, folder, 'fr', true);
      expect(new TextDecoder().decode(loaded.lm)).toBe('french lm');
      expect(io.download).toHaveBeenCalledTimes(3);
      expect([...files.keys()]).toEqual(['model.safetensors', 'model.alphabet.txt', 'lm/fr-4.lm'].map(path => `${folder}/${path}`));
      expect(io.mkdir).toHaveBeenCalledWith(`${folder}/lm`);

      vi.mocked(io.download).mockClear();
      expect(await missingModelFiles(io, folder, 'fr')).toEqual([]);
      await loadModelFiles(io, folder, 'fr', false);
      expect(io.download).not.toHaveBeenCalled();
    } finally { restore(); }
  });

  it('never stores a download that does not match its digest', async () => {
    const restore = await pinned('fr', contents);
    try {
      const tampered = { ...remote, [modelUrl(MODEL_FILES.fr)]: bytes('tampered lm') };
      const { io, files } = fakeIo(tampered);
      const error = await loadModelFiles(io, folder, 'fr', true).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ModelIntegrityError);
      expect((error as Error).message).toMatch(/lm\/fr-4\.lm.*SHA-256.*Nothing was saved/);
      expect(files.has(`${folder}/lm/fr-4.lm`)).toBe(false);
    } finally { restore(); }
  });

  it('deletes a stored copy that no longer matches and downloads it again', async () => {
    const restore = await pinned('fr', contents);
    try {
      const { io, files } = fakeIo(remote, {
        [`${folder}/model.safetensors`]: bytes('weights'),
        [`${folder}/model.alphabet.txt`]: bytes('corrupt'),
        [`${folder}/lm/fr-4.lm`]: bytes('french lm'),
      });
      expect((await missingModelFiles(io, folder, 'fr')).map(file => file.path)).toEqual(['model.alphabet.txt']);
      expect(io.remove).toHaveBeenCalledWith(`${folder}/model.alphabet.txt`);
      const loaded = await loadModelFiles(io, folder, 'fr', true);
      expect(new TextDecoder().decode(loaded.alphabet)).toBe('abc');
      expect(io.download).toHaveBeenCalledOnce();
      expect(new TextDecoder().decode(files.get(`${folder}/model.alphabet.txt`)!)).toBe('abc');
    } finally { restore(); }
  });

  it('reports a failed download without saving anything', async () => {
    const restore = await pinned('en', contents);
    try {
      const { io, files } = fakeIo({});
      await expect(loadModelFiles(io, folder, 'en', true)).rejects.toThrow(/404/);
      expect(files.size).toBe(0);
    } finally { restore(); }
  });

  it('formats sizes for the consent dialog', () => {
    expect(formatBytes(MODEL_FILES.weights.bytes)).toBe('1.0 MB');
    expect(formatBytes(MODEL_FILES.fr.bytes)).toBe('3.9 MB');
    expect(formatBytes(329)).toBe('1 kB');
  });
});

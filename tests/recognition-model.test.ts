import { describe, expect, it, vi } from 'vitest';
import { formatBytes, loadModelFiles, missingModelFiles, MODEL_FILES, MODEL_REVISION, modelFiles, modelFolder, modelUrl, PREVIOUS_REVISIONS, sha256Hex, usesMathLm, ModelIntegrityError, type ModelFile, type ModelIo } from '../src/recognition/model';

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
async function pinned(language: 'fr' | 'en', contents: Record<string, string>, maths = false) {
  const restore = new Map<ModelFile, string>();
  for (const file of modelFiles(language, maths)) {
    restore.set(file, file.sha256);
    (file as { sha256: string }).sha256 = await sha256Hex(bytes(contents[file.path]!));
  }
  return () => { for (const [file, sha] of restore) (file as { sha256: string }).sha256 = sha; };
}

const contents = { 'model.safetensors': 'weights', 'model.alphabet.txt': 'abc', 'lm/fr-4.lm': 'french lm', 'lm/en-4.lm': 'english lm', 'lm/math-5.lm': 'maths lm' };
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
    expect(modelFiles('en', true).map(file => file.path)).toEqual(['model.safetensors', 'model.alphabet.txt', 'lm/en-4.lm', 'lm/math-5.lm']);
    expect(MODEL_FILES.math).toEqual({ path: 'lm/math-5.lm', sha256: '4d4607c26bf40c029b440164eb86262c3db4a579b1a44d5a71d0f914df3fa25d', bytes: 2_810_225 });
    expect(PREVIOUS_REVISIONS).not.toContain(MODEL_REVISION);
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
    expect(formatBytes(MODEL_FILES.math.bytes)).toBe('2.8 MB');
    expect(formatBytes(329)).toBe('1 kB');
  });
});

describe('the maths language model', () => {
  it('is used only by inline maths and alphanumeric', () => {
    expect(['auto', 'text', 'number', 'alphanumeric', 'inline-math'].filter(type => usesMathLm(type as never))).toEqual(['alphanumeric', 'inline-math']);
  });

  it('downloads only the maths LM once the language files are stored', async () => {
    const restore = await pinned('fr', contents, true);
    try {
      const { io, files } = fakeIo(remote);
      await loadModelFiles(io, folder, 'fr', true);
      expect(files.has(`${folder}/lm/math-5.lm`)).toBe(false);
      vi.mocked(io.download).mockClear();
      expect((await missingModelFiles(io, folder, 'fr', true)).map(file => file.path)).toEqual(['lm/math-5.lm']);
      const loaded = await loadModelFiles(io, folder, 'fr', true, true);
      expect(new TextDecoder().decode(loaded.mathLm)).toBe('maths lm');
      expect(io.download).toHaveBeenCalledExactlyOnceWith(modelUrl(MODEL_FILES.math));
      expect(await missingModelFiles(io, folder, 'fr', true)).toEqual([]);
      expect((await loadModelFiles(io, folder, 'fr', false)).mathLm).toBeUndefined();
    } finally { restore(); }
  });
});

describe('files of a previous revision', () => {
  const old = modelFolder('.obsidian/plugins/inkcommons', PREVIOUS_REVISIONS[0]);

  it.each([
    ['M2.8', '9bb76c002674b0dd09ab7f14e42d3b50bf4daeca'],
    ['M2.9', 'de5948a364cc02f1810d943100232207c6586239'],
  ])('upgrades %s with consent for the new weights only', async (_, revision) => {
    const previous = modelFolder('.obsidian/plugins/inkcommons', revision);
    const restore = await pinned('fr', contents, true);
    try {
      const { io } = fakeIo(remote, {
        [`${previous}/model.safetensors`]: bytes('earlier weights'),
        [`${previous}/model.alphabet.txt`]: bytes('abc'),
        [`${previous}/lm/fr-4.lm`]: bytes('french lm'),
        [`${previous}/lm/math-5.lm`]: bytes('maths lm'),
      });
      expect(await missingModelFiles(io, folder, 'fr', true)).toEqual([MODEL_FILES.weights]);
      await expect(loadModelFiles(io, folder, 'fr', false, true)).rejects.toThrow(/Missing/);
      expect(io.download).not.toHaveBeenCalled();
      const model = await loadModelFiles(io, folder, 'fr', true, true);
      expect(io.download).toHaveBeenCalledExactlyOnceWith(modelUrl(MODEL_FILES.weights));
      expect(new TextDecoder().decode(model.weights)).toBe('weights');
      expect(await missingModelFiles(io, folder, 'fr', true)).toEqual([]);
    } finally { restore(); }
  });

  it('moves identical files to the current folder instead of downloading them', async () => {
    const restore = await pinned('fr', contents);
    try {
      const { io, files } = fakeIo(remote, {
        [`${old}/model.safetensors`]: bytes('weights'),
        [`${old}/model.alphabet.txt`]: bytes('abc'),
        [`${old}/lm/fr-4.lm`]: bytes('french lm'),
        [`${old}/lm/en-4.lm`]: bytes('english lm'),
      });
      expect(await missingModelFiles(io, folder, 'fr')).toEqual([]);
      const loaded = await loadModelFiles(io, folder, 'fr', false);
      expect(new TextDecoder().decode(loaded.lm)).toBe('french lm');
      expect(io.download).not.toHaveBeenCalled();
      expect([...files.keys()].sort()).toEqual([
        `${folder}/lm/fr-4.lm`, `${folder}/model.alphabet.txt`, `${folder}/model.safetensors`, `${old}/lm/en-4.lm`,
      ].sort());
    } finally { restore(); }
  });

  it('downloads a file whose old copy no longer matches, and deletes that copy', async () => {
    const restore = await pinned('fr', contents);
    try {
      const { io, files } = fakeIo(remote, {
        [`${old}/model.safetensors`]: bytes('weights'),
        [`${old}/model.alphabet.txt`]: bytes('other alphabet'),
        [`${old}/lm/fr-4.lm`]: bytes('french lm'),
      });
      expect((await missingModelFiles(io, folder, 'fr')).map(file => file.path)).toEqual(['model.alphabet.txt']);
      expect(files.has(`${old}/model.alphabet.txt`)).toBe(false);
      await loadModelFiles(io, folder, 'fr', true);
      expect(io.download).toHaveBeenCalledExactlyOnceWith(modelUrl(MODEL_FILES.alphabet));
    } finally { restore(); }
  });
});

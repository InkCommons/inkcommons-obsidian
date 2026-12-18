import type { RecognitionLanguage } from '../storage';
/** Hugging Face repository with the research preview weights and language models. */
export const MODEL_REPOSITORY = 'InkCommons/inkcommons-recognition-preview';
/**
 * Pinned revision of MODEL_REPOSITORY: the `m2.7b-preview` tag (M2.7b, 133 classes). Its alphabet
 * must match the vendored recogniser (vendor/recognition/build.txt); change both together.
 */
export const MODEL_REVISION = '4f2c3a96299593b7c4886e4192b5cd2cff9a6fd4';


export interface ModelFile { path: string; sha256: string; bytes: number }

/** Every file the plugin may download, with its pinned digest and size. */
export const MODEL_FILES = {
  weights: { path: 'model.safetensors', sha256: 'c7d8b57b50e8e9b449ed44275b816781df68e1ac6444de51dbc8da2ffe7bc015', bytes: 1_000_404 },
  alphabet: { path: 'model.alphabet.txt', sha256: 'ed1260366d9dd503af7c00ec5aea8cbc778be2aff827bd29d033bdeefc9ccc76', bytes: 329 },
  fr: { path: 'lm/fr-4.lm', sha256: '34f6780021750194f4d3807ec12df0dd698030660124cb261b4f5cd8b59b6474', bytes: 3_882_325 },
  en: { path: 'lm/en-4.lm', sha256: '2d53e7af2e08c7309b2a335cd645fda1766395a162db6f207e69aa1bbe3539d3', bytes: 2_576_490 },
} as const satisfies Record<string, ModelFile>;

/** The files one language needs: the shared weights and alphabet, and its 4-gram language model. */
export function modelFiles(language: RecognitionLanguage): ModelFile[] {
  return [MODEL_FILES.weights, MODEL_FILES.alphabet, MODEL_FILES[language]];
}

export function modelUrl(file: ModelFile, revision = MODEL_REVISION): string {
  return `https://huggingface.co/${MODEL_REPOSITORY}/resolve/${revision}/${file.path}`;
}

/** Where downloaded files live, inside the plugin's folder and keyed by revision. */
export function modelFolder(pluginDir: string, revision = MODEL_REVISION): string {
  return `${pluginDir}/recognition/${revision}`;
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes instanceof Uint8Array ? bytes.slice() : bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

/** The storage and network operations the model store needs. Obsidian provides them in main.ts. */
export interface ModelIo {
  exists(path: string): Promise<boolean>;
  read(path: string): Promise<ArrayBuffer>;
  write(path: string, data: ArrayBuffer): Promise<void>;
  mkdir(path: string): Promise<void>;
  remove(path: string): Promise<void>;
  download(url: string): Promise<ArrayBuffer>;
}

export class ModelIntegrityError extends Error {}

/** Returns the stored bytes of a file when they match its pinned digest, or null. A corrupt copy is deleted. */
async function stored(io: ModelIo, path: string, file: ModelFile): Promise<Uint8Array | null> {
  if (!await io.exists(path)) return null;
  const bytes = new Uint8Array(await io.read(path));
  if (await sha256Hex(bytes) === file.sha256) return bytes;
  await io.remove(path);
  return null;
}

/** Lists the files of a language that are missing or no longer match their digest. */
export async function missingModelFiles(io: ModelIo, folder: string, language: RecognitionLanguage): Promise<ModelFile[]> {
  const missing: ModelFile[] = [];
  for (const file of modelFiles(language)) if (!await stored(io, `${folder}/${file.path}`, file)) missing.push(file);
  return missing;
}

/**
 * Loads the files of a language from the plugin folder, downloading missing ones when `allowDownload`
 * is true. Every file, stored or downloaded, must match its pinned SHA-256 digest. A downloaded file
 * that does not match is never written.
 */
export async function loadModelFiles(io: ModelIo, folder: string, language: RecognitionLanguage, allowDownload: boolean): Promise<{ weights: Uint8Array; alphabet: Uint8Array; lm: Uint8Array }> {
  const load = async (file: ModelFile): Promise<Uint8Array> => {
    const path = `${folder}/${file.path}`;
    const local = await stored(io, path, file);
    if (local) return local;
    if (!allowDownload) throw new Error(`Missing recognition file: ${file.path}.`);
    const data = await io.download(modelUrl(file));
    if (await sha256Hex(data) !== file.sha256) throw new ModelIntegrityError(`The downloaded ${file.path} does not match its pinned SHA-256 digest. Nothing was saved.`);
    const parent = path.slice(0, path.lastIndexOf('/'));
    if (!await io.exists(parent)) await io.mkdir(parent);
    await io.write(path, data);
    return new Uint8Array(data);
  };
  const [weights, alphabet, lm] = modelFiles(language);
  return { weights: await load(weights), alphabet: await load(alphabet), lm: await load(lm) };
}

/** Human-readable size, such as "3.9 MB". */
export function formatBytes(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} kB`;
}

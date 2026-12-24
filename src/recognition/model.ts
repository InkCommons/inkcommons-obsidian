import type { RecognitionLanguage, RecognitionOutput } from '../storage';
/** Hugging Face repository with the research preview weights and language models. */
export const MODEL_REPOSITORY = 'InkCommons/inkcommons-recognition-preview';
/**
 * Pinned revision of MODEL_REPOSITORY: the commit of the `m2.9-preview` tag (M2.9 weights, 133
 * classes, plus the M2.7g maths LM). Its alphabet must match the vendored recogniser
 * (vendor/recognition/build.txt); change both together.
 */
export const MODEL_REVISION = 'de5948a364cc02f1810d943100232207c6586239';
/**
 * Earlier pins whose folders may hold files identical to the current ones (`m2.8-preview`, then
 * `m2.7g-preview`, then `m2.7b-preview`). A file found there with its pinned digest moves to the current folder instead
 * of being downloaded again.
 */
export const PREVIOUS_REVISIONS: readonly string[] = [
  '9bb76c002674b0dd09ab7f14e42d3b50bf4daeca',
  'd90ba5783c8ea6bd8232974689f696e2690cc91e',
  '4f2c3a96299593b7c4886e4192b5cd2cff9a6fd4',
];


export interface ModelFile { path: string; sha256: string; bytes: number }

/** Every file the plugin may download, with its pinned digest and size. */
export const MODEL_FILES = {
  weights: { path: 'model.safetensors', sha256: 'a9fca0f86f48871a7b47e6655a3ba1accc2a3a75f8ec8b1015244eaf57613106', bytes: 1_000_388 },
  alphabet: { path: 'model.alphabet.txt', sha256: 'ed1260366d9dd503af7c00ec5aea8cbc778be2aff827bd29d033bdeefc9ccc76', bytes: 329 },
  fr: { path: 'lm/fr-4.lm', sha256: '34f6780021750194f4d3807ec12df0dd698030660124cb261b4f5cd8b59b6474', bytes: 3_882_325 },
  en: { path: 'lm/en-4.lm', sha256: '2d53e7af2e08c7309b2a335cd645fda1766395a162db6f207e69aa1bbe3539d3', bytes: 2_576_490 },
  /** Maths LM (ADR 0032 of InkCommons Recognition): read only by `inline-math` and `alphanumeric`. */
  math: { path: 'lm/math-5.lm', sha256: '4d4607c26bf40c029b440164eb86262c3db4a579b1a44d5a71d0f914df3fa25d', bytes: 2_810_225 },
} as const satisfies Record<string, ModelFile>;

/** Whether an output type reads with the maths LM. `number`, `auto` and `text` never do. */
export function usesMathLm(outputType: RecognitionOutput): boolean {
  return outputType === 'inline-math' || outputType === 'alphanumeric';
}

/**
 * The files one language needs: the shared weights and alphabet and its 4-gram language model, plus
 * the maths LM when `maths` is true.
 */
export function modelFiles(language: RecognitionLanguage, maths = false): ModelFile[] {
  const files: ModelFile[] = [MODEL_FILES.weights, MODEL_FILES.alphabet, MODEL_FILES[language]];
  return maths ? [...files, MODEL_FILES.math] : files;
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

/**
 * Returns the file from the current folder, or moves an identical copy from the folder of a previous
 * revision. Either copy must match the pinned digest. Returns null when neither exists.
 */
async function local(io: ModelIo, folder: string, file: ModelFile): Promise<Uint8Array | null> {
  const path = `${folder}/${file.path}`;
  const current = await stored(io, path, file);
  if (current) return current;
  const root = folder.slice(0, folder.lastIndexOf('/'));
  for (const revision of PREVIOUS_REVISIONS) {
    const old = `${root}/${revision}/${file.path}`;
    const bytes = await stored(io, old, file);
    if (!bytes) continue;
    await save(io, path, bytes);
    await io.remove(old);
    return bytes;
  }
  return null;
}

async function save(io: ModelIo, path: string, bytes: Uint8Array): Promise<void> {
  const parent = path.slice(0, path.lastIndexOf('/'));
  if (!await io.exists(parent)) await io.mkdir(parent);
  await io.write(path, bytes.slice().buffer);
}

/**
 * Lists the files of a language, and of the maths LM when `maths` is true, that are missing or no
 * longer match their digest. Identical files of a previous revision move to the current folder.
 */
export async function missingModelFiles(io: ModelIo, folder: string, language: RecognitionLanguage, maths = false): Promise<ModelFile[]> {
  const missing: ModelFile[] = [];
  for (const file of modelFiles(language, maths)) if (!await local(io, folder, file)) missing.push(file);
  return missing;
}

export type LoadedModel = { weights: Uint8Array; alphabet: Uint8Array; lm: Uint8Array; mathLm?: Uint8Array };

/**
 * Loads the files of a language from the plugin folder, with the maths LM when `maths` is true,
 * downloading missing ones when `allowDownload` is true. Every file, stored or downloaded, must
 * match its pinned SHA-256 digest. A downloaded file that does not match is never written.
 */
export async function loadModelFiles(io: ModelIo, folder: string, language: RecognitionLanguage, allowDownload: boolean, maths = false): Promise<LoadedModel> {
  const load = async (file: ModelFile): Promise<Uint8Array> => {
    const found = await local(io, folder, file);
    if (found) return found;
    if (!allowDownload) throw new Error(`Missing recognition file: ${file.path}.`);
    const data = await io.download(modelUrl(file));
    if (await sha256Hex(data) !== file.sha256) throw new ModelIntegrityError(`The downloaded ${file.path} does not match its pinned SHA-256 digest. Nothing was saved.`);
    await save(io, `${folder}/${file.path}`, new Uint8Array(data));
    return new Uint8Array(data);
  };
  const [weights, alphabet, lm] = modelFiles(language);
  const files: LoadedModel = { weights: await load(weights), alphabet: await load(alphabet), lm: await load(lm) };
  if (maths) files.mathLm = await load(MODEL_FILES.math);
  return files;
}

/** Human-readable size, such as "3.9 MB". */
export function formatBytes(bytes: number): string {
  return bytes >= 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} kB`;
}

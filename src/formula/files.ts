import { formulaArtifacts, type FormulaArtifact, type FormulaModel } from '@inkcommons/plugin';
import { ModelIntegrityError, sha256Hex, type ModelIo } from '../recognition/model';

/**
 * Local store of the formula reader files: the maths WebAssembly module, the model heads, their
 * alphabets and the LaTeX prior. None of them ships in main.js. They are downloaded only after the
 * writer agrees, checked against the size and SHA-256 digest pinned in the shared plugin, and kept
 * in the plugin folder, one folder per model release.
 */
export function formulaFolder(pluginDir: string, model: FormulaModel): string {
  return `${pluginDir}/formula/${model.id}`;
}

const matches = async (artifact: FormulaArtifact, bytes: ArrayBuffer | Uint8Array): Promise<boolean> =>
  bytes.byteLength === artifact.bytes && await sha256Hex(bytes) === artifact.sha256;

/** The stored bytes of a file when they match its pin, or null. Never uses the network. A corrupt copy is deleted. */
export async function storedFormulaFile(io: ModelIo, folder: string, artifact: FormulaArtifact): Promise<Uint8Array | null> {
  const path = `${folder}/${artifact.path}`;
  if (!await io.exists(path)) return null;
  const bytes = new Uint8Array(await io.read(path));
  if (await matches(artifact, bytes)) return bytes;
  await io.remove(path);
  return null;
}

/** The files of `model` that are missing or no longer match their pin. */
export async function missingFormulaFiles(io: ModelIo, folder: string, model: FormulaModel, prior = true): Promise<FormulaArtifact[]> {
  const missing: FormulaArtifact[] = [];
  for (const artifact of formulaArtifacts(model, prior)) if (!await storedFormulaFile(io, folder, artifact)) missing.push(artifact);
  return missing;
}

/** Downloads `files` from their pinned URLs. A file that does not match its pin is never written. */
export async function downloadFormulaFiles(io: ModelIo, folder: string, files: readonly FormulaArtifact[], signal?: AbortSignal): Promise<void> {
  for (const artifact of files) {
    if (signal?.aborted) return;
    const data = await io.download(artifact.url);
    if (!await matches(artifact, data)) throw new ModelIntegrityError(`The downloaded ${artifact.path} does not match its pinned size and SHA-256 digest. Nothing was saved.`);
    if (signal?.aborted) return;
    if (!await io.exists(folder)) await io.mkdir(folder);
    await io.write(`${folder}/${artifact.path}`, new Uint8Array(data).slice().buffer);
  }
}

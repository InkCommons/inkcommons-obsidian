import { createMermaidRenderer, type MermaidRenderResult } from '../vendor/mermaid/render-mermaid.mjs';
import packedRenderer from '../vendor/mermaid/renderer.html.gz.b64?raw';

type Render = ReturnType<typeof createMermaidRenderer>;

/** Inflates base64-encoded gzip text. The page is stored compressed to keep main.js small. */
export async function inflateText(packed: string): Promise<string> {
  const binary = atob(packed);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/** Builds a renderer whose page is inflated on first use. Any failure reports the renderer as unavailable. */
export function createPackedMermaidRenderer(packed: string): Render {
  let renderer: Promise<Render | undefined> | undefined;
  return async (source, options) => {
    renderer ??= inflateText(packed).then(rendererHtml => createMermaidRenderer({ rendererHtml }), () => undefined);
    const render = await renderer;
    return render ? render(source, options) : { status: 'unavailable' } satisfies MermaidRenderResult;
  };
}

/** A verified, isolated local renderer. A restrictive host CSP can make it unavailable. */
export const renderMermaid = createPackedMermaidRenderer(packedRenderer);

export type MermaidRenderResult =
  | { status: 'rendered'; svg: string; width: number; height: number }
  | { status: 'invalid' | 'unsupported' | 'cancelled' | 'unavailable' };
export function createMermaidRenderer(options?: {rendererHtml?: string}): typeof renderMermaid;
export function renderMermaid(source: string, options?: {signal?: AbortSignal}): Promise<MermaidRenderResult>;

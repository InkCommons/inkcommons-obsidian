import { createMermaidRenderer } from '../vendor/mermaid/render-mermaid.mjs';
import rendererHtml from '../vendor/mermaid/renderer.html?raw';

/** A verified, isolated local renderer. A restrictive host CSP can make it unavailable. */
export const renderMermaid = createMermaidRenderer({ rendererHtml });

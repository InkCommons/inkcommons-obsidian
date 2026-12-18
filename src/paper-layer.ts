import { normalizePaper, paperSvg, type Paper, type PaperBox } from './paper';

const svgNs = 'http://www.w3.org/2000/svg';
let ids = 0;

/** The paper stored in a composite SVG drawing's editable metadata, if any. */
export function storedPaper(drawing: unknown): Paper | undefined {
  return drawing && typeof drawing === 'object' ? normalizePaper((drawing as { paper?: unknown }).paper) : undefined;
}

/**
 * Puts a paper layer under the picture of a preview. The picture (the ink
 * SVG or the composite image) is appended unchanged on top; the paper is a
 * separate SVG with the same box and size, so the ink is never altered.
 * Returns whether a paper was drawn.
 */
export function addPaperLayer(frame: HTMLElement, picture: Element, paper: Paper | undefined, box: PaperBox): boolean {
  const owner = frame.ownerDocument;
  const markup = paperSvg(paper, box, { id: `inkcommons-paper-${++ids}` });
  if (markup) {
    const Parser = owner.defaultView?.DOMParser ?? DOMParser;
    const parsed = new Parser().parseFromString(`<svg xmlns="${svgNs}">${markup}</svg>`, 'image/svg+xml').documentElement;
    const layer = owner.createElementNS(svgNs, 'svg');
    layer.setAttribute('viewBox', `${box.x} ${box.y} ${box.width} ${box.height}`);
    layer.setAttribute('width', String(box.width)); layer.setAttribute('height', String(box.height));
    layer.setAttribute('preserveAspectRatio', 'xMinYMin meet');
    layer.setAttribute('aria-hidden', 'true');
    layer.classList.add('inkcommons-paper');
    for (const child of Array.from(parsed.children)) layer.appendChild(owner.importNode(child, true));
    frame.classList.add('inkcommons-papered');
    frame.appendChild(layer);
  }
  frame.appendChild(picture);
  return !!markup;
}

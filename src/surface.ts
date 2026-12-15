import type { Drawing } from '@inkcommons/core';
import { pictureSvg } from '@inkcommons/core/editor';

const svgNs = 'http://www.w3.org/2000/svg';
export function surface(drawing: Drawing): SVGSVGElement {
  const svg = document.createElementNS(svgNs, 'svg');
  svg.setAttribute('viewBox', `${drawing.originX ?? 0} ${drawing.originY ?? 0} ${drawing.width} ${drawing.height}`);
  svg.setAttribute('width', String(drawing.width)); svg.setAttribute('height', String(drawing.height));
  svg.setAttribute('preserveAspectRatio', 'xMinYMin meet');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Handwritten sketch');
  return svg;
}
export function render(svg: SVGSVGElement, drawing: Drawing): void {
  svg.replaceChildren();
  const picture = new DOMParser().parseFromString(pictureSvg(drawing), 'image/svg+xml');
  for (const child of Array.from(picture.documentElement.children)) svg.appendChild(document.importNode(child, true));
  for (const stroke of drawing.shapes.filter(s => s.points.length === 1)) {
    const circle = document.createElementNS(svgNs, 'circle');
    circle.setAttribute('cx', String(stroke.points[0]![0])); circle.setAttribute('cy', String(stroke.points[0]![1]));
    circle.setAttribute('r', String((stroke.width ?? 2.5) / 2)); circle.setAttribute('fill', stroke.stroke ?? '#000000');
    if (stroke.opacity !== undefined) circle.setAttribute('opacity', String(stroke.opacity));
    const original = Array.from(svg.children).find(el => el.getAttribute('data-id') === stroke.id);
    if (original) original.replaceWith(circle); else svg.appendChild(circle);
  }
}


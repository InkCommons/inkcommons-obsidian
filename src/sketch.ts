import { fromInkml, toInkml, type Drawing } from '@inkcommons/core';

const signature = '<!-- InkCommons sketch v1 -->';
const inkBounds = { preserveCoordinates: true, minWidth: 1200, minHeight: 800 };
export function serialize(drawing: Drawing): string {
  const canonical = toInkml(fromInkml(toInkml(drawing), inkBounds));
  return canonical.replace('\n', `\n${signature}\n`);
}
export function parseOwned(xml: string): Drawing {
  if (xml.length > 4_000_000 || /<!DOCTYPE/i.test(xml)) throw new Error('Unsupported or oversized InkML file.');
  if (!xml.includes(signature)) throw new Error('Only InkCommons-created sketches can be edited. Other InkML files may contain data this editor cannot preserve.');
  const drawing = fromInkml(xml, inkBounds);
  if (serialize(drawing) !== xml) throw new Error('This sketch contains unsupported changes. It cannot safely be edited here.');
  drawing.width = Math.max(1200, drawing.width);
  drawing.height = Math.max(800, drawing.height);
  return drawing;
}

// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { requireSafeSvg } from '../src/safe-svg';

describe('SVG preview safety', () => {
  it('accepts local fragment references and embedded raster images', () => {
    expect(() => requireSafeSvg('<svg xmlns="http://www.w3.org/2000/svg"><path fill="url(#gradient)"/><image href="data:image/png;base64,AAAA"/></svg>')).not.toThrow();
  });
  it('rejects scripts, event handlers, doctypes and remote resources', () => {
    for (const svg of ['<!DOCTYPE svg><svg/>', '<svg><script/></svg>', '<svg><animate attributeName="href" values="https://example.com"/></svg>', '<svg><set attributeName="href" to="https://example.com"/></svg>', '<svg><path onload="x()"/></svg>', '<svg><image href="https://example.com/a.png"/></svg>', '<svg><path fill="url(https://example.com/a)"/></svg>']) {
      expect(() => requireSafeSvg(svg)).toThrow();
    }
  });
});

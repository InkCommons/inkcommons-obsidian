// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createSketchActions } from '../src/sketch-actions';

beforeAll(() => {
  (globalThis as any).createDiv = () => document.createElement('div');
  (HTMLElement.prototype as any).createEl = function(tag: string) { const el = document.createElement(tag); this.appendChild(el); return el; };
});

describe('sketch actions', () => {
  it('offers compact accessible edit and menu buttons', () => {
    const edit = vi.fn(), menu = vi.fn(), icon = vi.fn();
    const actions = createSketchActions(edit, menu, icon);
    const buttons = actions.querySelectorAll('button');
    expect([...buttons].map(button => button.getAttribute('aria-label'))).toEqual(['Edit drawing', 'More drawing actions']);
    buttons[0]!.click(); expect(edit).toHaveBeenCalledOnce();
    buttons[1]!.click(); expect(menu).toHaveBeenCalledWith(buttons[1]);
    expect(icon).toHaveBeenCalledTimes(2);
  });
  it('adds a copy button for recognised text between edit and the menu when asked', () => {
    const copy = vi.fn(), icon = vi.fn();
    const actions = createSketchActions(vi.fn(), vi.fn(), icon, copy);
    const buttons = actions.querySelectorAll('button');
    expect([...buttons].map(button => button.getAttribute('aria-label'))).toEqual(['Edit drawing', 'Copy recognised text', 'More drawing actions']);
    buttons[1]!.click(); expect(copy).toHaveBeenCalledOnce();
    expect(icon).toHaveBeenCalledWith(buttons[1], 'clipboard-copy');
  });
});

// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSketchActions } from '../src/sketch-actions';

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
});

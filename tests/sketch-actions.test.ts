// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createSketchActions } from '../src/sketch-actions';

describe('sketch actions', () => {
  it('exposes edit, unlink and delete actions and calls the selected action', () => {
    const edit = vi.fn(), unlink = vi.fn(), remove = vi.fn(), flatten = vi.fn(), advanced = vi.fn();
    const actions = createSketchActions(edit, unlink, remove, flatten, advanced);
    const buttons = actions.querySelectorAll('button');
    expect([...buttons].map(button => button.textContent)).toEqual(['Edit sketch', 'Advanced editor', 'Flatten timing', 'Remove from note', 'Remove from note and delete file']);
    buttons[1]!.click(); expect(advanced).toHaveBeenCalledOnce();
    buttons[2]!.click(); expect(flatten).toHaveBeenCalledOnce();
    buttons[3]!.click(); expect(unlink).toHaveBeenCalledOnce(); expect(remove).not.toHaveBeenCalled();
    buttons[4]!.click(); expect(remove).toHaveBeenCalledOnce(); expect(edit).not.toHaveBeenCalled();
  });
});

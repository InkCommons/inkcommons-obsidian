// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { LIBRARY_SHOWN, SIDE_SHOWN, STAGE_FOCUS_VISIBLE, trackEditorState } from '../src/editor-state';

// The classes stand in for these Core selectors, which the Obsidian review rejects.
const settle = () => new Promise(resolve => setTimeout(resolve));
afterEach(() => document.body.replaceChildren());

/** The drawing editor's structure, as Core builds it. */
function editor() {
  const host = document.body.appendChild(document.createElement('div'));
  host.innerHTML = '<div class="draw-full"><div class="draw-body"><aside class="draw-library" hidden></aside>' +
    '<div class="draw-main"><div class="draw-scroll"><div class="draw-sheet"><svg class="draw-stage" tabindex="0"></svg></div></div>' +
    '<aside class="draw-library"></aside></div><aside class="draw-side" hidden></aside></div></div>';
  const q = (selector: string) => host.querySelector(selector)!;
  return { host, body: q('.draw-body'), library: q('.draw-body > .draw-library') as HTMLElement, side: q('.draw-side') as HTMLElement, sheet: q('.draw-sheet'), stage: q('.draw-stage') as SVGElement };
}

it('marks the body while the symbol library or the objects panel is shown', async () => {
  const { host, body, library, side } = editor();
  const untrack = trackEditorState(host);
  // Only a direct child counts, as with `.draw-body:has(> .draw-library:not([hidden]))`.
  expect(body.classList.contains(LIBRARY_SHOWN)).toBe(false);
  expect(body.classList.contains(SIDE_SHOWN)).toBe(false);
  library.hidden = false;
  await settle();
  expect(body.classList.contains(LIBRARY_SHOWN)).toBe(true);
  side.hidden = false;
  library.hidden = true;
  await settle();
  expect([body.classList.contains(LIBRARY_SHOWN), body.classList.contains(SIDE_SHOWN)]).toEqual([false, true]);
  untrack();
  side.hidden = true;
  await settle();
  expect(body.classList.contains(SIDE_SHOWN)).toBe(true);
});

it('marks an editor added after tracking starts', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const untrack = trackEditorState(host);
  host.innerHTML = '<div class="draw-body"><aside class="draw-library"></aside><aside class="draw-side" hidden></aside></div>';
  await settle();
  expect(host.querySelector('.draw-body')!.className).toBe(`draw-body ${LIBRARY_SHOWN}`);
  untrack();
});

it('marks the sheet while its stage matches :focus-visible', async () => {
  const { host, sheet, stage } = editor();
  let visible = true;
  const matches = stage.matches.bind(stage);
  Object.defineProperty(stage, 'matches', { value: (selector: string) => selector === '.draw-stage:focus-visible' ? visible : matches(selector) });
  const untrack = trackEditorState(host);
  expect(sheet.classList.contains(STAGE_FOCUS_VISIBLE)).toBe(true);
  for (const [type, now] of [['focusout', false], ['focusin', true], ['pointerdown', false], ['keydown', true]] as const) {
    visible = now;
    stage.dispatchEvent(new Event(type, { bubbles: true }));
    await settle();
    expect(sheet.classList.contains(STAGE_FOCUS_VISIBLE), type).toBe(now);
  }
  untrack();
  visible = false;
  stage.dispatchEvent(new Event('focusout', { bubbles: true }));
  await settle();
  expect(sheet.classList.contains(STAGE_FOCUS_VISIBLE)).toBe(true);
});

// Classes for the drawing editor styles that Core writes with :has(), which the Obsidian review
// rejects. esbuild.config.mjs rewrites those selectors to use these classes on the ancestor.
export const STAGE_FOCUS_VISIBLE = 'inkcommons-stage-focus-visible';
export const LIBRARY_SHOWN = 'inkcommons-library-shown';
export const SIDE_SHOWN = 'inkcommons-side-shown';

const hasChild = (parent: Element, selector: string): boolean => Array.from(parent.children).some(child => child.matches(selector));

/** Keeps the classes in step with the editor inside `host` until the returned function is called. */
export function trackEditorState(host: HTMLElement): () => void {
  // `.draw-body:has(> .draw-library:not([hidden]))`, `.draw-body:has(> .draw-side:not([hidden]))`
  const panels = (): void => {
    for (const body of Array.from(host.querySelectorAll('.draw-body'))) {
      body.classList.toggle(LIBRARY_SHOWN, hasChild(body, '.draw-library:not([hidden])'));
      body.classList.toggle(SIDE_SHOWN, hasChild(body, '.draw-side:not([hidden])'));
    }
  };
  // `.draw-sheet:has(> .draw-stage:focus-visible)`
  const focus = (): void => {
    for (const sheet of Array.from(host.querySelectorAll('.draw-sheet')))
      sheet.classList.toggle(STAGE_FOCUS_VISIBLE, hasChild(sheet, '.draw-stage:focus-visible'));
  };
  // Mutation records arrive in a microtask, before the next frame is drawn.
  const observer = new MutationObserver(panels);
  observer.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  // Focus moves and keyboard or pointer input can change :focus-visible. Read it once the
  // event has been handled, still before the next frame.
  const later = (): void => queueMicrotask(focus);
  const events = ['focusin', 'focusout', 'keydown', 'keyup', 'pointerdown', 'mousedown'] as const;
  for (const type of events) host.addEventListener(type, later, true);
  panels();
  focus();
  return () => {
    observer.disconnect();
    for (const type of events) host.removeEventListener(type, later, true);
  };
}

export function createSketchActions(onEdit: (() => void) | null, onMenu: (button: HTMLButtonElement) => void, icon: (el: HTMLElement, name: string) => void = () => {}, onCopyText: (() => void) | null = null): HTMLElement {
  const actions = createDiv();
  actions.className = 'inkcommons-sketch-actions';
  const button = (label: string, name: string): HTMLButtonElement => {
    const el = actions.createEl('button');
    el.className = 'clickable-icon inkcommons-icon-button';
    el.setAttribute('aria-label', label); el.title = label; icon(el, name);
    actions.append(el);
    return el;
  };
  if (onEdit) button('Edit drawing', 'pencil').addEventListener('click', onEdit);
  if (onCopyText) button('Copy recognised text', 'clipboard-copy').addEventListener('click', onCopyText);
  const menu = button('More drawing actions', 'more-horizontal');
  menu.addEventListener('click', () => onMenu(menu));
  return actions;
}

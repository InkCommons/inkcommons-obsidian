export function createSketchActions(onEdit: (() => void) | null, onMenu: (button: HTMLButtonElement) => void, icon: (el: HTMLElement, name: string) => void = () => {}): HTMLElement {
  const actions = createDiv();
  actions.className = 'inkcommons-sketch-actions';
  if (onEdit) {
    const edit = actions.createEl('button');
    edit.className = 'clickable-icon inkcommons-icon-button';
    edit.setAttribute('aria-label', 'Edit drawing'); edit.title = 'Edit drawing'; icon(edit, 'pencil');
    edit.addEventListener('click', onEdit);
    actions.append(edit);
  }
  const menu = actions.createEl('button');
  menu.className = 'clickable-icon inkcommons-icon-button';
  menu.setAttribute('aria-label', 'More drawing actions'); menu.title = 'More drawing actions'; icon(menu, 'more-horizontal');
  menu.addEventListener('click', () => onMenu(menu));
  actions.append(menu);
  return actions;
}

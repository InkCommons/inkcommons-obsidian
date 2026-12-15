export function createSketchActions(onEdit: () => void, onMenu: (button: HTMLButtonElement) => void, icon: (el: HTMLElement, name: string) => void = () => {}): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'inkcommons-sketch-actions';
  const edit = document.createElement('button');
  edit.className = 'clickable-icon inkcommons-icon-button';
  edit.setAttribute('aria-label', 'Edit drawing'); edit.title = 'Edit drawing'; icon(edit, 'pencil');
  edit.addEventListener('click', onEdit);
  const menu = document.createElement('button');
  menu.className = 'clickable-icon inkcommons-icon-button';
  menu.setAttribute('aria-label', 'More drawing actions'); menu.title = 'More drawing actions'; icon(menu, 'more-horizontal');
  menu.addEventListener('click', () => onMenu(menu));
  actions.append(edit, menu);
  return actions;
}

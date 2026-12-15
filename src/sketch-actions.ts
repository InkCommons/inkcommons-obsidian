export function createSketchActions(onEdit: () => void, onUnlink: () => void, onDelete: () => void, onFlatten: () => void, onAdvanced: () => void, icon: (el: HTMLElement, name: string) => void = () => {}): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'inkcommons-sketch-actions';
  for (const [label, symbol, action] of [
    ['Edit sketch', 'pencil', onEdit],
    ['Advanced editor', 'shapes', onAdvanced],
    ['Flatten timing', 'copy', onFlatten],
    ['Remove from note', 'unlink', onUnlink],
    ['Remove from note and delete file', 'trash', onDelete],
  ] as const) {
    const button = document.createElement('button');
    const art = document.createElement('span'); icon(art, symbol);
    const text = document.createElement('span'); text.textContent = label;
    button.append(art, text);
    button.addEventListener('click', action);
    actions.appendChild(button);
  }
  return actions;
}

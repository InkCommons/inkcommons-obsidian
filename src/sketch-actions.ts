export function createSketchActions(onEdit: () => void, onUnlink: () => void, onDelete: () => void): HTMLElement {
  const actions = document.createElement('div');
  actions.className = 'inkcommons-sketch-actions';
  for (const [label, action] of [
    ['Edit sketch', onEdit],
    ['Remove from note', onUnlink],
    ['Remove from note and delete file', onDelete],
  ] as const) {
    const button = document.createElement('button');
    button.textContent = label;
    button.addEventListener('click', action);
    actions.appendChild(button);
  }
  return actions;
}

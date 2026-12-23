/** 편집기는 포커스를 잃으면 저장하므로, 누르는 동안에도 포커스를 유지한다. */
export const keepEditorFocus = (el: HTMLElement): void => {
  el.addEventListener('mousedown', (e) => e.preventDefault());
};

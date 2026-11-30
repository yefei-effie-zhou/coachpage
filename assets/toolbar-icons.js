import sprite from './looseleaf/toolbar-icons.svg?url';

export function toolbarIcon(name) {
  return `<svg class="toolbar-icon" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><use href="${sprite}#${name}"></use></svg>`;
}

export function mountToolbarIcons(root) {
  for (const placeholder of root.querySelectorAll('[data-toolbar-icon]')) {
    placeholder.innerHTML = toolbarIcon(placeholder.dataset.toolbarIcon);
  }
}

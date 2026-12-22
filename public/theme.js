// Appearance: follow the system, light or dark. An explicit choice is kept in localStorage and
// applied by the inline script in index.html before first paint; this file handles the menu.
const KEY = 'theme';
const LABELS = { system: '跟随系统', light: '浅色', dark: '深色' };
const root = document.documentElement;
const menu = document.querySelector('.appearance');
const summary = menu.querySelector('summary');
const buttons = menu.querySelectorAll('[data-theme-set]');

const known = mode => (mode === 'light' || mode === 'dark' ? mode : 'system');

function apply(mode) {
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
  render();
}

function render() {
  const mode = known(root.getAttribute('data-theme'));
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.themeSet === mode));
  summary.setAttribute('aria-label', '选择外观，当前' + LABELS[mode]);
  const paper = getComputedStyle(root).getPropertyValue('--paper').trim();
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = paper;
}

function save(mode) {
  try {
    if (mode === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, mode);
  } catch {
    // Storage can be blocked, for example in private windows. The choice then lasts for this page only.
  }
}

function close() {
  menu.open = false;
  summary.focus();
}

for (const button of buttons) button.addEventListener('click', () => {
  apply(button.dataset.themeSet);
  save(button.dataset.themeSet);
  close();
});
for (const type of ['pointerdown', 'focusin']) document.addEventListener(type, event => {
  if (!menu.contains(event.target)) menu.open = false;
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.open) close();
});
// Stay in step with other tabs and with the system setting. A null key means storage was cleared.
addEventListener('storage', event => {
  if (event.key === KEY || event.key === null) apply(known(event.newValue));
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render);
render();

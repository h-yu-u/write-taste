// Progressive enhancement: the command stays selectable when scripts or the clipboard are unavailable.
const button = document.querySelector('[data-copy]');
const command = button && document.getElementById(button.dataset.copy);
const status = document.getElementById('copy-status');

if (command && status && navigator.clipboard) {
  let reset;
  button.hidden = false;
  button.addEventListener('click', async () => {
    clearTimeout(reset);
    try {
      await navigator.clipboard.writeText(command.textContent.trim());
      button.textContent = '已复制';
      status.textContent = '安装命令已复制';
    } catch {
      getSelection().selectAllChildren(command);
      button.textContent = '已选中';
      status.textContent = '无法自动复制，命令已选中，请手动复制';
    }
    reset = setTimeout(() => { button.textContent = '复制'; status.textContent = ''; }, 2400);
  });
}

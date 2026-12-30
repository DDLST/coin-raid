import { closeDialog, isDialogOpen, openDialog } from '../ui/Dialog';
import '../../erase.css';
import { account } from '../core/Platform';
import { saves } from './SaveSlots';

export function mountEraseProfile() {
  const actions = document.getElementById('title-data-actions');
  if (!account || !actions || document.getElementById('erase-profile')) return;
  const open = document.createElement('button');
  open.id = 'erase-profile';
  open.type = 'button';
  open.className = 'title-action';
  open.textContent = 'Удалить данные игры';
  actions.append(open);

  const dialog = document.createElement('dialog');
  dialog.id = 'erase-dialog';
  dialog.setAttribute('aria-labelledby', 'erase-title');
  dialog.setAttribute('aria-describedby', 'erase-info');
  dialog.innerHTML = `
    <h2 id="erase-title">Удалить данные игры?</h2>
    <p id="erase-info">Из VK и этого браузера исчезнут оба сохранения, достижения,
    открытое оружие, настройки и журнал. Вернуть их будет нельзя.</p>
    <p id="erase-note">Закрой игру на других устройствах. Их старые копии будут
    сброшены при следующем запуске с подключением к VK.</p>
    <div id="erase-actions">
      <button type="button" id="erase-cancel">Отмена</button>
      <button type="button" id="erase-confirm">Удалить</button>
    </div>`;
  document.body.append(dialog);
  const title = dialog.querySelector('h2')!;
  const body = dialog.querySelector('#erase-info')!;
  const note = dialog.querySelector<HTMLElement>('#erase-note')!;
  const cancel = dialog.querySelector<HTMLButtonElement>('#erase-cancel')!;
  const confirm = dialog.querySelector<HTMLButtonElement>('#erase-confirm')!;
  body.setAttribute('role', 'status');
  let busy = false;
  let reload = false;
  function leave() {
    if (busy) return;
    if (reload) location.reload();
    else closeDialog(dialog);
  }
  open.addEventListener('click', () => openDialog(dialog));
  cancel.addEventListener('click', leave);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    leave();
  });
  confirm.addEventListener('click', async () => {
    if (busy || !isDialogOpen(dialog) || confirm.hidden) return;
    busy = true;
    reload = true;
    confirm.disabled = cancel.disabled = true;
    title.textContent = 'Удаляем данные';
    body.textContent = 'Проверяем хранилище VK и очищаем копии. Оставь игру открытой.';
    note.hidden = true;
    dialog.setAttribute('aria-busy', 'true');
    try {
      await saves.eraseAll();
      title.textContent = 'Данные игры удалены';
      body.textContent = 'Чтобы начать заново, открой главное меню. Прежний прогресс не вернётся.';
      confirm.hidden = true;
      cancel.textContent = 'В главное меню';
    } catch {
      title.textContent = 'Удаление не подтверждено';
      body.textContent =
        'Часть данных могла сохраниться. Проверь подключение к VK и доступ браузера к хранилищу, затем повтори удаление.';
      cancel.textContent = 'Перезапуск';
      confirm.textContent = 'Повторить';
    } finally {
      dialog.removeAttribute('aria-busy');
      busy = false;
      confirm.disabled = cancel.disabled = false;
      cancel.focus();
    }
  });
  if (saves.deletionInterrupted) {
    title.textContent = 'Удаление прервано';
    body.textContent =
      'Пока очистка не завершена, игра не сохраняет прогресс. Повтори удаление сейчас или в настройках главного меню.';
    confirm.textContent = 'Повторить';
    openDialog(dialog);
  }
}

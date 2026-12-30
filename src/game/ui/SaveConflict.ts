import '../../conflict.css';
import { REGIONS } from '../Constants';
import { saves, type SaveChoice, type Slot } from '../persistence/SaveSlots';
import { closeDialog, isDialogOpen, openDialog } from './Dialog';

function version(slot: Slot, side: 'device' | 'vk') {
  const { save, time } = saves.comparison(slot, side);
  const date = time
    ? new Date(time).toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';
  if (!save) return [time ? 'Запись удалена' : 'Пустая запись', date];
  const place = save.area === 'tutorial' ? 'Обучение' : REGIONS[save.region].name;
  const seals = save.progress.filter((region) => region.cleared).length;
  return [
    place,
    date,
    'Печатей ' + seals + ' из ' + REGIONS.length,
    'Осколков ' + save.profile.coins,
  ];
}

// Only present choices at the title screen. Never put a modal on top of a fight.
export function bindSaveConflict() {
  let panel: HTMLDialogElement | undefined;
  function show() {
    if (!saves.conflicts.length || (panel && isDialogOpen(panel))) return;
    panel?.remove();
    const dialog = document.createElement('dialog');
    panel = dialog;
    dialog.id = 'save-conflict';
    dialog.setAttribute('aria-labelledby', 'conflict-title');
    dialog.innerHTML = `
      <section>
        <h2 id="conflict-title">Какую запись оставить?</h2>
        <p>Выбранная версия останется на устройстве и в VK. Вторая будет заменена.</p>
        <div class="conflict-list"></div>
      </section>
      <div class="conflict-footer">
        <p role="status"></p>
        <div>
          <button id="conflict-later" type="button">Позже</button>
          <button id="conflict-apply" type="button" disabled>Подтвердить</button>
        </div>
      </div>`;
    const list = dialog.querySelector('.conflict-list')!;
    const status = dialog.querySelector<HTMLElement>('[role=status]')!;
    const confirm = dialog.querySelector<HTMLButtonElement>('#conflict-apply')!;
    const later = dialog.querySelector<HTMLButtonElement>('#conflict-later')!;
    const choices: SaveChoice = {};
    function countChoices() {
      status.textContent =
        saves.conflicts.length > 1
          ? 'Выбрано записей ' + Object.keys(choices).length + ' из ' + saves.conflicts.length
          : '';
    }
    countChoices();
    let busy = false;
    let reload = saves.reviewOutdated;
    if (reload) {
      confirm.textContent = 'Обновить';
      confirm.disabled = false;
      status.textContent = saves.notice;
    }
    for (const slot of saves.conflicts) {
      const group = document.createElement('fieldset');
      const title = document.createElement('legend');
      title.textContent = slot === 'manual' ? 'Ручное сохранение' : 'Автосохранение';
      const pair = document.createElement('div');
      for (const side of ['device', 'vk'] as const) {
        const label = document.createElement('label');
        const radio = document.createElement('input');
        radio.type = 'radio';
        radio.disabled = reload;
        radio.name = slot;
        radio.value = side;
        const card = document.createElement('span');
        const caption = document.createElement('b');
        caption.textContent = side === 'device' ? 'Устройство' : 'VK';
        card.append(caption);
        for (const text of version(slot, side)) {
          const line = document.createElement('span');
          line.textContent = text;
          card.append(line);
        }
        label.append(radio, card);
        radio.addEventListener('change', () => {
          choices[slot] = side;
          countChoices();
          confirm.disabled = !saves.conflicts.every((id) => choices[id]);
        });
        pair.append(label);
      }
      group.append(title, pair);
      list.append(group);
    }
    function postpone() {
      if (busy) return;
      closeDialog(dialog);
      document.getElementById('title-status')!.textContent =
        'Записи не изменены. Для игры выбери версию сохранения.';
    }
    later.addEventListener('click', postpone);
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      postpone();
    });
    confirm.addEventListener('click', async () => {
      if (reload) return location.reload();
      if (busy || confirm.disabled || !isDialogOpen(dialog)) return;
      busy = true;
      confirm.disabled = later.disabled = true;
      const fields = dialog.querySelectorAll('fieldset');
      for (const field of fields) field.disabled = true;
      status.textContent = 'Сверяем записи с VK…';
      if (await saves.resolveConflicts(choices)) {
        closeDialog(dialog);
        dialog.remove();
        return;
      }
      status.textContent = saves.notice;
      reload = saves.reviewOutdated;
      confirm.textContent = reload ? 'Обновить' : 'Повторить';
      if (!reload) for (const field of fields) field.disabled = false;
      confirm.disabled = later.disabled = busy = false;
    });
    document.body.append(dialog);
    openDialog(dialog);
  }
  // Postponement leaves settings and profile deletion available; launching a
  // journey requires an explicit choice so neither copy is silently replaced.
  for (const id of ['primary-button', 'load-start']) {
    document.getElementById(id)!.addEventListener(
      'click',
      (event) => {
        if (saves.conflicts.length && document.body.classList.contains('at-title')) {
          event.stopImmediatePropagation();
          event.preventDefault();
          show();
        }
      },
      true,
    );
  }
  saves.reviewAtTitle = show;
  show();
}

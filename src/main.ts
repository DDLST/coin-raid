import './style.css';
import { GAME_VERSION } from './game/Constants';
import { ForestAudio } from './game/audio/GameAudio';
import { createGame, type StartAction } from './game/createGame';
import { readManualSave } from './game/persistence/SaveSystem';

let started = false;
const newButton = document.getElementById('primary-button') as HTMLButtonElement;
const loadButton = document.getElementById('load-start') as HTMLButtonElement;
const titleStatus = document.getElementById('title-status')!;

function refreshStartButtons(): void {
  newButton.disabled = started;
  loadButton.disabled = started;
  try {
    loadButton.hidden = !readManualSave();
  } catch {
    loadButton.hidden = true;
  }
}

function showStartFailure(message: string): void {
  started = false;
  refreshStartButtons();
  titleStatus.textContent = message;
}

function start(action: StartAction): void {
  if (started) {
    return;
  }
  started = true;
  newButton.disabled = true;
  loadButton.disabled = true;
  titleStatus.textContent = 'Подготовка мира…';
  const audio = new ForestAudio();
  audio.unlock();
  requestAnimationFrame(() => {
    try {
      createGame('game', action, audio, () =>
        showStartFailure('Часть ресурсов не загрузилась. Попробуй ещё раз.'),
      );
    } catch (error) {
      audio.destroy();
      showStartFailure('Запуск прервался. Попробуй ещё раз.');
      console.error(error);
    }
  });
}

document.getElementById('modal-tag')!.textContent = `ОСКОЛКИ ДУШИ · v${GAME_VERSION}`;
document.getElementById('menu-version')!.textContent = `RAID COIN · v${GAME_VERSION}`;
refreshStartButtons();
newButton.addEventListener('click', () => start('new'));
loadButton.addEventListener('click', () => start('continue'));
document.getElementById('exit-button')!.addEventListener('click', () => {
  if (window.opener) {
    window.close();
  } else {
    titleStatus.textContent = 'Чтобы выйти, закрой эту вкладку браузера.';
  }
});

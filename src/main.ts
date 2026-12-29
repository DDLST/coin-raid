import './style.css';
import { isVK } from './game/core/Platform';
import './grove.css';
import { GAME_VERSION } from './game/Constants';
import { ForestAudio } from './game/audio/GameAudio';
import { bindMetrikaSettings } from './game/core/Metrika';
import { type StartAction } from './game/createGame';
import { saves } from './game/persistence/SaveSlots';
import { loadStartupArtwork } from './game/rendering/ArtworkAssets';

let started = false;
let reloadNeeded = false;
const newButton = document.getElementById('primary-button') as HTMLButtonElement;
const loadButton = document.getElementById('load-start') as HTMLButtonElement;
const titleStatus = document.getElementById('title-status')!;

function refreshStartButtons(): void {
  newButton.disabled = started;
  loadButton.disabled = started;
  try {
    loadButton.hidden = !saves.read();
  } catch {
    loadButton.hidden = true;
  }
}

function showStartFailure(): void {
  started = false;
  refreshStartButtons();
  if (reloadNeeded) {
    newButton.textContent = 'Обновить страницу';
    loadButton.hidden = true;
    titleStatus.textContent = 'Движок не загрузился. Обнови страницу.';
  } else {
    titleStatus.textContent = 'Загрузка прервалась. Попробуй ещё раз.';
  }
}

async function start(action: StartAction): Promise<void> {
  if (started) {
    return;
  }
  if (reloadNeeded) {
    window.location.reload();
    return;
  }
  started = true;
  newButton.disabled = true;
  loadButton.disabled = true;
  titleStatus.textContent = 'Загрузка игры…';
  const audio = new ForestAudio();
  audio.unlock();
  let loading = true;
  try {
    const [{ createGame }, artwork] = await Promise.all([
      import('./game/createGame').catch((error: unknown) => {
        reloadNeeded = true;
        if (!loading) {
          showStartFailure();
        }
        throw error;
      }),
      loadStartupArtwork((fraction) => {
        if (loading) {
          titleStatus.textContent =
            fraction === 1 ? 'Запуск игры…' : `Загрузка игры ${Math.round(fraction * 100)}%`;
        }
      }),
    ]);
    createGame('game', action, artwork, audio);
  } catch {
    audio.destroy();
    showStartFailure();
  } finally {
    loading = false;
  }
}

document.getElementById('modal-tag')!.textContent = isVK
  ? 'Восемь печатей. Одна судьба.'
  : `ОСКОЛКИ ДУШИ · v${GAME_VERSION}`;
document.getElementById('menu-version')!.textContent = isVK
  ? `Осколки души · v${GAME_VERSION}`
  : `RAID COIN · v${GAME_VERSION}`;
bindMetrikaSettings();
saves.changed = () => {
  if (!started) titleStatus.textContent = saves.notice;
};
refreshStartButtons();
newButton.addEventListener('click', () => void start('new'));
loadButton.addEventListener('click', () => void start('continue'));
document.getElementById('exit-button')?.addEventListener('click', () => {
  if (window.opener) {
    window.close();
  } else {
    titleStatus.textContent = 'Чтобы выйти, закрой эту вкладку браузера.';
  }
});

import './style.css';
import { isVK } from './game/core/Platform';
import './grove.css';
import './title.css';
import { bindSaveConflict } from './game/ui/SaveConflict';
import { bindTitlePanel } from './game/ui/TitlePanel';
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
  attachAudio();
  document.getElementById('title-tools')!.inert = false;
  refreshStartButtons();
  if (reloadNeeded) {
    newButton.textContent = 'Обновить страницу';
    loadButton.hidden = true;
    titleStatus.textContent = 'Игра не загрузилась. Проверь подключение и обнови страницу.';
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
  document.getElementById('title-tools')!.inert = true;
  attachAudio(audio);
  audio.unlock();
  let loading = true;
  // A stalled script or image may never fire an error on a flaky mobile connection.
  // A late response must not start a second scene after the retry was offered.
  let timer: number | undefined;
  let stalled!: () => void;
  const timeout = new Promise<never>((_, reject) => {
    stalled = () => {
      reloadNeeded = true;
      reject(new Error('Startup stalled'));
    };
  });
  const progressed = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(stalled, 40000);
  };
  progressed();
  try {
    const assets = Promise.all([
      import('./game/createGame').catch((error: unknown) => {
        reloadNeeded = true;
        if (!loading) {
          showStartFailure();
        }
        throw error;
      }),
      loadStartupArtwork((fraction) => {
        if (loading) {
          progressed();
          titleStatus.textContent =
            fraction === 1 ? 'Запуск игры…' : `Загрузка игры ${Math.round(fraction * 100)}%`;
        }
      }),
    ]);
    const [{ createGame }, artwork] = await Promise.race([assets, timeout]);
    createGame('game', action, artwork, audio);
    document.getElementById('title-tools')!.inert = false;
  } catch {
    audio.destroy();
    showStartFailure();
  } finally {
    loading = false;
    window.clearTimeout(timer);
  }
}

document.getElementById('modal-tag')!.textContent = isVK
  ? 'Восемь печатей. Одна судьба.'
  : `ОСКОЛКИ ДУШИ · v${GAME_VERSION}`;
document.getElementById('menu-version')!.textContent = isVK
  ? `Осколки души · v${GAME_VERSION}`
  : `RAID COIN · v${GAME_VERSION}`;
bindMetrikaSettings();
const attachAudio = bindTitlePanel(saves.read()?.audio);
saves.changed = () => {
  if (!started) {
    titleStatus.textContent = saves.notice;
    refreshStartButtons();
    saves.reviewAtTitle();
  }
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

if (isVK) bindSaveConflict();

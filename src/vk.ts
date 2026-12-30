import './style.css';
import './grove.css';
import './revival.css';
import './legend.css';
import './game/ui/Dialog';
import bridge from '@vkontakte/vk-bridge';
import { within } from './game/persistence/VkStorage';
import { bindAccount, blockGame } from './game/core/Platform';

const status = document.getElementById('title-status')!;
const start = document.querySelector<HTMLButtonElement>('#primary-button')!;
const params = new URLSearchParams(location.search);
const locale = params.get('vk_language')?.split(/[-_]/)[0];
// Отдельные переводы пока не опубликованы.
const languages = ['ru'];
document.documentElement.lang = locale && languages.includes(locale) ? locale : 'ru';

async function connect() {
  const app = params.get('vk_app_id');
  if (app && app !== '54990674') throw new Error('Wrong VK application');
  bridge.subscribe(({ detail }) => {
    if (detail.type === 'VKWebAppViewHide') blockGame('vk', true);
    if (detail.type === 'VKWebAppViewRestore') blockGame('vk', false);
  });
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup']) {
    window.addEventListener(
      type,
      (event) => {
        if (
          document.getElementById('app')!.inert ||
          (event instanceof KeyboardEvent &&
            document.getElementById('revival')?.hasAttribute('open'))
        ) {
          event.stopImmediatePropagation();
        }
      },
      true,
    );
  }
  const visibility = () => blockGame('document', document.hidden);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', () => blockGame('page', true));
  window.addEventListener('pageshow', () => blockGame('page', false));
  visibility();
  status.textContent = 'Подключение к ВКонтакте…';
  let timer: number | undefined;
  try {
    const ready = await Promise.race([
      bridge.send('VKWebAppInit'),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error('VK timeout')), 8000);
      }),
    ]);
    if (!ready?.result) throw new Error('VK unavailable');
  } finally {
    clearTimeout(timer);
  }
  status.textContent = 'Проверяем сохранения…';
  const launch = await within(bridge.send('VKWebAppGetLaunchParams'), 1500).catch(() => undefined);
  bindAccount(params, launch);
  document.documentElement.dataset.platform =
    launch?.vk_platform ?? params.get('vk_platform') ?? '';
  const { saves } = await import('./game/persistence/SaveSlots');
  await saves.start();
  status.textContent = saves.notice;
  const { mountEraseProfile } = await import('./game/persistence/EraseProfile');
  mountEraseProfile();
  await import('./main');
  showGameInfo();
  document.documentElement.dataset.vkBridge = 'ready';
}

function showGameInfo() {
  const info = document.getElementById('title-about');
  if (!info) return;
  const label = info.dataset.age?.trim() ?? '';
  const age = /^(0|6|12|16|18)\+$/.test(label) ? label : '';
  const support = info.dataset.support?.trim().slice(0, 96);
  if (age) {
    const badge = document.createElement('span');
    badge.id = 'game-age';
    badge.textContent = age;
    document.getElementById('modal-tag')!.after(badge);
  }
  info.textContent = [age, support ? 'Поддержка · ' + support : ''].filter(Boolean).join(' · ');
}

connect()
  .catch(() => {
    document.documentElement.dataset.vkBridge = 'error';
    status.textContent =
      'Не удалось подключиться к ВКонтакте. Открой игру внутри VK и повтори запуск.';
    start.disabled = false;
    start.textContent = 'Повторить';
    start.addEventListener('click', () => location.reload(), { once: true });
  })
  .finally(() => window.dispatchEvent(new Event('vk-boot-finished')));

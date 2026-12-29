import { GAME_VERSION } from '../Constants';

import { distribution, isVK } from './Platform';
const COUNTER_ID = 114791806;
const PREFERENCE_KEY = 'raid-coin-share-statistics';

type MetrikaGoal =
  | 'game_start'
  | 'tutorial_finished'
  | 'weapon_restored'
  | 'phase_changed'
  | 'player_died'
  | 'upgrade_selected'
  | 'game_over';

type Params = Record<string, string | number | boolean>;
type CounterCommand =
  | [number, 'init', Record<string, boolean>]
  | [number, 'reachGoal', MetrikaGoal, Params]
  | [number, 'destruct'];
type CounterApi = (...command: CounterCommand) => void;

const browser = window as Window & {
  ym?: CounterApi;
  loadRaidMetrikaTag?: (counterId: number) => Promise<boolean>;
  disableYaCounter114791806?: boolean;
};

let enabled = false;
let revisionId = 0;
let tag: Promise<boolean> | undefined;
let counterStarted = false;

export function bindMetrikaSettings(): void {
  // До проверки правил внешней аналитики запуск VK остаётся локальным.
  if (isVK) return;
  const { origin, pathname } = browser.location;
  if (
    import.meta.env.DEV ||
    origin !== 'https://ddlst.github.io' ||
    (pathname !== '/coin-raid/' && pathname !== '/coin-raid/index.html')
  ) {
    return;
  }
  // Не отменяем выбранное ранее отключение. Первый визит не требует настройки.
  try {
    enabled = localStorage.getItem(PREFERENCE_KEY) !== '0';
  } catch {
    // Если сохранённый выбор нельзя прочитать, отправку можно включить вручную.
    enabled = false;
  }
  const notice = document.getElementById('metrika-notice')!;
  const button = document.getElementById('metrika-toggle')!;
  const sync = () => {
    browser.disableYaCounter114791806 = !enabled;
    notice.hidden = button.hidden = false;
    notice.textContent = enabled
      ? 'Игровая статистика · Яндекс Метрика. Управление в настройках.'
      : 'Яндекс Метрика отключена';
    button.textContent = enabled ? 'Отключить Яндекс Метрику' : 'Включить Яндекс Метрику';
    if (enabled) withCounter();
  };
  button.addEventListener('click', () => {
    enabled = !enabled;
    revisionId++;
    try {
      localStorage.setItem(PREFERENCE_KEY, enabled ? '1' : '0');
    } catch {
      // Настройка продолжает действовать в этой вкладке.
    }
    sync();
    if (!enabled && counterStarted) {
      counterStarted = false;
      try {
        browser.ym?.(COUNTER_ID, 'destruct');
      } catch {
        // Локальное отключение уже применено.
      }
    }
  });
  sync();
}

export function trackingActive(): boolean {
  return !isVK && (import.meta.env.DEV || enabled);
}

export function track(goal: MetrikaGoal, params: Params = {}): void {
  const data = { ...params, game_version: GAME_VERSION, distribution };
  if (import.meta.env.DEV) {
    console.log('[analytics]', goal, data);
  }
  withCounter((ym) => ym(COUNTER_ID, 'reachGoal', goal, data));
}

// При открытии страницы регистрируется визит. Игровые цели приходят только из Telemetry.
function withCounter(onReady?: (ym: CounterApi) => void): void {
  if (!enabled) return;
  const revision = revisionId;
  tag ??= browser.loadRaidMetrikaTag?.(COUNTER_ID) ?? Promise.resolve(false);
  void tag
    .then((loaded) => {
      const ym = browser.ym;
      if (!loaded || !enabled || revisionId !== revision || typeof ym !== 'function') {
        return;
      }
      if (!counterStarted) {
        ym(COUNTER_ID, 'init', {
          ssr: true,
          webvisor: false,
          clickmap: false,
          ecommerce: false,
          accurateTrackBounce: false,
          trackLinks: false,
          disableYtm: true,
        });
        counterStarted = true;
      }
      onReady?.(ym);
    })
    .catch(() => {
      // Отправка статистики не должна прерывать игру.
    });
}

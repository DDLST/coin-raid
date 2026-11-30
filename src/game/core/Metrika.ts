import { GAME_VERSION } from '../Constants';

const COUNTER_ID = 114791806;
const CONSENT_KEY = 'raid-coin-share-statistics';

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
let consentRevision = 0;
let tag: Promise<boolean> | undefined;
let counterStarted = false;

export function bindMetrikaSettings(): void {
  const { origin, pathname } = browser.location;
  if (
    import.meta.env.DEV ||
    origin !== 'https://ddlst.github.io' ||
    (pathname !== '/coin-raid/' && pathname !== '/coin-raid/index.html')
  ) {
    return;
  }
  try {
    enabled = localStorage.getItem(CONSENT_KEY) === '1';
  } catch {
    // В браузере без хранилища выбор действует в текущей вкладке.
  }
  browser.disableYaCounter114791806 = !enabled;
  const controls = document.querySelectorAll<HTMLInputElement>('[data-metrika-opt-in]');
  for (const control of controls) {
    control.checked = enabled;
    control.parentElement!.hidden = false;
    control.addEventListener('change', () => {
      enabled = control.checked;
      consentRevision++;
      browser.disableYaCounter114791806 = !enabled;
      for (const other of controls) {
        other.checked = enabled;
      }
      try {
        localStorage.setItem(CONSENT_KEY, enabled ? '1' : '0');
      } catch {
        // Сбор статистики не зависит от доступности хранилища.
      }
      if (!enabled && counterStarted) {
        counterStarted = false;
        try {
          browser.ym?.(COUNTER_ID, 'destruct');
        } catch {
          // Локальное отключение уже применено.
        }
      }
    });
  }
}

export function trackingActive(): boolean {
  return import.meta.env.DEV || enabled;
}

export function track(goal: MetrikaGoal, params: Params = {}): void {
  const data = { ...params, game_version: GAME_VERSION };
  if (import.meta.env.DEV) {
    console.log('[analytics]', goal, data);
  }
  if (!enabled) {
    return;
  }
  const revision = consentRevision;
  tag ??= browser.loadRaidMetrikaTag?.(COUNTER_ID) ?? Promise.resolve(false);
  void tag
    .then((loaded) => {
      const ym = browser.ym;
      if (!loaded || !enabled || consentRevision !== revision || typeof ym !== 'function') {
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
      ym(COUNTER_ID, 'reachGoal', goal, data);
    })
    .catch(() => {
      // Отправка статистики не должна прерывать игру.
    });
}

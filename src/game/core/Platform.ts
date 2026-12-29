/** Distribution is fixed at build time. A query parameter cannot turn on VK mode. */
export const isVK = import.meta.env.MODE === 'vk';
export const distribution = isVK ? 'vk_games' : 'web';

// Bound once before the lazy import of Constants and the scene.
export let account = '';
const session = 'session-' + Math.random().toString(36).slice(2);

export function bindAccount(
  params: URLSearchParams,
  launch?: { vk_app_id: number; vk_user_id: number },
) {
  const fromUrl = params.get('vk_user_id');
  const app = params.get('vk_app_id');
  const id = launch ? String(launch.vk_user_id) : fromUrl;
  if (
    !id ||
    !/^[1-9]\d{0,19}$/.test(id) ||
    (fromUrl && fromUrl !== id) ||
    (app && app !== '54990674') ||
    (launch ? String(launch.vk_app_id) !== '54990674' : !app || !params.get('sign'))
  )
    return;
  account = id;
}

export function localKey(key: string): string {
  return isVK ? 'vk:' + (account || session) + ':' + key : key;
}

const blockers = new Set<string>();
let paused: ((value: boolean) => void) | undefined;

export function blockGame(reason: 'vk' | 'document' | 'page' | 'advert', value: boolean) {
  const wasBlocked = blockers.size > 0;
  if (value) blockers.add(reason);
  else blockers.delete(reason);
  const blocked = blockers.size > 0;
  if (wasBlocked === blocked) return;
  document.getElementById('app')!.inert = blocked;
  paused?.(blocked);
}

export function onPlatformPause(callback: (value: boolean) => void) {
  paused = callback;
  if (blockers.size) callback(true);
  return () => {
    if (paused === callback) paused = undefined;
  };
}

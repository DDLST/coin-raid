/** Distribution is fixed at build time. A query parameter cannot turn on VK mode. */
export const isVK = import.meta.env.MODE === 'vk';
export const distribution = isVK ? 'vk_games' : 'web';

// Keep VK saves separate on a shared device. The launch parameter is only
// a local namespace, never an authorization check or an analytics value.
export function localKey(key: string): string {
  if (!isVK) return key;
  const id = new URLSearchParams(location.search).get('vk_user_id');
  return 'vk:' + (id && /^\d{1,20}$/.test(id) ? id : 'guest') + ':' + key;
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

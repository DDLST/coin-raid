import { type AudioSettings } from '../audio/GameAudio';
import { account, isVK, localKey } from '../core/Platform';

const volumes = ['master', 'music', 'effects'] as const;
let audio: AudioSettings | undefined;
let revival: boolean | undefined;

function readPreference(key: string): string | null {
  if (isVK && !account) return null;
  try {
    return localStorage.getItem(localKey(key));
  } catch {
    return null;
  }
}

function writePreference(key: string, value: string) {
  if (isVK && !account) return;
  try {
    localStorage.setItem(localKey(key), value);
  } catch {
    // В WebView без постоянного хранилища выбор действует до закрытия игры.
  }
}

// Явный выбор на устройстве важнее звука из старого сохранения.
export function preferredAudio(fallback: AudioSettings): AudioSettings {
  if (audio) return audio;
  try {
    const saved = JSON.parse(readPreference('raid-coin-audio') ?? 'null');
    if (
      typeof saved?.muted === 'boolean' &&
      volumes.every((key) => Number.isFinite(saved[key]) && saved[key] >= 0 && saved[key] <= 1)
    ) {
      const { master, music, effects, muted } = saved;
      audio = { master, music, effects, muted };
    }
  } catch {
    // Повреждённые настройки не блокируют запуск.
  }
  return audio ?? fallback;
}

export function setPreferredAudio(settings: AudioSettings) {
  audio = { ...settings };
  writePreference('raid-coin-audio', JSON.stringify(audio));
}

export function offerRevival() {
  return (revival ??= readPreference('revival-off') !== '1');
}

export function setOfferRevival(enabled: boolean) {
  revival = enabled;
  writePreference('revival-off', enabled ? '0' : '1');
}

export function fullscreenAvailable() {
  return (
    document.fullscreenEnabled === true &&
    typeof document.documentElement.requestFullscreen === 'function' &&
    typeof document.exitFullscreen === 'function'
  );
}

export async function toggleFullscreen(onError: (message: string) => void) {
  if (!fullscreenAvailable()) return;
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    onError('Не удалось изменить режим экрана.');
  }
}

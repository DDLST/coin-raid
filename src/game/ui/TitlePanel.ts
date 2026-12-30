import { closeDialog, isDialogOpen, openDialog } from './Dialog';
import { DEFAULT_AUDIO } from '../Constants';
import { type AudioSettings, type ForestAudio } from '../audio/GameAudio';
import {
  fullscreenAvailable,
  offerRevival,
  preferredAudio,
  setOfferRevival,
  setPreferredAudio,
  toggleFullscreen,
} from './UserSettings';

const node = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const volumeKeys = ['master', 'music', 'effects'] as const;

export function bindTitlePanel(initial: AudioSettings = DEFAULT_AUDIO) {
  const dialog = node<HTMLDialogElement>('title-panel');
  const mute = node('title-mute');
  const revival = node<HTMLInputElement>('title-revival');
  const status = node('title-screen-status');
  let active: ForestAudio | undefined;
  let current = preferredAudio(initial);

  const refresh = () => {
    for (const key of volumeKeys) {
      const slider = node<HTMLInputElement>('title-' + key);
      slider.value = String(Math.round(current[key] * 100));
      slider.parentElement!.querySelector('output')!.value = slider.value + '%';
    }
    mute.textContent = current.muted ? 'Включить звук' : 'Выключить звук';
    revival.checked = offerRevival();
  };
  function change(patch: Partial<AudioSettings>) {
    current = { ...current, ...patch };
    setPreferredAudio(current);
    active?.setSettings(current);
    refresh();
  }
  mute.addEventListener('click', () => change({ muted: !current.muted }));
  for (const key of volumeKeys) {
    const slider = node<HTMLInputElement>('title-' + key);
    slider.addEventListener('input', () => change({ [key]: Number(slider.value) / 100 }));
  }
  revival.addEventListener('change', () => setOfferRevival(revival.checked));

  const fullscreen = () => {
    const enabled = fullscreenAvailable();
    for (const id of ['fullscreen-button', 'title-fullscreen']) {
      const button = node(id);
      button.hidden = !enabled;
      button.textContent = document.fullscreenElement ? 'Свернуть экран' : 'Полный экран';
    }
    for (const shortcut of document.querySelectorAll('.guide-pause')) {
      shortcut.innerHTML = enabled ? '<b>P · F</b>Пауза · полный экран' : '<b>P</b>Пауза';
    }
  };
  node('title-fullscreen').addEventListener('click', () => {
    status.textContent = '';
    void toggleFullscreen((message) => (status.textContent = message));
  });
  document.addEventListener('fullscreenchange', fullscreen);
  node('title-keymap').append(document.querySelector('#guide .guide-grid')!.cloneNode(true));
  fullscreen();
  function controls(touch: boolean) {
    node('title-gestures').hidden = !touch;
    node('title-keymap').hidden = touch;
    node('title-touch').setAttribute('aria-pressed', String(touch));
    node('title-keys').setAttribute('aria-pressed', String(!touch));
  }
  node('title-touch').addEventListener('click', () => controls(true));
  node('title-keys').addEventListener('click', () => controls(false));
  const open = (guide: boolean) => {
    if (isDialogOpen(dialog)) return;
    status.textContent = '';
    current = preferredAudio(active?.settings ?? initial);
    refresh();
    controls(matchMedia('(any-pointer: coarse)').matches);
    node('panel-title').textContent = guide ? 'Управление' : 'Настройки';
    node('title-bindings').hidden = !guide;
    node('title-sound').hidden = guide;
    openDialog(dialog);
    dialog.querySelector('.panel-scroll')!.scrollTop = 0;
  };
  node('title-settings').addEventListener('click', () => open(false));
  node('title-guide').addEventListener('click', () => open(true));
  node('title-close').addEventListener('click', () => closeDialog(dialog));
  node('title-tools').hidden = false;
  return (instance?: ForestAudio) => {
    active = instance;
    active?.setSettings(preferredAudio(current));
  };
}
